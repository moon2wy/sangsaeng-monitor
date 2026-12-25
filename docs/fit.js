'use strict';
// KESS 적합도: 공고명·기관·신청대상·지역만으로 0~100점과 이유를 계산한다.
// 웹페이지(<script>)와 수집기(import)가 같은 코드를 쓰도록 globalThis에 올린다. 기준은 config.json의 fit에서 바꾼다.
globalThis.KessFit=(()=>{
  const find=(text,words)=>(words||[]).find(w=>/^[A-Za-z]+$/.test(w)
    ?new RegExp(`(^|[^A-Za-z])${w}([^A-Za-z]|$)`,'i').test(text)   // ISO가 다른 영어 단어 안에서 잡히지 않게
    :text.toLowerCase().includes(w.toLowerCase()));
  function level(score,cfg){return score>=cfg.high?'high':score>=cfg.mid?'mid':'low';}
  function score(r,cfg){
    const norm=x=>(x||'').normalize('NFKC').replace(/\s+/g,'').replace(/&amp;/gi,'&'),title=norm(r.t),org=norm(r.o),plus=[],minus=[];let n=cfg.base||0;
    // 여러 분야에 걸치면 가장 큰 것은 전부, 나머지는 절반만 더한다.
    const hits=(cfg.groups||[]).map(g=>({...g,word:find(r.t||'',g.words)||find(title,g.words)})).filter(g=>g.word).sort((a,b)=>b.weight-a.weight);
    hits.forEach((g,i)=>{n+=i?g.weight/2:g.weight;plus.push(`${g.label}(${g.word})`);});
    const known=find(org,cfg.priorityOrgs?.words),partner=find(org,cfg.orgs?.words);
    if(known){n+=cfg.priorityOrgs.weight;plus.push('우선 검토 기관');}else if(partner){n+=cfg.orgs.weight;plus.push('전력·에너지 기관');}
    const tw=cfg.targets?.[r.g];const restricted=r.g==='협력사 지원'||r.g==='계열사 오픈'||find(title,cfg.partnerOnly?.words);
    if(tw && !(tw>0&&restricted))n+=tw;
    if(restricted)minus.push('지원 자격 확인 필요');
    if(tw>0&&!restricted)plus.push('신청대상 제한 없음');else if(tw<0)minus.push(`${r.g} 전용일 수 있음`);
    const only=find(title,cfg.partnerOnly?.words);if(only&&cfg.partnerOnly.weight){n+=cfg.partnerOnly.weight;minus.push(`제목에 '${only}' 문구`);}
    const parts=(r.r||'').split(',').map(x=>x.trim()).filter(Boolean),rg=cfg.regions;
    if(rg&&parts.length){
      if(parts.includes('전국')||parts.some(x=>rg.near.includes(x)))n+=rg.nearWeight;
      else if(parts.some(x=>rg.branch.includes(x))){n+=rg.branchWeight;plus.push('지사 지역');}
      else{n+=rg.farWeight;minus.push(`지역 제한(${parts.slice(0,3).join('·')})`);}
    }
    const bad=find(title+' '+org,cfg.avoid?.words);if(bad){n+=cfg.avoid.weight;minus.push(`다른 업종(${bad})`);}
    n=Math.max(0,Math.min(100,Math.round(n)));
    return {score:n,level:level(n,cfg),reasons:[...minus,...plus].slice(0,4)};
  }
  function of(r,cfg){
    return score(r,cfg);
  }
  return {score,of,level};
})();