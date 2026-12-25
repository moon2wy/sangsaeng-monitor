// 배포용 파일 만들기: node tools/build.mjs
//  apps-script/Code.gs          메일 문구(docs/mail.js) + 발송 코드(main.gs). 구글 Apps Script에 붙여넣는 파일
//  dist/상생모아_심사용.html     설치 없이 여는 심사용 한 파일 (docs/data의 실제 공고를 담음)
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=join(dirname(fileURLToPath(import.meta.url)),'..'),read=p=>readFileSync(join(root,p),'utf8').replace(/\r\n/g,'\n');
export function buildGs(){return `// 자동으로 만든 파일입니다. 고칠 때는 apps-script/main.gs와 docs/mail.js를 고친 뒤 node tools/build.mjs를 실행하세요.\n${read('docs/mail.js')}\n${read('apps-script/main.gs')}`;}
function embed(d){return `window.MOA_REAL=${JSON.stringify(d).replace(/</g,'\\u003c')};`;}
function realData(){
  const meta=JSON.parse(read('docs/data/meta.json')),j=n=>JSON.parse(read('docs/data/'+n+'.json'));
  const d={meta,open:j('open'),archive:Object.fromEntries(Object.keys(meta.archive).map(y=>[y,j('archive-'+y)]))};
  return d;
}
// data: 담을 공고. 심사용 수집기는 그 PC에서 수집한 결과를 넘긴다.
export function buildDemo(data=realData()){
  const safe=s=>s.replace(/<\/script/gi,'<\\/script'),tag=s=>`<script>\n${safe(s)}\n</script>`;
  const must=(s,a,b)=>{if(!(a instanceof RegExp?a.test(s):s.includes(a)))throw Error('심사용 변환 실패: '+a);return s.replace(a,()=>b);};
  let h=read('docs/index.html');
  h=must(h,/<meta http-equiv="Content-Security-Policy"[^>]*>/,`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src https://script.google.com https://script.googleusercontent.com; base-uri 'none'; form-action 'none'">`);
  h=h.replace(/<link rel="(?:preconnect|stylesheet)"[^>]*>\n/g,'').replace(/<script src="[^"]*" defer><\/script>\n/g,'');
  h=must(h,'</head>',`<style>\n${read('docs/style.css')}\n${read('demo/demo.css')}</style>\n</head>`);
  h=must(h,'<title>상생 모아</title>','<title>상생 모아 (심사용)</title>');
  h=must(h,'<body>',`<body>\n<div class="demo-bar"><p><b>심사용 버전</b> <span id="demoInfo"></span></p></div>`);
  const js=must(read('docs/app.js'),"const KEY='sangsaeng-moa:v1'","const KEY='sangsaeng-moa:demo'");
  h=must(h,'</body>',`<dialog id="demoMail" aria-labelledby="demoSubject"><p class="demo-note">메일 미리보기 (실제로 보내지 않습니다)</p><h2 id="demoSubject"></h2><p id="demoTo"></p><div id="demoBody"></div><button id="demoClose" class="primary">닫기</button></dialog>\n${tag(embed(data))}\n${tag(`window.MOA_CONFIG=${read('docs/config.json')};`)}\n${tag(read('docs/fit.js'))}\n${tag(read('docs/mail.js'))}\n${tag(read('demo/demo.js'))}\n${tag(js)}\n</body>`);
  return h;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
  writeFileSync(join(root,'apps-script/Code.gs'),buildGs());
  mkdirSync(join(root,'dist'),{recursive:true});writeFileSync(join(root,'dist','상생모아_심사용.html'),buildDemo());
  console.log('apps-script/Code.gs, dist/상생모아_심사용.html 생성');
}
