import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {openDB,normalize,commitSnapshot,meta} from '../collector/lib.mjs';
import {collect,retryDue,RETRY_MAX} from '../collector/collector.mjs';
import {buildSite} from '../collector/export.mjs';
import {buildGs,buildDemo} from '../tools/build.mjs';
import '../docs/fit.js';
import '../docs/mail.js';
const root=join(dirname(fileURLToPath(import.meta.url)),'..'),config=JSON.parse(readFileSync(join(root,'docs/config.json'),'utf8'));
const raw=(id,extra={})=>({prgId:'100',bizId:String(id),bizNm:'공고 '+id,bizAreaSecd:'3',membrCorpNm:'기관',bizArea:'전국',supoTrgtSecdNm:'전체 오픈',applyStepNm:'신청중',notiEdYmd:'2099-12-31',fstRegDt:'2026-12-01',...extra});
function fixture(fn){return async()=>{const dir=mkdtempSync(join(tmpdir(),'up-'));const db=openDB(join(dir,'t.sqlite'));try{await fn(db);}finally{db.close();rmSync(dir,{recursive:true,force:true});}};}
const fit=r=>KessFit.score({r:'전국',g:'전체 오픈',o:'',...r},config.fit);

test('적합도: 전기 진단은 높고 식품·협력사 전용·먼 지역은 낮다',()=>{
  assert.equal(fit({t:'전기설비 진단 기술개발 지원',o:'한국전력공사'}).level,'high');
  assert.equal(fit({t:'식품안전 컨설팅',o:'백화점'}).level,'low');
  assert.ok(fit({t:'전기안전 교육'}).score>fit({t:'전기안전 교육',g:'협력사 지원'}).score);
  assert.ok(fit({t:'전기안전 교육'}).score>fit({t:'전기안전 교육',r:'강원'}).score);
  assert.equal(fit({t:'ISO 인증 지원'}).reasons.some(x=>x.includes('인증')),true);
  assert.equal(KessFit.score({t:'advisor 모집',o:''},{groups:[{label:'x',weight:9,words:['ISO']}],high:60,mid:40}).score,0);
});
test('관심 판정: 제외 단어가 우선',()=>{
  const s={keywords:['안전'],orgs:['전력'],exclude:['식품']};
  assert.equal(MoaMail.match({t:'안전 교육',o:''},s),true);
  assert.equal(MoaMail.match({t:'식품안전 교육',o:'전력'},s),false);
  assert.equal(MoaMail.match({t:'펀드',o:'한국전력공사'},s),true);
});
test('메일 문구는 HTML을 그대로 넣지 않는다',()=>{
  const m=MoaMail.build([{i:'1:2',t:'<img src=x onerror=1>',o:'a',s:'신청중',ae:'2026-12-31'}],{keywords:['<b>']},{siteUrl:'https://a',stopUrl:'https://b',today:'2026-12-25'});
  assert.doesNotMatch(m.html,/<img|<b>/);assert.match(m.text,/D-6/);
});
test('일시적 실패만 10분 뒤 재시도하고 횟수를 제한한다',fixture(async db=>{
  const broken=async p=>p==='/robots.txt'?'User-agent: *\nAllow: /':JSON.stringify({total:5,rows:[raw(1)]});
  const o={wait:async()=>{},fetchText:broken};
  for(let i=1;i<=RETRY_MAX;i++){
    await assert.rejects(collect(db,{...o,force:true}),new RegExp(`재시도 \\(${i}/`));
    assert.equal(retryDue(db),false);assert.equal(retryDue(db,new Date(Date.now()+11*60000)),true);
  }
  await assert.rejects(collect(db,{...o,force:true}),e=>!/재시도/.test(e.message));
  assert.equal(meta(db,'retryAt'),'');
  await assert.rejects(collect(db,{force:true,wait:async()=>{},fetchText:async()=>{throw Error('HTTP 403');}}),/403/);
  assert.equal(meta(db,'retryAt'),'');   // 차단으로 보이는 오류는 재시도하지 않는다
}));
test('재시도에 성공하면 예약이 지워진다',fixture(async db=>{
  await assert.rejects(collect(db,{force:true,wait:async()=>{},fetchText:async()=>{throw Object.assign(Error('끊김'),{retryable:true});}}));
  db.prepare("UPDATE meta SET value=? WHERE key='retryAt'").run(new Date(0).toISOString());
  await collect(db,{wait:async()=>{},fetchText:async p=>p==='/robots.txt'?'User-agent: *\nAllow: /':JSON.stringify({total:1,rows:[raw(1)]})});
  assert.equal(meta(db,'retryAt'),'');
}));
test('내보내기: 신청할 수 있는 공고에 점수와 이유를 붙인다',fixture(async db=>{
  commitSnapshot(db,[normalize(raw(1,{bizNm:'전기안전 진단 지원'}))],1);
  const r=buildSite(db,new Date(),config)['open.json'][0];
  assert.equal(r.q,KessFit.score(r,config.fit).score);assert.ok(r.y.length>0);
}));

// ── Apps Script: 구글 서비스를 흉내 내어 등록 → 확인 → 새 공고 발송 → 해지까지
function google(site){
  let cells=[],props={},quota=100,fail=false;const mails=[];
  const S={getMaxRows:()=>1000,setFrozenRows(){},getLastRow:()=>cells.length,appendRow:r=>cells.push([...r]),deleteRow:n=>cells.splice(n-1,1),
    getRange:(r,c,n=1,m=1)=>({setNumberFormat(){return this;},setValues:v=>{v.forEach((x,i)=>{cells[r-1+i]||=[];x.forEach((y,j)=>cells[r-1+i][c-1+j]=y);});},setValue:v=>{cells[r-1][c-1]=v;},getValues:()=>cells.slice(r-1,r-1+n).map(x=>x.slice(c-1,c-1+m))})};
  let sheet=null;
  const ctx=vm.createContext({console:{error(){}},Date,Math,JSON,
    SpreadsheetApp:{getActiveSpreadsheet:()=>({getSheetByName:()=>sheet,insertSheet:()=>sheet=S})},
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},Logger:{log(){}},
    Utilities:{getUuid:()=>crypto.randomUUID(),formatDate:()=>'2026-12-25'},
    ContentService:{MimeType:{JSON:1},createTextOutput:t=>({setMimeType:()=>JSON.parse(t)})},
    ScriptApp:{getService:()=>({getUrl:()=>'https://gs/exec'}),getProjectTriggers:()=>[],newTrigger:()=>({timeBased:()=>({everyHours:()=>({create(){}})})})},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]??null,setProperty:(k,v)=>{props[k]=v;}})},
    MailApp:{getRemainingDailyQuota:()=>quota,sendEmail:m=>{if(fail)throw Error('발송 실패');mails.push(m);quota--;}},
    UrlFetchApp:{fetch:u=>({getContentText:()=>JSON.stringify(site[u.replace(/^.*sangsaeng-monitor\//,'').replace(/\?.*/,'')])})}});
  vm.runInContext(buildGs(),ctx);
  return {ctx,mails,get cells(){return cells;},set fail(v){fail=v;},post:b=>ctx.doPost({postData:{contents:JSON.stringify(b)}})};
}
test('메일 알림: 확인해야 켜지고, 맞는 새 공고만 한 번씩, 실패하면 다음에 다시, 끄면 삭제',()=>{
  const n=(i,t,f,q=0)=>({i:'1:'+i,t,o:'기관',s:'신청중',ae:'2099-01-01',q,...(f?{f}:{})});
  const site={'config.json':config,'data/meta.json':{lastSuccess:'2026-12-01T00:00:00Z',baselineAt:'2026-11-01T00:00:00Z',open:1},'data/open.json':[n(1,'전기 교육','2026-12-01T00:00:00Z')]};
  const g=google(site),b={email:'Hong@kess.kr',keywords:['전기','=SUM(1)'],orgs:[],exclude:['식품'],fit:true,consent:true};
  g.ctx.setup();
  assert.equal(g.post({...b,email:'a@evil.com'}).ok,false);assert.equal(g.post({...b,email:'a@kess.kr,b@kess.kr'}).ok,false);assert.equal(g.post({...b,consent:false}).ok,false);
  assert.equal(g.post(b).ok,true);assert.equal(g.post(b).ok,false);   // 10분 안에 거듭 신청하면 막는다
  assert.equal(g.cells[1][2],'전기, SUM(1)');                              // 시트 수식으로 바뀌지 않게
  const token=g.cells[1][0];
  g.ctx.notifyNew();assert.equal(g.mails.length,1);                       // 확인 전에는 확인 메일뿐
  g.ctx.confirmByToken(token);assert.match(g.mails[1].subject,/등록 완료 \(해당 공고 1건/);
  site['data/meta.json'].lastSuccess='2026-12-02T00:00:00Z';
  site['data/open.json'].push(n(2,'전기 진단','2026-12-02T00:00:00Z'),n(3,'전기 식품','2026-12-02T00:00:00Z'),n(4,'무관','2026-12-02T00:00:00Z'),n(5,'추천','2026-12-02T00:00:00Z',90));
  g.fail=true;g.ctx.notifyNew();assert.equal(g.mails.length,2);
  g.fail=false;g.ctx.notifyNew();assert.equal(g.mails.length,3);assert.match(g.mails[2].subject,/새 공고 2건/);
  assert.doesNotMatch(g.mails[2].body,/전기 식품|무관|전기 교육/);
  g.ctx.notifyNew();assert.equal(g.mails.length,3);
  g.ctx.stopByToken(token);assert.equal(g.cells.length,1);
});
test('올려 둔 Code.gs가 최신이고, 심사용 파일은 메일 서버 말고는 외부에 접속하지 않는다',()=>{
  assert.equal(readFileSync(join(root,'apps-script/Code.gs'),'utf8').replace(/\r\n/g,'\n'),buildGs());
  const h=buildDemo();assert.match(h,/connect-src https:\/\/script\.google\.com https:\/\/script\.googleusercontent\.com;/);assert.doesNotMatch(h,/<(?:script|link|img)[^>]+(?:src|href)="https?:/);
});

const rowV=(id,ae='2026-12-31')=>({i:'1:'+id,t:'교육 '+id,s:'신청중',r:'전국',g:'전체 오픈',ae,as:'2026-12-01',f:'2026-12-24T00:00:00Z'});
function makeV(){
 const site={'config.json':config,'data/meta.json':{lastSuccess:'2026-12-25T00:00:00Z',baselineAt:'2026-11-01T00:00:00Z'},'data/open.json':[rowV(1),rowV(2)]};
 const g=google(site);
 g.ctx.Utilities.formatDate=(v,z,f)=>f==='H'?'9':'2026-12-28';
 const b={email:'test@kess.kr',keywords:['교육'],consent:true,opt:{news:false,week:true,change:true,days:[7,3,1],watch:{'1:1':'review','1:2':'fav'},key:'a'.repeat(64)}};
 g.ctx.setup();assert.ok(g.post(b).ok);g.ctx.confirmByToken(g.cells[1][0]);
 return {g,site,b,rows:site['data/open.json']};
}
test('월요일 KST 9시 이전 제외, D-7·3·1 합산, 재실행 방지',()=>{
 const {g}=makeV(),sub=g.ctx.rows_()[0];sub.opt.watch['1:3']='fav';
 const list=[rowV(1,'2027-01-04'),rowV(2),rowV(3,'2026-12-29')];
 let st={};for(const hour of [8,9,10]){
  const p=g.ctx.plan_(sub,list,60,st,'2026-12-28',hour);st=p.state;
  assert.equal(p.weekly,hour===9);assert.equal(p.sections[0]?.items.length||0,hour===9?3:0);
 }
});
test('발송 실패 후 재시도, 요약 중복 방지, 변경 전후 표시와 원문 링크',()=>{
 const {g,rows}=makeV();rows[0].ae='2027-01-05';rows[0].g='협력사 지원';rows[0].r='서울';
 g.fail=true;g.ctx.notifyNew();g.fail=false;g.ctx.notifyNew();g.ctx.notifyNew();assert.equal(g.mails.length,2);
 const m=g.mails[1];assert.match(m.subject,/주간 요약/);for(const v of ['전국 → 서울','전체 오픈 → 협력사 지원','2026-12-31 → 2027-01-05','D-3','검토 중','지난 7일','이번 주 마감','businessView'])assert.ok(m.body.includes(v),v)
});
test('동기화 인증·역순 쓰기 방지 및 신청완료·제외·빈 주간 요약 생략',()=>{
 const {g,b}=makeV();const a={action:'sync',email:b.email,key:b.opt.key,rev:1,watch:{'1:1':'skip','1:2':'applied'}};
 assert.equal(g.post({...a,key:'bad'}).ok,false);assert.ok(g.post(a).ok);assert.equal(g.post(a).ok,false);g.ctx.notifyNew();assert.equal(g.mails.length,1)
});
test('조기 마감과 공고명 변경 알림, 마감 제외',()=>{
 const {g,rows}=makeV();rows[0].s='신청완료';rows[0].t='교육 종료';g.ctx.notifyNew();assert.match(g.mails[1].body,/신청중 → 신청완료/);assert.match(g.mails[1].body,/교육 1 → 교육 종료/);assert.equal(g.mails[1].body.match(/D-3/g).length,1)
});
test('마감일 연장 후 새 날짜에 다시 알림',()=>{
 const {g}=makeV(),s=g.ctx.rows_()[0];s.opt.week=false;
 let plan=g.ctx.plan_(s,[rowV(1)],60,{},'2026-12-28',9);assert.equal(plan.sections[0].title,'마감 임박');
 plan=g.ctx.plan_(s,[rowV(1,'2027-01-01')],60,plan.state,'2026-12-28',10);assert.equal(plan.sections[0].title,'공고 변경');
 plan=g.ctx.plan_(s,[rowV(1,'2027-01-01')],60,plan.state,'2026-12-29',9);assert.equal(plan.sections[0].title,'마감 임박');
});
