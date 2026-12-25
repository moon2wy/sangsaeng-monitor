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
const COLS=['토큰','메일','키워드','기관','제외','적합도높음포함','상태','마지막발송기준','등록일'];

/** 처음 한 번 실행: 시트를 만들고 1시간마다 새 공고를 확인하게 한다. */
function setup(){
  sheet_();
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='notifyNew').forEach(t=>ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('notifyNew').timeBased().everyHours(1).create();
  const n=JSON.parse(UrlFetchApp.fetch(SITE+'data/meta.json').getContentText()).open;
  Logger.log('준비 완료. 진행 중 공고 '+n+'건 확인, 오늘 보낼 수 있는 메일 '+MailApp.getRemainingDailyQuota()+'통');
}
function sheet_(){
  const book=SpreadsheetApp.getActiveSpreadsheet();let s=book.getSheetByName(SHEET);
  if(!s){s=book.insertSheet(SHEET);s.getRange(1,1,s.getMaxRows(),COLS.length).setNumberFormat('@');s.getRange(1,1,1,COLS.length).setValues([COLS]);s.setFrozenRows(1);}
  return s;
}
function rows_(){
  const s=sheet_(),n=s.getLastRow()-1;if(n<1)return [];
  const list=v=>String(v).split(',').map(x=>x.trim()).filter(Boolean);
  return s.getRange(2,1,n,COLS.length).getValues().map((v,i)=>({row:i+2,token:String(v[0]),email:String(v[1]),keywords:list(v[2]),orgs:list(v[3]),exclude:list(v[4]),fit:String(v[5])==='Y',state:String(v[6]),last:String(v[7]),at:String(v[8])}));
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
    const words=v=>[...new Set((Array.isArray(v)?v:[]).map(x=>String(x).replace(/[,\r\n\t]/g,' ').trim().replace(/^[=+\-@]+/,'').slice(0,30)).filter(Boolean))].slice(0,20);
    const email=String(b.email||'').trim().toLowerCase();
    if(!/^[a-z0-9._%-]{1,64}@[a-z0-9.-]{1,120}$/.test(email)||!ALLOWED_DOMAINS.includes(email.split('@')[1]))return json_({ok:false,message:'회사 메일('+ALLOWED_DOMAINS.join(', ')+')만 등록할 수 있습니다.'});
    if(b.consent!==true)return json_({ok:false,message:'정보 저장 동의가 필요합니다.'});
    const s={keywords:words(b.keywords),orgs:words(b.orgs),exclude:words(b.exclude),fit:b.fit===true};
    if(!s.keywords.length&&!s.orgs.length&&!s.fit)return json_({ok:false,message:'키워드나 기관을 하나 이상 넣어 주세요.'});
    return locked_(()=>{
      const all=rows_(),mine=all.filter(r=>r.email===email&&r.state==='확인대기');
      if(mine.some(r=>Date.now()-new Date(r.at)<10*60000))return json_({ok:false,message:'방금 확인 메일을 보냈습니다. 메일함을 확인하세요.'});
      if(new Set(all.map(r=>r.email)).size>=MAX_SUBS&&!all.some(r=>r.email===email))return json_({ok:false,message:'등록 인원이 가득 찼습니다.'});
      if(MailApp.getRemainingDailyQuota()<5)return json_({ok:false,message:'오늘 보낼 수 있는 메일을 모두 썼습니다. 내일 다시 해 주세요.'});
      mine.map(r=>r.row).sort((a,b)=>b-a).forEach(n=>sheet_().deleteRow(n));
      const token=(Utilities.getUuid()+Utilities.getUuid()).replace(/-/g,'');
      sheet_().appendRow([token,email,s.keywords.join(', '),s.orgs.join(', '),s.exclude.join(', '),s.fit?'Y':'N','확인대기','',new Date().toISOString()]);
      const u=url_('on',token);
      MailApp.sendEmail({to:email,name:'상생 모아',subject:'[상생 모아] 알림 등록을 확인해 주세요',
        body:'아래 주소에서 [알림 켜기]를 눌러야 등록이 끝납니다.\n'+u+'\n\n직접 신청하지 않았다면 이 메일을 무시하세요.',
        htmlBody:'<p>아래 단추를 누르고 [알림 켜기]를 선택하면 등록이 끝납니다.</p><p><a href="'+MoaMail.esc(u)+'" style="background:#1f3faf;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">등록 확인하기</a></p><p>키워드: '+MoaMail.esc(s.keywords.join(', ')||'없음')+'</p><p style="color:#6b7385">직접 신청하지 않았다면 이 메일을 무시하세요.</p>'});
      return json_({ok:true,message:'확인 메일을 보냈습니다. 메일에서 [알림 켜기]를 눌러 주세요.'});
    });
  }catch(err){console.error(err);return json_({ok:false,message:'등록하지 못했습니다. 잠시 뒤 다시 해 주세요.'});}
}

/** 메일 속 링크. 메일 보안 프로그램이 링크를 미리 열어도 처리되지 않게 단추를 한 번 더 누르게 한다. */
function doGet(e){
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
    sheet_().getRange(me.row,7,1,2).setValues([['사용중',last]]);
    // 같은 메일의 예전 등록은 새 조건으로 바꾼다.
    all.filter(r=>r.email===me.email&&r.token!==token).map(r=>r.row).sort((a,b)=>b-a).forEach(n=>sheet_().deleteRow(n));
    send_(me,open.filter(r=>MoaMail.wants(r,me,high)),true);
    return '알림을 켰습니다. 지금 신청할 수 있는 공고를 메일로 보냈습니다.';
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

/** 1시간마다: 새 수집이 있으면 사람별로 맞는 새 공고만 보낸다. 같은 공고는 두 번 보내지 않는다. */
function notifyNew(){
  locked_(()=>{
    const props=PropertiesService.getScriptProperties(),meta=getJson_('data/meta.json');
    // 하루가 지나도록 확인하지 않은 등록은 지운다.
    rows_().filter(r=>r.state==='확인대기'&&Date.now()-new Date(r.at)>86400000).map(r=>r.row).sort((a,b)=>b-a).forEach(n=>sheet_().deleteRow(n));
    if(!meta.lastSuccess||props.getProperty('DONE')===meta.lastSuccess)return;
    const open=getJson_('data/open.json',meta.lastSuccess),high=getJson_('config.json').fit.high;let failed=0;
    for(const sub of rows_().filter(r=>r.state==='사용중')){
      const fresh=open.filter(r=>r.f&&r.f>sub.last);if(!fresh.length)continue;
      const list=fresh.filter(r=>MoaMail.wants(r,sub,high)),last=fresh.reduce((m,r)=>r.f>m?r.f:m,sub.last);
      try{
        if(list.length){if(MailApp.getRemainingDailyQuota()<1)throw new Error('오늘 메일 한도 소진');send_(sub,list,false);}
        sheet_().getRange(sub.row,8).setValue(last);
      }catch(err){failed++;console.error(err);}   // 못 보낸 사람은 기준을 그대로 두어 다음 시간에 다시 보낸다
    }
    if(!failed)props.setProperty('DONE',meta.lastSuccess);
  });
}
