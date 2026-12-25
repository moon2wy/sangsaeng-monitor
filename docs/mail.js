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
