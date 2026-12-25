// 자동으로 만든 파일입니다. 고칠 때는 apps-script/main.gs와 docs/mail.js를 고친 뒤 node tools/build.mjs를 실행하세요.
'use strict';
// 키워드 일치 판정과 알림 메일 문구. 웹페이지와 Apps Script(메일 발송)가 같은 코드를 쓴다.
globalThis.MoaMail=(()=>{
  const LIMIT=30;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const has=(text,words)=>(words||[]).some(w=>w&&text.includes(String(w).toLowerCase()));
  // 제외 단어가 있으면 빼고, 공고명에 키워드가 있거나 기관명이 맞으면 관심 공고로 본다.
  function match(r,s){
    const t=(r.t||'').toLowerCase(),o=(r.o||'').toLowerCase();
    if(has(t+' '+o,s.exclude))return false;
    return has(t,s.keywords)||has(o,s.orgs);
  }
  const canApply=r=>r.s==='신청중'||r.s==='신청예정';
  const wants=(r,s,high)=>canApply(r)&&(match(r,s)||(!!s.fit&&Number.isFinite(r.q)&&r.q>=high));
  function link(r){const [p,b]=String(r.i).split(':');return `https://www.winwinnuri.or.kr/pg/businessView.do?pageNumber=1&prgIdH=${encodeURIComponent(p)}&bizIdH=${encodeURIComponent(b)}&returnUrl=%2Fpg%2FselectPgSearchList.do`;}
  function left(r,today){
    if(!/^\d{4}-\d\d-\d\d$/.test(r.ae||''))return '마감일 미표기';
    const n=Math.round((Date.parse(r.ae)-Date.parse(today))/86400000);
    return `${r.ae} 마감${n>0?` (D-${n})`:n===0?' (오늘)':''}`;
  }
  // first=true면 등록 직후 보내는 '지금 신청할 수 있는 공고' 메일
  function build(rows,s,{siteUrl,stopUrl,today,first=false}){
    const list=[...rows].sort((a,b)=>(b.q||0)-(a.q||0)||(a.ae||'9').localeCompare(b.ae||'9')),shown=list.slice(0,LIMIT),rest=list.length-shown.length;
    const head=first?(list.length?`알림을 켰습니다. 지금 신청할 수 있는 공고가 ${list.length}건 있습니다.`:'알림을 켰습니다. 지금은 맞는 공고가 없고, 새로 올라오면 알려드립니다.'):`등록한 조건에 맞는 새 공고가 ${list.length}건 올라왔습니다.`;
    const subject=first?`[상생 모아] 알림 등록 완료 (해당 공고 ${list.length}건)`:`[상생 모아] 새 공고 ${list.length}건: ${String(list[0]?.t||'').replace(/\s+/g,' ').trim().slice(0,40)}`;
    const cond=[s.keywords?.length&&`키워드 ${s.keywords.join(', ')}`,s.orgs?.length&&`기관 ${s.orgs.join(', ')}`,s.exclude?.length&&`제외 ${s.exclude.join(', ')}`,s.fit&&'KESS 적합도 높은 공고 포함'].filter(Boolean).join(' / ');
    const why=r=>Number.isFinite(r.q)?`적합도 ${r.q}점${r.y?.length?` · ${r.y.join(', ')}`:''}`:'';
    const text=[head,'',...shown.map(r=>`■ ${r.t}\n  ${r.o||''} | ${left(r,today)} | ${r.r||'지역 미표기'} | ${r.g||''}\n${why(r)?`  ${why(r)}\n`:''}  ${link(r)}\n`),rest?`외 ${rest}건은 사이트에서 볼 수 있습니다.`:'',`사이트: ${siteUrl}`,`등록 조건: ${cond}`,`알림 끄기: ${stopUrl}`,'신청 자격은 상생누리 원문에서 확인하세요.'].filter(x=>x!=='').join('\n');
    const html=`<div style="max-width:640px;font-family:'Malgun Gothic',sans-serif;color:#1c2333;font-size:14px;line-height:1.6">
<p style="font-size:16px;font-weight:bold;margin:0 0 14px">${esc(head)}</p>
${shown.map(r=>`<div style="border-top:1px solid #dfe4ec;padding:12px 0"><a href="${esc(link(r))}" style="color:#1f3faf;font-size:15px;font-weight:bold;text-decoration:none">${esc(r.t)}</a><br><span style="color:#566074">${esc(r.o)} · ${esc(left(r,today))} · ${esc(r.r||'지역 미표기')} · ${esc(r.g)}</span>${why(r)?`<br><span style="color:#2f6f2b">${esc(why(r))}</span>`:''}</div>`).join('\n')}
${rest?`<p>외 ${rest}건은 사이트에서 볼 수 있습니다.</p>`:''}
<p style="border-top:1px solid #dfe4ec;padding-top:12px"><a href="${esc(siteUrl)}" style="color:#1f3faf">상생 모아에서 보기</a></p>
<p style="color:#6b7385;font-size:12px">등록 조건: ${esc(cond)}<br>신청 자격은 상생누리 원문에서 확인하세요.</p>
<p style="border-top:1px solid #dfe4ec;padding-top:14px;margin:14px 0 0"><a href="${esc(stopUrl)}" style="display:inline-block;border:1px solid #8b93a5;border-radius:8px;padding:8px 16px;color:#1c2333;font-weight:bold;text-decoration:none">알림 끄기</a><br><span style="color:#6b7385;font-size:12px">더 받지 않으려면 누르세요. 저장된 메일 주소와 키워드도 삭제됩니다.</span></p></div>`;
    return {subject,text,html};
  }
  return {match,wants,canApply,link,build,esc};
})();

// ───────────── 상생 모아 메일 알림 (구글 시트에 붙은 Apps Script) ─────────────
// 등록 정보(메일·키워드)는 이 시트에만 저장되고 GitHub에는 올라가지 않는다.
const SITE='https://moon2wy.github.io/sangsaeng-monitor/';
const ALLOWED_DOMAINS=['kess.kr'];   // 이 주소로 끝나는 메일만 등록 가능
const SHEET='알림등록',MAX_SUBS=80;
const COLS=['토큰','메일','키워드','기관','제외','적합도높음포함','상태','마지막발송기준','등록일','알림설정'];

/** 처음 한 번 실행: 시트를 만들고 1시간마다 새 공고를 확인하게 한다. */
function setup(){
  sheet_().getRange(1,10).setValue('알림설정');
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='notifyNew').forEach(t=>ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('notifyNew').timeBased().everyHours(1).create();
  const n=JSON.parse(UrlFetchApp.fetch(SITE+'data/meta.json').getContentText()).open;
  Logger.log('준비 완료. 진행 중 공고 '+n+'건 확인, 오늘 보낼 수 있는 메일 '+MailApp.getRemainingDailyQuota()+'통');
}
function sheet_(){
  const book=SpreadsheetApp.getActiveSpreadsheet();let s=book.getSheetByName(SHEET);
  if(!s){s=book.insertSheet(SHEET);s.getRange(1,1,s.getMaxRows(),COLS.length).setNumberFormat('@');s.getRange(1,1,1,COLS.length).setValues([COLS]);s.setFrozenRows(1);}
  if(s.getMaxColumns&&s.getMaxColumns()<22)s.insertColumnsAfter(s.getMaxColumns(),22-s.getMaxColumns());
  return s;
}
function rows_(){
  const s=sheet_(),n=s.getLastRow()-1;if(n<1)return [];
  const list=v=>String(v).split(',').map(x=>x.trim()).filter(Boolean);
  return s.getRange(2,1,n,COLS.length).getValues().map((v,i)=>({row:i+2,token:String(v[0]),email:String(v[1]),keywords:list(v[2]),orgs:list(v[3]),exclude:list(v[4]),fit:String(v[5])==='Y',state:String(v[6]),last:String(v[7]),at:String(v[8]),opt:parse_(v[9],null)}));
}
function locked_(fn){const l=LockService.getScriptLock();l.waitLock(20000);try{return fn();}finally{l.releaseLock();}}
const today_=()=>Utilities.formatDate(new Date(),'Asia/Seoul','yyyy-MM-dd');
const json_=o=>ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const url_=(a,token)=>ScriptApp.getService().getUrl()+'?a='+a+'&t='+token;
function getJson_(name,v){return JSON.parse(UrlFetchApp.fetch(SITE+name+'?v='+encodeURIComponent(v||Date.now())).getContentText());}

/** 웹페이지의 등록 요청. 본인 메일인지 확인 메일로 검증한 뒤에만 알림이 켜진다. */
function doPost(e){
  try{
    const b=JSON.parse(e.postData.contents);
    if(b.action==='sync')return syncWatch_(b);
    const opt=options_(b.opt);
    const words=v=>[...new Set((Array.isArray(v)?v:[]).map(x=>String(x).replace(/[,\r\n\t]/g,' ').trim().replace(/^[=+\-@]+/,'').slice(0,30)).filter(Boolean))].slice(0,20);
    const email=String(b.email||'').trim().toLowerCase();
    if(!/^[a-z0-9._%-]{1,64}@[a-z0-9.-]{1,120}$/.test(email)||!ALLOWED_DOMAINS.includes(email.split('@')[1]))return json_({ok:false,message:'회사 메일('+ALLOWED_DOMAINS.join(', ')+')만 등록할 수 있습니다.'});
    if(b.consent!==true)return json_({ok:false,message:'정보 저장 동의가 필요합니다.'});
    const s={keywords:words(b.keywords),orgs:words(b.orgs),exclude:words(b.exclude),fit:b.fit===true};
    if(!opt&&!s.keywords.length&&!s.orgs.length&&!s.fit)return json_({ok:false,message:'키워드나 기관을 하나 이상 넣어 주세요.'});
    return locked_(()=>{
      const all=rows_(),mine=all.filter(r=>r.email===email&&r.state==='확인대기');
      if(mine.some(r=>Date.now()-new Date(r.at)<10*60000))return json_({ok:false,message:'방금 확인 메일을 보냈습니다. 메일함을 확인하세요.'});
      if(new Set(all.map(r=>r.email)).size>=MAX_SUBS&&!all.some(r=>r.email===email))return json_({ok:false,message:'등록 인원이 가득 찼습니다.'});
      if(MailApp.getRemainingDailyQuota()<5)return json_({ok:false,message:'오늘 보낼 수 있는 메일을 모두 썼습니다. 내일 다시 해 주세요.'});
      mine.map(r=>r.row).sort((a,b)=>b-a).forEach(n=>sheet_().deleteRow(n));
      const token=(Utilities.getUuid()+Utilities.getUuid()).replace(/-/g,'');
      sheet_().appendRow([token,email,s.keywords.join(', '),s.orgs.join(', '),s.exclude.join(', '),s.fit?'Y':'N','확인대기','',new Date().toISOString(),opt?JSON.stringify(opt):'']);
      const kinds=opt?[opt.news&&'신규',opt.change&&'변경',opt.week&&'주간 요약',...opt.days.map(d=>'D-'+d)].filter(Boolean).join(', '):'신규';
    const u=url_('on',token);
      MailApp.sendEmail({to:email,name:'상생 모아',subject:'[상생 모아] 알림 등록을 확인해 주세요',
        body:'알림 종류 '+kinds+' (기존 설정 교체)\n아래 주소에서 [알림 켜기]를 눌러야 등록이 끝납니다.\n'+u+'\n\n직접 신청하지 않았다면 이 메일을 무시하세요.',
        htmlBody:'<p>신청 알림 '+kinds+' · 이 메일 주소의 기존 설정을 교체합니다. 직접 신청한 경우에만 확인하세요.</p><p>아래 단추를 누르고 [알림 켜기]를 선택하면 등록이 끝납니다.</p><p><a href="'+MoaMail.esc(u)+'" style="background:#1f3faf;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">등록 확인하기</a></p><p>키워드: '+MoaMail.esc(s.keywords.join(', ')||'없음')+'</p><p style="color:#6b7385">직접 신청하지 않았다면 이 메일을 무시하세요.</p>'});
      return json_({ok:true,message:'확인 메일을 보냈습니다. 메일에서 [알림 켜기]를 눌러 주세요.'});
    });
  }catch(err){console.error(err);return json_({ok:false,message:'등록하지 못했습니다. 잠시 뒤 다시 해 주세요.'});}
}

/** 메일 속 링크. 메일 보안 프로그램이 링크를 미리 열어도 처리되지 않게 단추를 한 번 더 누르게 한다. */
function doGet(e){
  if(e.parameter.api==='alerts')return json_({version:2});
  const a=e.parameter.a==='off'?'off':'on',t=/^[0-9a-f]{64}$/.test(e.parameter.t||'')?e.parameter.t:'';
  const label=a==='on'?'알림 켜기':'알림 끄기',fn=a==='on'?'confirmByToken':'stopByToken';
  return HtmlService.createHtmlOutput('<body style="font-family:sans-serif;padding:32px;text-align:center"><h2>상생 모아</h2><p id="m">아래 단추를 눌러 주세요.</p><button id="b" style="font-size:16px;padding:12px 24px">'+label+'</button><script>const b=document.getElementById("b"),m=document.getElementById("m");b.onclick=()=>{b.disabled=true;m.textContent="처리하는 중";google.script.run.withSuccessHandler(x=>{m.textContent=x;b.hidden=true;}).withFailureHandler(()=>{m.textContent="처리하지 못했습니다. 다시 눌러 주세요.";b.disabled=false;}).'+fn+'("'+t+'");};</script></body>').setTitle('상생 모아 알림').addMetaTag('viewport','width=device-width,initial-scale=1');
}
function confirmByToken(token){
  return locked_(()=>{
    const all=rows_(),me=all.find(r=>r.token===token);
    if(!token||!me)return '이미 처리되었거나 만료된 주소입니다.';
    if(me.state==='사용중')return '이미 켜져 있습니다.';
    const meta=getJson_('data/meta.json'),open=getJson_('data/open.json',meta.lastSuccess),high=getJson_('config.json').fit.high;
    const last=open.reduce((m,r)=>r.f&&r.f>m?r.f:m,meta.baselineAt||'');
    if(me.opt)writeState_(me,{snap:snapshot_(me,open,high)});
    if(!me.opt||me.opt.news)send_(me,open.filter(r=>MoaMail.wants(r,me,high)&&(!me.opt||relevant_(r,me,high))),true);
    sheet_().getRange(me.row,7,1,2).setValues([['사용중',last]]);
    // 같은 메일의 예전 등록은 새 조건으로 바꾼다.
    all.filter(r=>r.email===me.email&&r.token!==token).map(r=>r.row).sort((a,b)=>b-a).forEach(n=>sheet_().deleteRow(n));

    return '알림을 켰습니다. 선택한 조건에 따라 앞으로도 안내 메일을 받습니다.';
  });
}
function stopByToken(token){
  return locked_(()=>{
    const me=token&&rows_().find(r=>r.token===token);if(!me)return '이미 꺼져 있습니다.';
    sheet_().deleteRow(me.row);return '알림을 끄고 등록 정보를 삭제했습니다.';
  });
}
function send_(sub,list,first){
  const m=MoaMail.build(list,sub,{siteUrl:SITE,stopUrl:url_('off',sub.token),today:today_(),first});
  MailApp.sendEmail({to:sub.email,name:'상생 모아',subject:m.subject,body:m.text,htmlBody:m.html});
}

// 알림 v2. 상태와 발송 이력은 등록 행에만 저장한다. 구독 해지 시 행 전체를 삭제한다.
function parse_(s,d){return s?JSON.parse(s):d}
function watch_(obj){
  const out={};
  for(const [id,status] of Object.entries(obj||{})){
    if(/^\d{1,15}:\d{1,15}$/.test(id)&&['fav','review','applied','skip'].includes(status))out[id]=status;
  }
  if(Object.keys(out).length>800)throw Error('관심 목록이 800건을 초과했습니다.');
  return out;
}
function options_(v){
  if(!v)return null;
  const days=[7,3,1].filter(n=>Array.isArray(v.days)&&v.days.includes(n));
  if(!/^[0-9a-f]{64}$/.test(v.key||'')||!(v.news||v.change||v.week||days.length))throw Error('알림 설정 오류');
  return {news:v.news===true,change:v.change===true,week:v.week===true,days,key:v.key,watch:watch_(v.watch),rev:0};
}
function syncWatch_(b){
  return locked_(()=>{
    const r=rows_().find(x=>x.opt&&x.opt.key===b.key&&x.email===b.email&&x.state==='사용중');
    if(!r)return json_({ok:false,message:'메일에서 알림을 켠 뒤 이 브라우저에서 다시 동기화하세요.'});
    if(!Number.isSafeInteger(b.rev)||b.rev<=r.opt.rev)return json_({ok:false,message:'최신 브라우저에서 다시 시도하세요.'});
    r.opt.watch=watch_(b.watch);r.opt.rev=b.rev;
    sheet_().getRange(r.row,10).setValue(JSON.stringify(r.opt));
    return json_({ok:true,message:'공고 상태 동기화 완료'});
  });
}
const fields_={t:'공고명',as:'신청 시작',ae:'신청 마감',g:'신청 대상',r:'지역',s:'신청 상태'};
function stopped_(o,id){return ['skip','applied'].includes(o.watch[id])}
function followed_(o,id){return ['fav','review'].includes(o.watch[id])}
function relevant_(r,sub,high){
  if(stopped_(sub.opt,r.i))return false;
  if(followed_(sub.opt,r.i))return true;
  const text=(r.t+' '+r.o).toLowerCase();
  return !sub.exclude.some(x=>text.includes(x.toLowerCase()))&&(MoaMail.match(r,sub)||(sub.fit&&r.q>=high));
}
function shift_(d,n){return new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10)}
function snapshot_(sub,open,high){
  const snap={};
  for(const r of open)if(relevant_(r,sub,high))snap[r.i]=Object.keys(fields_).map(k=>r[k]||'');
  return snap;
}
function writeState_(r,state){
  const s=JSON.stringify(state);
  if(s.length>480000)throw Error('상태 저장 용량 초과');
  sheet_().getRange(r.row,11,1,12).setValues([Array.from({length:12},(_,i)=>'s'+s.slice(i*40000,(i+1)*40000))]);
}
function readState_(r){
  const s=sheet_().getRange(r.row,11,1,12).getValues()[0].map(v=>String(v||'').slice(1)).join('');
  return parse_(s,{});
}
function plan_(sub,open,high,old,today,hour){
  const o=sub.opt,snap=snapshot_(sub,open,high),diff=[],due=[],news=[],past=shift_(today,-7),end=shift_(today,6);
  const history=(old.history||[]).filter(x=>x.day>=past&&!stopped_(o,x.r.i));
  const eligible=r=>MoaMail.canApply(r)&&(!r.ae||r.ae>=today);
  const date=r=>r.f?new Date(Date.parse(r.f)+32400000).toISOString().slice(0,10):r.d;
  const stamp=old.day===today?old.sent||[]:[];
  const sent=new Set(stamp);
  const active=[];
  for(const r of open){
    if(stopped_(o,r.i))continue;
    const prev=old.snap?.[r.i],now=snap[r.i]||Object.keys(fields_).map(k=>r[k]||'');
    if(prev){
      const changes=Object.values(fields_).flatMap((name,i)=>prev[i]===now[i]?[]:[name+' '+(prev[i]||'미표기')+' → '+(now[i]||'미표기')]);
      if(changes.length){
        const entry={r:{i:r.i,t:r.t,ae:r.ae},note:changes.join(' / '),day:today};
        history.push(entry);if(o.change)diff.push(entry);
      }
    }
    if(!snap[r.i]||!eligible(r))continue;
    active.push(r);
    const left=(Date.parse(r.ae)-Date.parse(today))/86400000;
    const id=r.i+'|'+r.ae;
    if(hour>=9&&followed_(o,r.i)&&o.days.includes(left)&&!sent.has(id)){
      due.push({r,note:'D-'+left});sent.add(id);
    }
    if(o.news&&r.f&&r.f>sub.last&&MoaMail.wants(r,sub,high))news.push({r});
  }
  const sections=[];
  const add=(title,items)=>{if(items.length)sections.push({title,items})};
  add('마감 임박',due);add('공고 변경',diff);add('새 공고',news);
  let week=old.week,weekly=false;
  if(o.week&&hour>=9&&new Date(today+'T00:00:00Z').getUTCDay()===1&&week!==today){
    week=today;const size=sections.length;
    add('지난 7일 신규 공고',active.filter(r=>date(r)>=past&&date(r)<today).map(r=>({r})));
    add('이번 주 마감',active.filter(r=>r.ae>=today&&r.ae<=end).sort((a,b)=>a.ae.localeCompare(b.ae)).map(r=>({r})));
    add('최근 변경',history);
    add('검토 중',active.filter(r=>o.watch[r.i]==='review').map(r=>({r})));
    weekly=sections.length>size;
  }
  return {sections,weekly,state:{snap,day:today,sent:[...sent],week,history:o.week?history:[]}};
}
function digest_(me,plan,today){
  const e=MoaMail.esc,stop=url_('off',me.token);
  const subject='[상생 모아] '+(plan.weekly?'주간 요약 · ':'')+plan.sections.slice(0,3).map(s=>s.title+' '+s.items.length+'건').join(' / ');
  let body=subject+'\n'+today+'\n',html='<div style="font:15px/1.65 sans-serif;max-width:690px;color:#17314c"><strong>상생 모아　'+today+'</strong>';
  for(const s of plan.sections){
    body+='\n'+s.title+' '+s.items.length+'건\n';html+='<h3 style="color:#3369b3">'+s.title+' '+s.items.length+'건</h3>';
    for(const {r,note} of s.items.slice(0,30)){
      const u=MoaMail.link(r),desc=[note,r.o,r.ae?'마감 '+r.ae:''].filter(Boolean).join(' · ');
      body+=r.t+'\n'+desc+'\n'+u+'\n';
      html+='<p><a href="'+e(u)+'">'+e(r.t)+'</a><br>'+e(desc)+'</p>';
    }
    if(s.items.length>30){html+='<p>나머지 공고는 사이트에서 확인하세요.</p>';body+='나머지 공고는 사이트에서 확인하세요.\n'}
  }
  html+='<hr><a href="'+SITE+'">전체 공고</a> · <a href="'+e(stop)+'">알림 끄기</a></div>';
  MailApp.sendEmail({to:me.email,name:'상생 모아',subject,body:body+'\n전체 공고 '+SITE+'\n알림 끄기 '+stop,htmlBody:html});
}
function notifyNew(){
  return locked_(()=>{
    const sh=sheet_();
    rows_().filter(r=>r.state==='확인대기'&&Date.now()-new Date(r.at)>86400000).sort((a,b)=>b.row-a.row).forEach(r=>sh.deleteRow(r.row));
    const users=rows_().filter(r=>r.state==='사용중');if(!users.length)return;
    const meta=getJson_('data/meta.json'),open=getJson_('data/open.json',meta.lastSuccess),high=getJson_('config.json').fit.high;
    if(!meta.lastSuccess||!Array.isArray(open)||!open.length)return;
    const today=today_(),hour=Number(Utilities.formatDate(new Date(),'Asia/Seoul','H'));
    let fail=0;
    for(const me of users)try{
      const last=open.reduce((m,r)=>r.f&&r.f>m?r.f:m,me.last);
      if(!me.opt){
        const fresh=open.filter(r=>r.f&&r.f>me.last&&MoaMail.wants(r,me,high));
        if(fresh.length){if(MailApp.getRemainingDailyQuota()<1)continue;send_(me,fresh,false)}
      }else{
        const old=readState_(me),plan=plan_(me,open,high,old,today,hour);
        if(JSON.stringify(plan.state).length>480000)throw Error('상태 저장 용량 초과');
        if(plan.sections.length){if(MailApp.getRemainingDailyQuota()<1)continue;digest_(me,plan,today)}
        if(JSON.stringify(old)!==JSON.stringify(plan.state))writeState_(me,plan.state);
      }
      if(last!==me.last)sh.getRange(me.row,8).setValue(last);
    }catch(err){fail++;console.error('알림 처리 실패',me.row,err.message)}
    if(fail)console.error('다음 실행 시 재시도',fail);
  });
}
