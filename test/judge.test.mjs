import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {faults,seed,quick,limited,writeResult} from '../collector/judge.mjs';
test('심사용 안정성 시험 8가지가 모두 통과한다',async()=>{const r=await faults();assert.equal(r.length,8);assert.deepEqual(r.filter(x=>!x.ok),[]);});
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
