// PC 수집기: 12시간마다 상생누리 공개 목록을 수집 → docs/data 갱신 → GitHub에 업로드.
// 사용: node collector/run.mjs           (계속 실행)
//       node collector/run.mjs --once    (지금 수집할 차례면 1회 수집·업로드 후 종료)
import net from 'node:net';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {openDB,meta,setMeta} from './lib.mjs';
import {collect,INTERVAL,retryAt,retryDue} from './collector.mjs';
import {readConfig,judgeNew} from './ai.mjs';
import {buildSite,writeSite} from './export.mjs';
import {git,pull,publish} from './publish.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const dataDir=resolve(root,'docs','data');
const dbPath=resolve(process.env.DATA_DIR||resolve(root,'local-data'),'monitor.sqlite');
const once=process.argv.includes('--once');
const RETRY=10*60*1000;

const stamp=()=>new Date().toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false});
const log=(...a)=>console.log(`[${stamp()}]`,...a);
const short=e=>String(e?.stderr||e?.message||e).trim().split('\n').slice(-3).join(' / ').slice(0,300);

// 같은 PC에서 수집기를 두 번 켜지 않도록 로컬 포트로 단일 실행을 보장한다.
async function singleInstance(){
  const port=Number(process.env.LOCK_PORT||4317);
  return new Promise((ok,fail)=>{
    const s=net.createServer();
    s.once('error',e=>fail(e.code==='EADDRINUSE'?Error('수집기가 이미 실행 중입니다. 이 창은 닫아도 됩니다.'):e));
    s.listen(port,'127.0.0.1',()=>ok(s));
  });
}

let db,busy=false,pending=false;

// 업로드는 수집 PC(Windows)에서만 한다. 다른 곳에서 시험 삼아 실행해도 GitHub 데이터를 덮어쓰지 않게.
const canPublish=process.platform==='win32'||process.env.SANGSAENG_PUBLISH==='1';

async function upload(message){
  const config=readConfig(root);
  // AI 판정은 있으면 좋은 것. 키가 없거나 실패해도 기준표 점수로 계속한다.
  try{const n=await judgeNew(db,config,{dataDir:dirname(dbPath),log});if(n)log(`AI 적합도 판정 ${n}건`);}
  catch(e){log('AI 판정 건너뜀 (기준표 점수 사용):',short(e));}
  writeSite(dataDir,buildSite(db,new Date(),config));
  if(!canPublish){log('업로드 생략 (수집 PC가 아님)');return;}
  try{
    if(await publish(root,'docs/data',message))log('GitHub 업로드 완료');
    pending=false;
  }catch(e){pending=true;log('GitHub 업로드 실패 (10분 뒤 다시 시도):',short(e));}
}

async function cycle(){
  if(busy)return;busy=true;
  try{
    try{await pull(root);}catch(e){log('GitHub에서 최신 코드 받기 실패 (수집은 계속):',short(e));}
    let message;
    try{
      const r=await collect(db,{onProgress:p=>log('수집 중',p)});
      message=r.baseline?'data: 첫 기준 수집':`data: 수집 성공 · 신규 ${r.added}건`;
      log('수집 성공',r.baseline?'(기준 데이터)':`신규 ${r.added}건`,`· 총 ${r.count.toLocaleString()}건`);
    }catch(e){
      log('수집 실패:',e.message);
      if(/이미 수집 중|간격/.test(e.message))return;
      message='data: 수집 실패 기록';
    }
    await upload(message);
  }finally{busy=false;}
}

// push --dry-run은 로그인을 확인하지만, 원격에 새 커밋이 있으면 '거부'로 끝난다. 그 경우는 로그인 문제가 아니다.
async function checkLogin(){
  try{await git(root,['push','--dry-run','--quiet','origin','HEAD'],{timeout:300000});log('GitHub 연결 확인됨');}
  catch(e){
    const msg=String(e?.stderr||e?.message||e);
    if(/rejected|non-fast-forward|fetch first|the same ref/i.test(msg))log('GitHub 연결 확인됨 (원격에 새 변경이 있어 업로드할 때 합칩니다)');
    else log('GitHub 연결 확인 실패:',short(e),'→ README의 PC 설정 4단계(GitHub 로그인)를 확인하세요.');
  }
}

function due(){if(retryDue(db))return true;if(retryAt(db))return false;const last=meta(db,'lastAttempt');return !last||Date.now()-new Date(last).getTime()>=INTERVAL;}
function nextText(){if(retryAt(db))return new Date(retryAt(db)).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false})+' (재시도)';const last=meta(db,'lastAttempt');return last?new Date(new Date(last).getTime()+INTERVAL).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}):'지금';}

// 지난번 수집이 끝나지 않은 채 남아 있으면(수집 중에 창을 닫는 등) 정리하고 바로 다시 수집하게 한다.
// 단일 실행 잠금을 잡은 뒤에만 부르므로, 이때 '진행 중'인 기록은 모두 멈춘 것이다.
function recoverInterrupted(){
  const stale=db.prepare("SELECT id,started,message FROM runs WHERE status='running'").all();
  if(!stale.length&&!meta(db,'collectLock'))return;
  const now=new Date().toISOString();
  db.prepare("UPDATE runs SET status='error',finished=?,message='중간에 멈춤 ('||message||')' WHERE status='running'").run(now);
  setMeta(db,'collectLock','');
  const prev=db.prepare("SELECT started FROM runs WHERE message NOT LIKE '중간에 멈춤%' ORDER BY id DESC LIMIT 1").get();
  setMeta(db,'lastAttempt',prev?.started||'');
  if(stale.length)log('지난번 수집이 중간에 멈춰 있었습니다. 기록을 정리하고 바로 다시 수집합니다.');
}

// GitHub에서 받은 코드에 수집기 변경이 있으면, 새 코드로 다시 시작한다(창은 그대로).
async function restartIfUpdated(lock){
  const tree=()=>git(root,['rev-parse','HEAD:collector']).catch(()=>'');
  const before=await tree();
  try{await pull(root);}catch(e){log('GitHub에서 최신 코드 받기 실패 (수집은 계속):',short(e));return false;}
  const after=await tree();
  if(!before||before===after||process.env.SANGSAENG_RESTARTED)return false;
  log('수집기 코드가 업데이트되어 새 버전으로 다시 시작합니다.');
  await new Promise(r=>lock.close(r));
  const child=spawn(process.execPath,[...process.execArgv,...process.argv.slice(1)],{stdio:'inherit',env:{...process.env,SANGSAENG_RESTARTED:'1'}});
  child.on('exit',code=>process.exit(code??0));
  return true;
}

async function main(){
  const lock=await singleInstance();
  log('상생 모아 수집기 시작 · DB',dbPath);
  // 먼저 GitHub의 최신 코드를 받는다. 수집기 코드가 바뀌었으면 새 코드로 다시 시작.
  if(await restartIfUpdated(lock))return;
  db=openDB(dbPath);
  const shutdown=()=>{log('수집기를 종료합니다.');try{db.close();}catch{}lock.close();process.exit(0);};
  process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
  recoverInterrupted();
  await checkLogin();

  // 시작할 때 PC의 DB와 웹 데이터를 맞춘다(바뀐 게 없으면 업로드하지 않음).
  if(!once)await upload('data: 수집기 시작 시 동기화');

  if(once){
    if(due())await cycle();else log('아직 수집 차례가 아닙니다. 다음 수집:',nextText());
    db.close();lock.close();return;
  }
  if(due())await cycle();else log('다음 수집 예정:',nextText(),'(이 창을 열어 두세요)');
  let lastRetry=Date.now();
  setInterval(async()=>{
    if(due())return cycle();
    if(pending&&!busy&&Date.now()-lastRetry>=RETRY){lastRetry=Date.now();busy=true;try{await upload('data: 업로드 재시도');}finally{busy=false;}}
  },60000);
}

main().catch(e=>{console.error(e.message);process.exitCode=1;});
