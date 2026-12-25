'use strict';
// 심사용 버전: 한 파일로 여는 화면. 담긴 공고는 docs/data의 수집 결과이고, 수집기(judge.mjs)를 돌리면 이 PC에서 수집한 결과로 바뀐다.
// 화면 날짜를 수집한 날로 고정해, 나중에 열어도 마감일이 어긋나지 않는다. 메일 알림 신청만 실제 서버(구글 Apps Script)로 보낸다.
const REAL=window.MOA_REAL;
{const Real=Date,fixed=Real.parse(REAL.meta.lastSuccess)+3600000;window.Date=class extends Real{constructor(...a){if(a.length)super(...a);else super(fixed);}static now(){return fixed;}};}
(()=>{
  const cfg=JSON.parse(JSON.stringify(window.MOA_CONFIG)),endpoint=cfg.notify.endpoint,$=s=>document.querySelector(s);
  // 메일 서버에 연결하지 못했을 때만 받게 될 메일을 미리 보여준다.
  function preview(sub){
    const rows=REAL.open.map(r=>{const f=KessFit.score(r,cfg.fit);return {...r,q:f.score,y:f.reasons};}).filter(r=>MoaMail.wants(r,sub,cfg.fit.high));
    const m=MoaMail.build(rows,sub,{siteUrl:'#',stopUrl:'#',today:kstDateOf(new Date()),first:true});
    $('#demoTo').textContent=`받는 사람 ${sub.email}`;$('#demoSubject').textContent=m.subject;$('#demoBody').innerHTML=m.html;$('#demoMail').showModal();
  }
  window.MOA_DEMO={
    async getJSON(path){
      if(path==='config.json')return cfg;
      if(path==='data/open.json')return REAL.open;
      if(path==='data/meta.json')return REAL.meta;
      const y=path.match(/archive-(\w+)/);return y?REAL.archive[y[1]]||[]:Promise.reject(Error(path));
    },
    async subscribe(b){
      try{return await (await fetch(endpoint,{method:'POST',body:JSON.stringify(b)})).json();}
      catch{preview(b);return {ok:false,message:'메일 서버에 연결하지 못해 미리보기만 보여드렸습니다. 인터넷 연결이나 회사 보안 설정을 확인해 주세요.'};}
    }
  };
  addEventListener('DOMContentLoaded',()=>{
    $('#demoClose').onclick=()=>$('#demoMail').close();
    const [,m,d]=kstDateOf(REAL.meta.lastSuccess).split('-');
    $('#demoInfo').textContent=REAL.live
      ?`이 PC에서 ${+m}월 ${+d}일에 직접 수집한 공고입니다. 이번에 찾은 새 공고 ${REAL.meta.lastAdded}건은 [새로 발견] 탭에서 볼 수 있습니다.`
      :`${+m}월 ${+d}일에 수집한 실제 공고입니다. 새 공고는 "2_수집기_시험.cmd"를 실행하면 받아옵니다.`;
    document.addEventListener('click',e=>{if(e.target.closest('a[href="#"]'))e.preventDefault();});
  });
})();
