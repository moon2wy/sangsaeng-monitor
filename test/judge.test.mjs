import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {seed,quick,limited,writeResult} from '../collector/judge.mjs';
import {openDB,meta,setMeta,commitSnapshot,normalize} from '../collector/lib.mjs';
import {collect,RETRY_MAX,retryAt} from '../collector/collector.mjs';
// 안정성 시험: 상생누리에 접속하지 않고, 가짜 응답으로 실제 수집 코드를 돌린다.
const raw=i=>({prgId:'1',bizId:String(i),bizNm:`(시험) 지원사업 공고 ${i}`,bizAreaSecd:'8',membrCorpNm:'시험기관',bizArea:'전국',supoTrgtSecdNm:'전체 오픈',notiStYmd:'2026-01-01',notiEdYmd:'2027-12-31',applyStepNm:'신청중',progStepCodNm:'모집중',fstRegDt:'2026-01-01'});
const ROBOTS='User-agent: *\nAllow: /';
function source(n,change){
  const rows=Array.from({length:n},(_,i)=>raw(i+1));let call=0;
  return async path=>{
    if(path==='/robots.txt')return change?.robots??ROBOTS;
    const page=Number(new URLSearchParams(path.split('?')[1]).get('pageNumber'));call++;
    const special=change?.at?.(page,call,rows);if(special!==undefined)return special;
    return JSON.stringify({total:n,rows:rows.slice((page-1)*100,page*100)});
  };
}
async function faults(say=()=>{}){
  const wait=async()=>{},db=openDB(':memory:');
  commitSnapshot(db,Array.from({length:250},(_,i)=>normalize(raw(i+1))),250);
  const count=()=>db.prepare('SELECT count(*) n FROM notices WHERE active=1').get().n;
  const net=Object.assign(Error('인터넷 연결 문제 (시험)'),{retryable:true});
  const cases=[
    ['수집 도중 인터넷이 끊김',{at:p=>{if(p===2)throw net;}},true],
    ['수집 도중 목록 건수가 바뀜',{at:(p,c,r)=>p===2?JSON.stringify({total:253,rows:r.slice(100,200)}):undefined},true],
    ['같은 공고가 두 번 섞여 옴',{at:(p,c,r)=>p===2?JSON.stringify({total:252,rows:r.slice(0,100)}):undefined},true],
    ['공고 대신 오류 화면이 옴',{at:()=>'<html>점검 중</html>'},false],
    ['사이트가 접속을 거절함(HTTP 429)',{at:()=>{throw Error('HTTP 429: 자동 재시도 없이 중단');}},false],
    ['사이트 규칙(robots.txt)이 수집을 금지함',{robots:'User-agent: *\nDisallow: /pg/'},false]
  ];
  const results=[];
  const check=(name,ok,detail)=>{results.push({name,ok,detail});say(name,ok,detail);};
  for(const [name,change,retry] of cases){
    setMeta(db,'retryAt','');setMeta(db,'retryCount','0');
    let message='';try{await collect(db,{force:true,wait,fetchText:source(252,change)});}catch(e){message=e.message;}
    const kept=count()===250,scheduled=!!retryAt(db);
    check(name,!!message&&kept&&scheduled===retry,`${kept?'기존 공고 250건 그대로 유지':'기존 공고가 바뀜'}, ${scheduled?'10분 뒤 재시도 예약':'재시도하지 않고 중단'}`);
  }
  // 끊긴 뒤 재시도: 10분을 기다리지 않고 예약 시각만 앞당긴다.
  setMeta(db,'retryAt','');setMeta(db,'retryCount','0');
  try{await collect(db,{force:true,wait,fetchText:source(252,cases[0][1])});}catch{}
  setMeta(db,'retryAt',new Date(Date.now()-1000).toISOString());
  let r=null;try{r=await collect(db,{wait,fetchText:source(252)});}catch{}
  check('인터넷이 돌아온 뒤 재시도',r?.added===2&&count()===252&&!retryAt(db),`새 공고 ${r?.added??0}건 추가, 전체 ${count()}건`);
  // 계속 실패하면 정해진 횟수만 재시도한다.
  setMeta(db,'retryAt','');setMeta(db,'retryCount','0');let n=0;
  try{await collect(db,{force:true,wait,fetchText:source(252,cases[0][1])});}catch{}
  while(retryAt(db)&&n<10){n++;setMeta(db,'retryAt',new Date(Date.now()-1000).toISOString());try{await collect(db,{wait,fetchText:source(252,cases[0][1])});}catch{}}
  check('계속 실패할 때',n===RETRY_MAX&&count()===252,`${n}번만 재시도하고 멈춤, 기존 공고 252건 유지`);
  db.close();return results;
}


test('수집 안정성 시험 8가지가 모두 통과한다',async()=>{const r=await faults();assert.equal(r.length,8);assert.deepEqual(r.filter(x=>!x.ok),[]);});
test('일부만 받아도 원본 건수가 바뀌면 알아챈다',async()=>{
  let n=1000;const f=limited(async()=>JSON.stringify({total:n,rows:[]}),300);
  assert.equal(JSON.parse(await f('/pg/x')).total,300);n=1001;assert.notEqual(JSON.parse(await f('/pg/x')).total,300);
});
test('빠른 시험: 새 공고만 더하고 결과 화면을 만든다',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'judge-'));
  try{
    const db=seed(join(dir,'a.sqlite')),before=db.prepare('SELECT count(*) n FROM notices WHERE active=1').get().n;
    const old=JSON.parse(db.prepare('SELECT data FROM notices LIMIT 1').get().data);
    const row=(p,b,t)=>({prgId:p,bizId:b,bizNm:t,bizAreaSecd:'8',membrCorpNm:'한국전력공사',notiEdYmd:'2099-12-31',applyStepNm:'신청중'});
    const rows=[row(old.prgId,old.bizId,old.title),row('999999','1','새 전기안전 공고')];
    const r=await quick(db,{limit:2,wait:async()=>{},fetchText:async p=>p==='/robots.txt'?'User-agent: *\nAllow: /':JSON.stringify({total:2,rows})});
    assert.deepEqual(r,{added:1,count:2});assert.equal(db.prepare('SELECT count(*) n FROM notices WHERE active=1').get().n,before+1);
    const f=join(dir,'r.html');writeResult(db,f);assert.match(readFileSync(f,'utf8'),/새 전기안전 공고/);db.close();
  }finally{rmSync(dir,{recursive:true,force:true});}
});
