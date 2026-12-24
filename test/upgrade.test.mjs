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
import {readConfig,judgeNew} from '../collector/ai.mjs';
import {buildGs,buildDemo} from '../tools/build.mjs';
import '../docs/fit.js';
import '../docs/mail.js';
const root=join(dirname(fileURLToPath(import.meta.url)),'..'),config=readConfig(root);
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
test('AI 판정: 저장·재사용, 엉뚱한 값은 버리고 키가 없으면 기준표 점수',fixture(async db=>{
  commitSnapshot(db,[normalize(raw(1)),normalize(raw(2)),normalize(raw(3,{applyStepNm:'신청완료',notiEdYmd:'2020-01-01'}))],3);
  assert.equal(await judgeNew(db,config,{key:''}),0);
  assert.equal(buildSite(db,new Date(),config)['open.json'][0].a,undefined);
  let asked=0;const ask=async l=>{asked+=l.length;return [{id:'100:1',score:88,reason:'진단 업무에 직접 도움'},{id:'100:2',score:900,reason:'x'},{id:'7:7',score:50,reason:'없는 공고'}];};
  assert.equal(await judgeNew(db,config,{key:'k',ask,wait:async()=>{}}),1);assert.equal(asked,2);
  const o=buildSite(db,new Date(),config)['open.json'];
  assert.deepEqual([o[0].q,o[0].a,o[0].y],[88,1,['진단 업무에 직접 도움']]);assert.equal(o[1].a,undefined);
  asked=0;await judgeNew(db,config,{key:'k',ask,wait:async()=>{}});assert.equal(asked,1);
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
test('올려 둔 Code.gs가 최신이고, 심사용 파일은 외부 주소를 부르지 않는다',()=>{
  assert.equal(readFileSync(join(root,'apps-script/Code.gs'),'utf8').replace(/\r\n/g,'\n'),buildGs());
  const h=buildDemo();assert.match(h,/connect-src 'none'/);assert.doesNotMatch(h,/<(?:script|link|img)[^>]+(?:src|href)="https?:/);
});
