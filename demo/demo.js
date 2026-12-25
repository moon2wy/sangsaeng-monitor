'use strict';
// 심사용 버전: 한 파일로 여는 화면. 실제 공고 버전은 메일 알림 신청만 실제 서버(구글 Apps Script)로 보낸다. 두 가지로 만든다(tools/build.mjs).
//  실제 공고: 만든 시점의 수집 데이터를 담고, 화면 날짜도 그 수집일로 고정한다. 나중에 열어도 마감일이 어긋나지 않는다.
//  가상 공고: 여는 날을 기준으로 날짜를 만든다.
const REAL=window.MOA_REAL||null;
// 재현할 수집: 새 공고가 있었던 가장 최근 수집. 화면 날짜도 그 수집일로 맞춘다. (수집기로 갱신한 결과는 마지막 수집)
const ok=REAL?REAL.meta.runs.filter(r=>r.status==='success'):[];
const at=REAL&&!REAL.live?Math.max(0,ok.findIndex((x,i)=>ok[i+1]&&REAL.open.some(r=>r.f&&r.f>=x.started))):0;
const shownAt=REAL?(REAL.live?REAL.meta.lastSuccess:ok[at].finished):'';
if(REAL){const Real=Date,fixed=Real.parse(shownAt)+3600000;window.Date=class extends Real{constructor(...a){if(a.length)super(...a);else super(fixed);}static now(){return fixed;}};}
(()=>{
  const D=86400000,now=Date.now();
  const day=n=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now+n*D));
  // [공고명, 분야, 기관, 지역, 대상, 등록일(전), 마감일(후), 발견(일 전, 없으면 기준 수집)]
  const OPEN=[
    ['중소기업 전기설비 정밀진단 기술개발 과제 공모','8','가상전력공사','전국','전체 오픈',9,12,3],
    ['변압기 열화상 진단기술 실증 참여기업 모집','8','가상발전','전국','전체 오픈',20,6],
    ['태양광 설비 안전관리 우수기업 인증 지원','9','가상에너지공단','전국','전체 오픈',15,25,6],
    ['중소기업 ESG 경영 진단 컨설팅','9','가상에너지공단','전국','전체 오픈',30,18],
    ['온실가스 배출량 산정 실무 교육','3','가상환경재단','서울','전체 오픈',12,3,5],
    ['산업안전보건 관리감독자 역량 향상 교육','3','가상안전원','전국','전체 오픈',8,9,2],
    ['중대재해 예방 컨설팅 지원사업','9','가상안전원','서울,경기,인천','전체 오픈',40,15],
    ['중소기업 기술임치 수수료 지원','5','가상전력공사','전국','전체 오픈',25,30],
    ['에너지 효율 개선 설비 보증 지원','1','가상에너지공단','전국','전체 오픈',18,45],
    ['전력 데이터 활용 아이디어 공모','8','가상전력공사','전국','전체 오픈',6,20,1],
    ['ISO 경영시스템 인증 취득비 지원','9','가상상사','전국','전체 오픈',14,14,4],
    ['협력사 ESG 평가 대응 지원','9','가상자동차','전국','협력사 지원',22,10],
    ['협력업체 안전보건 물품 지원','7','가상중공업','경남,부산','협력사 지원',33,28],
    ['호남권 전기안전 기술교류회 참가 모집','10','가상발전','광주,전남,전북','전체 오픈',5,8,2],
    ['중소기업 특허 무료 나눔','5','가상통신','전국','전체 오픈',50,60],
    ['신기술 공동 연구개발 파트너 모집','8','가상전자','전국','전체 오픈',28,33],
    ['청년 채용 연계 지원 프로그램','2','가상은행','전국','전체 오픈',11,17],
    ['중소기업 동반성장 대출 이자 지원','1','가상은행','전국','전체 오픈',70,90],
    ['임직원 온라인 직무훈련 과정 개방','3','가상통신','전국','전체 오픈',35,40],
    ['식품안전 품질개선 컨설팅 (1호점)','9','가상백화점','서울','전체 오픈',16,22],
    ['식품안전 품질개선 컨설팅 (2호점)','9','가상백화점','부산','전체 오픈',16,22],
    ['식품안전 품질개선 컨설팅 (3호점)','9','가상백화점','대구','전체 오픈',16,22],
    ['HACCP 위생안전 시설 개선 자금 지원','1','가상식품인증원','전국','전체 오픈',21,11],
    ['해상 교통안전 사전 컨설팅','9','가상해양공단','전국','전체 오픈',60,120],
    ['라이브커머스 입점 지원','6','가상홈쇼핑','전국','전체 오픈',13,7],
    ['온라인 쇼핑몰 입점 상담회','6','가상마켓','서울','전체 오픈',4,2,4],
    ['농어촌 마을 하수도 현장 안전 교육','3','가상환경재단','충남','전체 오픈',10,1,5],
    ['강원 지역 에너지 자립마을 참여기업 모집','7','가상에너지공단','강원','전체 오픈',19,13],
    ['해외 전시회 공동관 참가기업 모집','6','가상무역진흥원','전국','전체 오픈',17,5],
    ['창업기업 사무공간 지원','4','가상창업원','대전','전체 오픈',26,16],
    ['제조혁신 스마트공장 구축 지원','8','가상전자','전국','부분 오픈',38,24],
    ['대리점 홍보활동 지원','7','가상건자재','전국','부분 오픈',44,50],
    ['중소기업 구매상담회','6','가상전력공사','전국','전체 오픈',7,4,3],
    ['기술보호 상담 지원','5','가상중공업','전국','전체 오픈',29,35],
    ['계열사 임직원 복지몰 공동 이용','7','가상상사','전국','계열사 오픈',90,100]
  ];
  const LATER=[
    ['수배전반 부분방전 진단장비 실증 지원','8','가상전력공사','전국','전체 오픈',0,21],
    ['전기화재 예방 안전점검 기술 공모','8','가상안전원','전국','전체 오픈',0,14],
    ['식품안전 품질개선 컨설팅 (4호점)','9','가상백화점','대전','전체 오픈',0,22]
  ];
  let id=0,step=0;
  const make=([t,c,o,r,g,reg,due,found],s='신청중')=>{const x={i:`9000:${++id}`,t:'(가상) '+t,c,o,r,g,as:day(-reg),ae:day(due),ss:day(due+7),se:day(due+187),s,p:s==='신청중'?'모집중':'종료',d:day(-reg)};if(found!==undefined)x.f=new Date(now-found*D).toISOString();return x;};
  const cfg=JSON.parse(JSON.stringify(window.MOA_CONFIG));
  if(!REAL)cfg.interest.orgs=['가상전력공사','가상발전','가상에너지공단'];if(!REAL)cfg.fit.orgs.words=['가상전력공사','가상발전','가상에너지공단'];const endpoint=REAL?cfg.notify.endpoint:'';cfg.notify.endpoint='demo';
  // 실제 공고 버전은 마지막 수집에서 새로 발견한 공고를 빼 두었다가 [새 공고 수집해 보기]를 누르면 보여준다.
    const cut=REAL&&!REAL.live?ok[at].started:'9999';
  const held=REAL?REAL.open.filter(r=>r.f&&r.f>=cut):[];
  const open=REAL?REAL.open.filter(r=>!(r.f&&r.f>=cut)):OPEN.map(x=>make(x));
  // 지난 공고: 같은 제목을 과거 날짜로 돌려 검색을 시험할 수 있게 한다.
  const archive=REAL?REAL.archive:{};
  if(!REAL)  for(let y=1;y<=4;y++)for(const x of OPEN){const r=make([x[0],x[1],x[2],x[3],x[4],y*365+x[5],x[6]-y*365],'신청완료');(archive[r.d.slice(0,4)]||=[]).push(r);}
  const runs=REAL?REAL.meta.runs.slice(REAL.live?0:REAL.meta.runs.indexOf(ok[at])+1):[{started:new Date(now-5*3600000).toISOString(),status:'success',message:'신규 2건 (가상 기록)',count:0},{started:new Date(now-17*3600000).toISOString(),status:'success',message:'신규 1건 (가상 기록)',count:0}];
  let last=REAL?(REAL.live?REAL.meta.lastSuccess:(ok[at+1]||ok[at]).finished):new Date(now-5*3600000).toISOString(),sub=null;
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  function showMail(rows,first){
    const m=MoaMail.build(rows,sub,{siteUrl:'#',stopUrl:'#',today:day(0),first});
    document.querySelector('#demoTo').textContent=`받는 사람 ${sub.email}`;document.querySelector('#demoSubject').textContent=m.subject;
    document.querySelector('#demoBody').innerHTML=m.html;document.querySelector('#demoMail').showModal();
  }
  const wants=r=>MoaMail.wants({...r,q:KessFit.score(r,cfg.fit).score,y:KessFit.score(r,cfg.fit).reasons},sub,cfg.fit.high);
  const scored=r=>{const f=KessFit.score(r,cfg.fit);return {...r,q:f.score,y:f.reasons};};
  window.MOA_DEMO={
    async getJSON(path){
      if(path==='config.json')return cfg;
      if(path==='data/open.json')return [...open];
      if(path==='data/meta.json'){const a=Object.fromEntries(Object.entries(archive).map(([y,v])=>[y,v.length]));
        return {baselineAt:REAL?REAL.meta.baselineAt:new Date(now-30*D).toISOString(),lastAttempt:last,lastSuccess:last,lastAdded:0,newDays:14,open:open.length,archive:a,sourceTotal:open.length+Object.values(a).reduce((p,q)=>p+q,0),runs:[...runs]};}
      const y=path.match(/archive-(\d{4})/);return y?archive[y[1]]||[]:Promise.reject(Error(path));
    },
    async subscribe(b){
      if(!b.keywords.length&&!b.orgs.length&&!b.fit)return {ok:false,message:'키워드나 기관을 하나 이상 넣어 주세요.'};
      const preview=()=>{sub=b;showMail(open.filter(wants).map(scored),true);};
      if(endpoint){
        let r;
        try{r=await (await fetch(endpoint,{method:'POST',body:JSON.stringify(b)})).json();}
        catch{preview();return {ok:false,message:'메일 서버에 연결하지 못해 미리보기만 보여드렸습니다. 인터넷 연결이나 회사 보안 설정을 확인해 주세요.'};}
        if(r.ok)sub=b;
        return r;
      }
      await wait(300);preview();
      return {ok:true,message:'등록했습니다. 위의 [새 공고 수집해 보기]를 누르면 새 공고 메일을 볼 수 있습니다.'};
    }
  };
  addEventListener('DOMContentLoaded',()=>{
    document.querySelector('#demoRun').onclick=async e=>{
      const b=e.target,say=t=>{document.querySelector('#demoMsg').textContent=t;};b.disabled=true;
      if(!step){say('(재현) 수집 중에 목록이 바뀌어 중단했습니다. 부분 결과는 저장하지 않고 자동으로 다시 시도합니다. (실제는 10분 뒤)');await wait(2600);}
      const add=step?[]:REAL?held:LATER.map(x=>make([...x,0]));step++;
      if(!REAL)for(const r of add)r.f=new Date().toISOString();
      open.push(...add);last=REAL?shownAt:new Date().toISOString();runs.unshift({started:last,status:'success',message:`신규 ${add.length}건${REAL?'':' (가상 기록)'}`,count:0});
      await load();
      const hit=sub?add.filter(wants):[];
      say(add.length?`재시도 성공. 새 공고 ${add.length}건을 찾았습니다.${sub?` 이 중 조건에 맞는 ${hit.length}건만 메일로 보냅니다.`:' 관심 탭에서 메일 알림을 신청하면 알림 메일도 볼 수 있습니다.'}`:'새 공고가 없어 메일을 보내지 않습니다. 처음부터 다시 보려면 새로고침하세요.');
      if(add.length)selectView('new');
      if(hit.length)showMail(hit.map(scored),false);
      b.disabled=false;
    };
    document.querySelector('#demoClose').onclick=()=>document.querySelector('#demoMail').close();
    if(REAL){
      const [,m,d]=kstDateOf(shownAt).split('-');
      document.querySelector('#demoInfo').textContent=`${+m}월 ${+d}일에 수집한 실제 공고를 그날 기준으로 보여줍니다. 메일 알림을 신청하면 실제로 메일이 갑니다.`;
      if(REAL.live){document.querySelector('#demoInfo').textContent=`이 PC에서 ${+m}월 ${+d}일에 직접 수집한 공고입니다. 이번에 찾은 새 공고 ${REAL.meta.lastAdded}건은 [새로 발견] 탭에서 볼 수 있습니다.`;document.querySelector('#demoRun').hidden=true;}
      document.addEventListener('click',e=>{if(e.target.closest('a[href="#"]'))e.preventDefault();});
      return;
    }
    // 가상 공고라 원문이 없다. 메일 미리보기 속 링크도 마찬가지.
    document.addEventListener('click',e=>{const a=e.target.closest('a[href]');if(a&&!a.download){e.preventDefault();toast('심사용 버전의 가상 공고라 원문이 없습니다. 실제 버전에서는 상생누리 원문이 열립니다.');}},true);
  });
})();
