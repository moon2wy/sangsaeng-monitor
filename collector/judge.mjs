// 심사용 수집기: 심사위원이 자기 노트북에서 수집을 직접 시험한다.
// 운영용(run.mjs)과 같은 수집 코드를 쓰되, GitHub 업로드와 메일 발송은 하지 않는다. 수집하면 '1_상생모아_화면보기.html'을 새 자료로 갱신한다.
import {readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {openDB,meta,setMeta,ORIGIN,CATEGORIES} from './lib.mjs';
import {collect,request} from './collector.mjs';
import {buildSite} from './export.mjs';
import {buildDemo} from '../tools/build.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const home=resolve(process.env.JUDGE_HOME||join(root,'..')),outDir=join(home,'수집기록'),VIEW='1_상생모아_화면보기.html';
const QUICK=300;
const read=p=>JSON.parse(readFileSync(join(root,'docs',p),'utf8'));
const time=()=>new Date().toLocaleString('sv-SE',{timeZone:'Asia/Seoul'});

// 함께 넣은 수집 자료로 시작 DB를 만든다. 그래서 첫 시험부터 '제출 이후 새로 올라온 공고'를 찾아낸다.
export function seed(path){
  const db=openDB(path);if(meta(db,'baselineAt'))return db;
  const m=read('data/meta.json'),rows=[...read('data/open.json'),...Object.keys(m.archive).flatMap(y=>read(`data/archive-${y}.json`))];
  const put=db.prepare('INSERT INTO notices(id,data,first_seen,last_seen,baseline) VALUES(?,?,?,?,?)');
  db.exec('BEGIN');
  for(const r of rows){
    const [prgId,bizId]=r.i.split(':');
    put.run(r.i,JSON.stringify({id:r.i,prgId,bizId,title:r.t,category:CATEGORIES[r.c],categoryCode:r.c,organization:r.o,region:r.r,target:r.g,applyStart:r.as,applyEnd:r.ae,supportStart:r.ss,supportEnd:r.se,applyStatus:r.s,progress:r.p,registered:r.d,url:`${ORIGIN}/pg/businessView.do?pageNumber=1&prgIdH=${prgId}&bizIdH=${bizId}`}),r.f||m.baselineAt,m.lastSuccess,r.f?0:1);
  }
  for(const k of ['baselineAt','lastSuccess','lastAdded','sourceTotal'])setMeta(db,k,m[k]);
  const run=db.prepare('INSERT INTO runs(started,finished,status,message,count) VALUES(?,?,?,?,?)');
  for(const r of [...m.runs].reverse())run.run(r.started,r.finished,r.status,r.message,r.count);
  db.exec('COMMIT');return db;
}

// 앞쪽 일부만 받는 시험: 원본 건수가 도중에 바뀌면 전체 수집과 똑같이 멈추도록 확인한 뒤 건수만 줄여 넘긴다.
export function limited(fetchText,limit){
  let total=null;
  return async path=>{
    const body=await fetchText(path);if(path==='/robots.txt')return body;
    let d;try{d=JSON.parse(body);}catch{return body;}
    if(!Number.isSafeInteger(d.total))return body;
    total??=d.total;
    return JSON.stringify({...d,total:Math.min(limit,d.total)+(d.total-total)});
  };
}
export async function quick(db,opt={}){
  const tmp=openDB(':memory:'),now=new Date().toISOString();
  const r=await collect(tmp,{...opt,force:true,fetchText:limited(opt.fetchText||request,opt.limit||QUICK)});
  const has=db.prepare('SELECT 1 FROM notices WHERE id=?');let added=0;
  const up=db.prepare('INSERT INTO notices(id,data,first_seen,last_seen,baseline) VALUES(?,?,?,?,0) ON CONFLICT(id) DO UPDATE SET data=excluded.data,last_seen=excluded.last_seen,active=1');
  db.exec('BEGIN');
  for(const x of tmp.prepare('SELECT id,data FROM notices').all()){if(!has.get(x.id))added++;up.run(x.id,x.data,now,now);}
  setMeta(db,'lastSuccess',now);setMeta(db,'lastAdded',added);
  db.prepare('INSERT INTO runs(started,finished,status,message,count) VALUES(?,?,?,?,?)').run(now,new Date().toISOString(),'success',`빠른 시험 · 신규 ${added}건`,r.count);
  db.exec('COMMIT');tmp.close();
  return {added,count:r.count};
}

export function writeResult(db,file){
  const f=buildSite(db,new Date(),read('config.json')),m=f['meta.json'];
  const data={meta:m,open:f['open.json'],archive:Object.fromEntries(Object.keys(m.archive).map(y=>[y,f[`archive-${y}.json`]])),live:true};
  mkdirSync(dirname(file),{recursive:true});writeFileSync(file,buildDemo(data));
}

function openFile(p){if(process.platform==='win32')spawn('cmd',['/c','start','',p],{detached:true,stdio:'ignore',windowsHide:true}).unref();}
async function main(){
  mkdirSync(outDir,{recursive:true});
  const dbFile=join(outDir,'시험자료.sqlite'),html=join(home,VIEW),logFile=join(outDir,'시험기록.txt');
  const log=s=>{console.log(s);try{writeFileSync(logFile,`[${time()}] ${s.trim()}\n`,{flag:'a'});}catch{}};
  const rl=createInterface({input:process.stdin,terminal:false}),lines=rl[Symbol.asyncIterator]();
  console.log('\n=====================================================\n 상생 모아 수집기 (심사용)\n=====================================================');
  console.log(` 수집하면 "${VIEW}"이 새 공고로 갱신됩니다.\n 외부 업로드와 메일 발송은 하지 않습니다.`);
  for(;;){
    console.log(`\n 1. 빠른 수집 시험   상생누리에 접속해 공고 ${QUICK}건을 받습니다 (약 15초, 인터넷 필요)\n 2. 전체 수집 시험   운영할 때와 똑같이 약 2만 6천 건을 받습니다 (약 12분, 인터넷 필요)\n 3. 처음 상태로 되돌리기\n 0. 끝내기\n`);
    process.stdout.write(' 번호를 입력하고 Enter: ');
    const {value,done}=await lines.next();if(done)break;const c=value.trim();
    if(c==='0')break;
    if(c==='1'||c==='2'){
      let db;
      try{
        log(`\n[${c==='1'?'빠른':'전체'} 수집 시험] 준비 중입니다...`);db=seed(dbFile);
        const opt={onProgress:p=>console.log('  받는 중',p)};
        const r=c==='1'?await quick(db,opt):await collect(db,{...opt,force:true});
        log(`\n 수집 성공: ${r.count.toLocaleString()}건 확인, 제출 자료에 없던 새 공고 ${r.added.toLocaleString()}건`);
        writeResult(db,html);log(` "${VIEW}"을 갱신했습니다. 화면을 엽니다.`);openFile(html);
      }catch(e){log(`\n 수집하지 못했습니다: ${e.message.replace(/ · 10분 뒤.*/,'')}`);if(db)setMeta(db,'retryAt','');console.log(' 기존 자료는 그대로입니다. 인터넷 연결을 확인하고 다시 해 보세요. 회사 보안 설정이 접속을 막을 수도 있습니다.');}
      finally{try{db?.close();}catch{}}
    }else if(c==='3'){for(const s of ['','-wal','-shm'])rmSync(dbFile+s,{force:true});writeFileSync(html,buildDemo(true));console.log(' 수집한 자료를 지우고 화면을 제출할 때 상태로 되돌렸습니다.');}
    else console.log(' 0에서 3 사이의 번호를 입력해 주세요.');
  }
  rl.close();
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1]))main().catch(e=>{console.error('오류:',e.message);process.exitCode=1;});
