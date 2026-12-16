/* 실습 문제 데이터와 도구 */
const b64d=s=>{try{return decodeURIComponent(escape(atob(s.trim())))}catch(e){return null}};
const R=s=>atob(s);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const b64Tool=`<label for="tb">Base64 디코더</label><textarea id="tb" placeholder="디코딩할 문자열"></textarea><div class="r"><button type="button" id="tbGo">디코딩</button><button type="button" id="tbAgain">결과를 다시 넣기</button></div><div class="out" id="tbOut"></div>`;
const b64Setup=r=>{const o=r.querySelector('#tbOut'),t=r.querySelector('#tb');r.querySelector('#tbGo').onclick=()=>{const v=b64d(t.value);o.textContent=v===null?'Base64 형식이 아니에요.':v};r.querySelector('#tbAgain').onclick=()=>{if(o.textContent&&!o.textContent.startsWith('Base64'))t.value=o.textContent}};
const hexdump=bytes=>{let s='';for(let i=0;i<bytes.length;i+=16){const row=bytes.slice(i,i+16);s+=i.toString(16).padStart(8,'0')+'  '+row.map(b=>b.toString(16).padStart(2,'0')).join(' ').padEnd(48)+'  |'+row.map(b=>b>31&&b<127?String.fromCharCode(b):'.').join('')+'|\n'}return s};
const LOGS=[['10:01:12','198.51.100.23','GET /',200],['10:01:40','198.51.100.23','GET /about',200],['10:02:03','203.0.113.77','POST /login',401],['10:02:04','203.0.113.77','POST /login',401],['10:02:05','192.0.2.10','GET /login',200],['10:02:05','203.0.113.77','POST /login',401],['10:02:06','203.0.113.77','POST /login',401],['10:02:07','203.0.113.77','POST /login',401],['10:02:09','192.0.2.10','POST /login',401],['10:02:31','192.0.2.10','POST /login',200],['10:02:32','192.0.2.10','GET /mypage',200],['10:03:12','203.0.113.77','POST /login',200],['10:03:13','203.0.113.77','GET /admin',200],['10:03:20','203.0.113.77','GET /admin/users/export',200],['10:04:00','198.51.100.23','GET /admin',403]];
const MORSE={A:'.-',B:'-...',C:'-.-.',D:'-..',E:'.',F:'..-.',G:'--.',H:'....',I:'..',J:'.---',K:'-.-',L:'.-..',M:'--',N:'-.',O:'---',P:'.--.',Q:'--.-',R:'.-.',S:'...',T:'-',U:'..-',V:'...-',W:'.--',X:'-..-',Y:'-.--',Z:'--..'};

const CH=[
{id:'w1',c:'web',l:1,n:'쿠키 한 조각',d:'쿠키 값만 바꾸면 관리자가 된다고?',
 h:'4d9325aa6d7dbbeb37e6f22fef79f67ce02efdd2ac9cf27136a68ab1ac0f3105',
 story:'이 사이트는 브라우저 쿠키의 role 값으로 관리자를 구분해요. 쿠키를 고쳐서 관리자 페이지에 들어가 보세요.',
 lab:`<label for="ck">practice.shieldlab.local/admin 의 쿠키</label><div class="r"><input id="ck" value="role=guest"><button type="button" id="ckGo">새로고침</button></div><div class="out" id="ckOut">페이지를 불러오려면 새로고침을 누르세요.</div>`,
 setup:r=>{const o=r.querySelector('#ckOut');r.querySelector('#ckGo').onclick=()=>{const m=r.querySelector('#ck').value.match(/role=([^;\s]*)/);const role=m?m[1]:'(없음)';if(role==='admin'){o.className='out good';o.textContent='200 OK\n관리자 페이지에 오신 걸 환영합니다.\n'+R('RkxBR3tuM3Zlcl90cnVzdF90aDNfYzAwa2llfQ==')}else{o.className='out bad';o.textContent='403 Forbidden\n현재 권한: '+role+' — 관리자만 들어올 수 있어요.'}}},
 hint:'role=guest 에서 guest를 관리자를 뜻하는 영어 단어로 바꿔 보세요.',
 lesson:'쿠키는 사용자가 마음대로 고칠 수 있어요. 권한은 서버의 세션이나 서명된 토큰으로 확인해야 해요.'},
{id:'w2',c:'web',l:1,n:'지우지 않은 주석',d:'배포 전에 지웠어야 할 개발 메모.',
 h:'3a8404c64fa31ec37a336f6c49d5e5b5a6616177d08734b3203b4afe3b93d7b5',
 story:'"준비 중" 페이지예요. 화면에는 아무것도 없지만, HTML 소스에는 개발자가 남긴 게 있을지도 몰라요.',
 lab:`<div class="out" id="pg"><b>공지</b> 이 페이지는 준비 중입니다.</div><div class="r"><button type="button" id="vs">페이지 소스 보기</button></div><pre id="vsOut" hidden></pre>`,
 setup:r=>{const pg=r.querySelector('#pg');pg.appendChild(document.createComment(' TODO 배포 전 삭제: 테스트 플래그 '+R('RkxBR3t2MWV3X3MwdXJjZV9mMXJzdH0=')+' '));r.querySelector('#vs').onclick=()=>{const p=r.querySelector('#vsOut');p.hidden=false;p.textContent='<div id="pg">\n  '+pg.innerHTML+'\n</div>'}},
 hint:'PC라면 F12 개발자 도구, 휴대폰이라면 "페이지 소스 보기" 버튼으로 HTML 주석(<!-- -->)을 찾아보세요.',
 lesson:'HTML 주석은 누구나 볼 수 있어요. 비밀번호, 내부 주소, 테스트 계정 같은 건 소스에 남기면 안 돼요.'},
{id:'w3',c:'web',l:2,n:'브라우저의 비밀번호 검사',d:'로그인 검사를 클라이언트에서 한다면.',
 h:'a177443bc4cb2162c78d432424a8f5a7cbbd66ae9d18b4ce636412e95dfb2249',
 story:'이 사이트는 로그인 버튼을 누르면 브라우저에서 비밀번호를 검사해요. 그 코드가 그대로 보이네요.',
 lab:`<pre>function login(pw) {
  if (btoa(pw) === "c3VwM3JfczNjcjN0") {
    return showFlag();
  }
  showError("비밀번호가 틀렸습니다");
}</pre><div class="r"><input id="pw" type="text" placeholder="비밀번호"><button type="button" id="pwGo">로그인</button></div><div class="out" id="pwOut"></div>${b64Tool}`,
 setup:r=>{b64Setup(r);const o=r.querySelector('#pwOut');r.querySelector('#pwGo').onclick=()=>{let ok=false;try{ok=btoa(r.querySelector('#pw').value)==='c3VwM3JfczNjcjN0'}catch(e){}o.className='out '+(ok?'good':'bad');o.textContent=ok?'로그인 성공!\n'+R('RkxBR3tjbDFlbnRfczFkZV8xc19uMHRfczNjdXIxdHl9'):'비밀번호가 틀렸습니다'}},
 hint:'btoa()는 Base64 인코딩이에요. 비교 대상 문자열을 아래 디코더에 넣어 보세요.',
 lesson:'브라우저에서 하는 검사는 사용자가 다 볼 수 있고 건너뛸 수도 있어요. 인증과 검증은 반드시 서버에서 해야 해요.'},
{id:'w4',c:'web',l:2,n:'남의 주문 내역',d:'URL의 숫자만 바꿨을 뿐인데.',
 h:'e9eb2c29af7fee813a0837691298538c68a17e36a0802158f1763073d2acb013',
 story:'내 주문은 id=1042예요. 이 쇼핑몰은 주문 번호만 알면 누구 주문이든 보여 주는 것 같아요. 운영자의 첫 번째 테스트 주문을 찾아보세요.',
 lab:`<label for="oid">주소</label><div class="r"><input id="oid" value="/order?id=1042"><button type="button" id="oGo">이동</button></div><div class="out" id="oOut"></div>`,
 setup:r=>{const o=r.querySelector('#oOut');const go=()=>{const m=r.querySelector('#oid').value.match(/id=(\d+)/);const id=m?+m[1]:NaN;o.className='out';let t;if(id===1042)t='주문 #1042 (내 주문)\n상품: 기계식 키보드\n금액: 39,000원\n배송: 배송 중';else if(id===1){o.className='out good';t='주문 #1 (운영자 테스트)\n상품: 테스트 상품\n메모: '+R('RkxBR3sxZDByX2NoM2NrXzB3bjNyc2gxcH0=')}else if(id>1&&id<1042)t='주문 #'+id+'\n주문자: 김*'+'*\n상품: 무선 마우스\n주소: 서울시 ***구 ...\n(남의 개인정보가 그대로 보여요!)';else{o.className='out bad';t='404 주문을 찾을 수 없습니다'}o.textContent=t};r.querySelector('#oGo').onclick=go;go()},
 hint:'주문 번호가 1부터 시작한다면, 가장 첫 주문의 주소는?',
 lesson:'이런 취약점을 IDOR라고 불러요. 서버는 요청한 데이터가 로그인한 사용자 것인지 매번 확인해야 해요.'},
{id:'p1',c:'pwn',l:2,n:'첫 번째 버퍼',d:'길이를 확인하지 않는 C 프로그램.',
 h:'16c6cc6d198b6588b8449df157907f2f41783ede439469901e4e7ed2b37d142f',
 story:'이름 칸은 16바이트, 바로 뒤에 is_admin 변수가 붙어 있어요. 이 프로그램은 입력 길이를 확인하지 않아요.',
 lab:`<pre>struct {
  char name[16];
  int  is_admin;   // 0이면 일반 사용자
} user;

user.is_admin = 0;
gets(user.name);           // 길이 검사 없음!
if (user.is_admin) print_flag();
else printf("Hello, %s\\n", user.name);</pre><label for="bn">이름 입력</label><input id="bn" placeholder="이름" maxlength="40"><div class="mem" id="mem"></div><div class="legend"><span>칸 1–16: name</span><span style="color:var(--acc)">칸 17–20: is_admin</span></div><div class="r"><button type="button" id="bGo">실행</button></div><div class="out" id="bOut"></div>`,
 setup:r=>{const inp=r.querySelector('#bn'),mem=r.querySelector('#mem'),o=r.querySelector('#bOut');const bytes=()=>{const a=new Array(20).fill(0);[...new TextEncoder().encode(inp.value)].slice(0,20).forEach((b,i)=>a[i]=b);return a};const draw=()=>{mem.innerHTML=bytes().map((b,i)=>`<span class="${i>=16?(b?'a hit':'a'):''}">${b>31&&b<127?esc(String.fromCharCode(b)):b.toString(16).padStart(2,'0')}</span>`).join('')};inp.oninput=draw;draw();r.querySelector('#bGo').onclick=()=>{const n=new TextEncoder().encode(inp.value).length,b=bytes();if(n>20){o.className='out bad';o.textContent='Segmentation fault\n구조체 밖(반환 주소)까지 덮어서 프로그램이 죽었어요. 20바이트 이하로 해 보세요.';return}if(b.slice(16).some(x=>x)){o.className='out good';o.textContent='is_admin = '+b.slice(16).map(x=>x.toString(16).padStart(2,'0')).reverse().join('')+' (0이 아님)\n'+R('RkxBR3tiMHVuZHNfY2gzY2tfcGwzYXNlfQ==')}else{o.className='out';o.textContent='Hello, '+inp.value+'\n일반 사용자입니다. (is_admin = 0)'}}},
 hint:'이름 칸은 16칸뿐이에요. 17번째 글자부터는 어디에 쓰일까요?',
 lesson:'gets, strcpy처럼 길이를 확인하지 않는 함수는 버퍼 오버플로를 일으켜요. fgets, strncpy처럼 크기를 지정하는 함수를 쓰세요.'},
{id:'p2',c:'pwn',l:3,n:'돈이 모자란 상점',d:'1,000원으로 50,000원짜리 플래그 사기.',
 h:'4935a0a3848942cee0fc047854344f970d8b24d6a3d1b6ceeecd3cfe670c80e2',
 story:'가진 돈은 1,000원, 플래그는 하나에 50,000원이에요. 그런데 총액을 32비트 정수(int)로 계산하네요.',
 lab:`<pre>int wallet = 1000;
int price  = 50000;
int total  = price * qty;   // int 범위를 넘으면?
if (total <= wallet) buy(qty);
else puts("잔액이 부족합니다");</pre><label for="qty">구매 수량</label><div class="r"><input id="qty" type="number" inputmode="numeric" min="1" value="1"><button type="button" id="qGo">구매</button></div><div class="out" id="qOut"></div>`,
 setup:r=>{const o=r.querySelector('#qOut');r.querySelector('#qGo').onclick=()=>{const q=Math.floor(+r.querySelector('#qty').value);if(!(q>=1)||q>2147483647){o.className='out bad';o.textContent='수량은 1 이상 2147483647 이하의 정수로 입력하세요.';return}const t=Math.imul(50000,q);const real=50000*q;if(t<=1000){o.className='out good';o.textContent=`total = ${t.toLocaleString('ko-KR')} (실제 금액 ${real.toLocaleString('ko-KR')}원)\n결제 통과! 잔액 확인을 속였어요.\n`+R('RkxBR3sxbnQzZzNyX3dyNHBfYXIwdW5kfQ==')}else{o.className='out bad';o.textContent=`total = ${t.toLocaleString('ko-KR')}\n잔액이 부족합니다`}}},
 hint:'int의 최댓값은 2,147,483,647이에요. 이걸 넘으면 음수로 돌아가요. 50,000 × 몇 개면 넘을까요?',
 lesson:'정수 오버플로는 결제·재고 계산에서 실제로 큰 사고를 내요. 곱하기 전에 범위를 검사하거나 더 큰 자료형을 쓰세요.'},
{id:'r1',c:'rev',l:1,n:'거꾸로 비밀번호',d:'검사 코드를 거꾸로 읽어 보세요.',
 h:'81aa7894fe2adb4a5b78fbfb69f2e6b38af45c9a4759adfaa662190a8081f84a',
 story:'프로그램에서 뽑아낸 비밀번호 검사 함수예요. 이 검사를 통과하는 입력값을 찾으면, 플래그는 FLAG{입력값}이에요.',
 lab:`<pre>function check(input) {
  const s = input.split("").reverse().join("");
  return s === "3sr3v3r_s1_nuf";
}</pre><div class="r"><input id="rIn" placeholder="입력값"><button type="button" id="rGo">검사</button></div><div class="out" id="rOut"></div>`,
 setup:r=>{const o=r.querySelector('#rOut');r.querySelector('#rGo').onclick=()=>{const ok=[...r.querySelector('#rIn').value].reverse().join('')==='3sr3v3r_s1_nuf';o.className='out '+(ok?'good':'bad');o.textContent=ok?'통과! 이제 FLAG{입력값} 형태로 제출하세요.':'실패'}},
 hint:'reverse()는 문자열을 뒤집어요. 비교 문자열을 뒤에서부터 읽어 보세요.',
 lesson:'리버싱은 "프로그램이 무엇을 확인하는지" 읽는 일이에요. 검사 로직을 거꾸로 따라가면 정답이 나와요.'},
{id:'r2',c:'rev',l:2,n:'XOR 상자',d:'간단한 XOR 루틴을 되돌리기.',
 h:'b34a9791eb861fc902683160fb8a11feac3b48f256b36718148cfd11eaa47f16',
 story:'플래그를 숨기는 코드와 그 결과를 찾았어요. 키도 코드에 그대로 있네요.',
 lab:`<pre>const key = 0x2a;
const enc = [...flag].map(c => c.charCodeAt(0) ^ key);

// 결과 (16진수)
6c 66 6b 6d 51 52 1a 58 75 1b 59 75
59 53 47 47 19 5e 58 1b 49 57</pre><label for="xk">XOR 계산기 · 키(16진수)</label><input id="xk" placeholder="예: ff"><label for="xd">데이터(16진수, 공백으로 구분)</label><textarea id="xd"></textarea><div class="r"><button type="button" id="xGo">XOR 하기</button></div><div class="out" id="xOut"></div>`,
 setup:r=>{const o=r.querySelector('#xOut');r.querySelector('#xGo').onclick=()=>{const k=parseInt(r.querySelector('#xk').value.replace(/^0x/i,''),16);const d=r.querySelector('#xd').value.trim().split(/[\s,]+/).filter(Boolean).map(h=>parseInt(h,16));if(isNaN(k)||!d.length||d.some(isNaN)){o.textContent='키와 데이터를 16진수로 입력하세요.';return}o.textContent=d.map(b=>{const c=b^k;return c>31&&c<127?String.fromCharCode(c):'.'}).join('')}},
 hint:'XOR은 같은 키로 한 번 더 하면 원래 값으로 돌아와요. 키는 0x2a예요.',
 lesson:'키가 코드 안에 들어 있으면 암호화가 아니라 숨기기일 뿐이에요. 비밀 키는 클라이언트 코드에 넣으면 안 돼요.'},
{id:'c1',c:'crypto',l:1,n:'카이사르의 편지',d:'알파벳을 몇 칸 민 고전 암호.',
 h:'c5b399c56965f9804aedbff3836282c715c9ef9b746e69fb9669f4c3ea307b07',
 story:'가로챈 편지 내용이에요. 알파벳만 일정한 칸 수만큼 밀려 있어요.',
 lab:`<pre>MSHN{jhlzhy_pz_avv_lhzf}</pre><label for="cs">되돌릴 칸 수: <b id="csV">0</b></label><input id="cs" type="range" min="0" max="25" value="0"><div class="out" id="cOut">MSHN{jhlzhy_pz_avv_lhzf}</div>`,
 setup:r=>{const s=r.querySelector('#cs');s.oninput=()=>{const n=+s.value;r.querySelector('#csV').textContent=n;r.querySelector('#cOut').textContent='MSHN{jhlzhy_pz_avv_lhzf}'.replace(/[a-z]/gi,ch=>{const b=ch<'a'?65:97;return String.fromCharCode((ch.charCodeAt(0)-b-n+26)%26+b)})}},
 hint:'FLAG가 MSHN이 됐어요. F에서 M까지 몇 칸인가요?',
 lesson:'경우의 수가 25개뿐인 암호는 전부 시도해 보면 바로 깨져요. 이걸 무차별 대입(브루트포스)이라고 해요.'},
{id:'c2',c:'crypto',l:2,n:'인코딩은 암호가 아니다',d:'Base64를 세 번 겹친 "비밀" 문자열.',
 h:'17d8e0768c9e8b0f0f79e82fb3fe3e163b65a9aec96422facd9465875ecd0cd5',
 story:'어느 앱이 "암호화했다"며 저장한 값이에요. 정말 암호화일까요?',
 lab:`<pre style="white-space:pre-wrap;overflow-wrap:anywhere">VW10NFFsSXpkR3hpYlUxM1drZHNkVm94T1hCak1UbDFUVWhTWmxwWE5XcGpibXgzWkVkcmQySnVNRDA9</pre>${b64Tool}`,
 setup:b64Setup,
 hint:'끝의 = 기호는 Base64의 특징이에요. 결과가 또 Base64처럼 보이면 한 번 더 디코딩하세요.',
 lesson:'Base64는 키 없이 누구나 되돌릴 수 있는 인코딩이에요. 비밀번호는 bcrypt 같은 해시로, 데이터는 AES 같은 진짜 암호로 보호하세요.'},
{id:'f1',c:'foren',l:2,n:'침입 로그 분석',d:'웹 서버 로그에서 공격자 찾기.',
 h:'330e4103fd4a6d92db9151f932210061d3d1545c9ec7f688f9e8fcda2dbd0685',
 story:'관리자 페이지에서 회원 목록이 빠져나갔어요. 로그인을 여러 번 실패하다가 결국 관리자 페이지에 들어간 IP를 찾으세요. 플래그 형식: FLAG{IP주소}',
 lab:`<pre>${LOGS.map(([t,ip,rq,st])=>`${t}  ${ip.padEnd(15)}  ${rq.padEnd(26)} ${st}`).join('\n')}</pre>`,
 hint:'401(실패)이 연달아 찍힌 뒤 200(성공)이 나오고, 그다음 /admin에 접근한 IP예요.',
 lesson:'짧은 시간에 로그인 실패가 반복되면 무차별 대입 공격 신호예요. 로그인 시도 횟수 제한과 알림을 꼭 넣으세요.'},
{id:'f2',c:'foren',l:1,n:'이미지 끝의 꼬리',d:'PNG 파일 끝에 붙은 수상한 데이터.',
 h:'821eedb266c630d9d086c713fa175f04b5803e3e57ef450f95e1f6e8e3a73c11',
 story:'평범한 PNG 이미지 파일의 끝부분 헥스 덤프예요. PNG 파일은 IEND 청크에서 끝나야 하는데…',
 lab:`<pre id="hx"></pre>`,
 setup:r=>{let seed=7;const rnd=()=>(seed=(seed*1103515245+12345)&0x7fffffff)&255;const body=Array.from({length:44},rnd);const iend=[0,0,0,0,0x49,0x45,0x4e,0x44,0xae,0x42,0x60,0x82];const tail=[...R('RkxBR3tkYXRhX2FmdGVyX2llbmR9')].map(c=>c.charCodeAt(0));r.querySelector('#hx').textContent=hexdump([...body,...iend,...tail])},
 hint:'오른쪽 |…| 칸은 바이트를 글자로 보여 줘요. IEND 다음을 읽어 보세요.',
 lesson:'파일 끝에 데이터를 덧붙여도 이미지는 정상으로 보여요. 업로드된 파일은 형식과 크기를 서버에서 검사해야 해요.'},
{id:'m1',c:'misc',l:1,n:'첫 글자의 비밀',d:'평범한 시 속에 숨은 단어.',
 h:'d13704e840470136cb417d84732a27ac50cf3d4022c589f270d2818d723a794b',
 story:'친구가 보낸 짧은 영어 시예요. 플래그 형식: FLAG{소문자 단어}',
 lab:`<pre>Small notes can hide in plain view,
The trick is how you read them through.
Every line begins a clue,
Gather the first and you will see it too,
Only then the flag is due.</pre>`,
 hint:'각 줄의 맨 앞 글자만 이어서 읽어 보세요.',
 lesson:'눈에 보이는 내용 속에 정보를 숨기는 기법을 스테가노그래피라고 해요.'},
{id:'m2',c:'misc',l:1,n:'삐— 삐삐',d:'모스 부호 해독.',
 h:'77a26a2149a17b04440ce8cf7588923553eb207d0056fc887383ad13acc3938d',
 story:'무전으로 들어온 신호예요. 플래그 형식: FLAG{소문자 단어}',
 lab:`<pre>-.. --- - -.. .- ... ....</pre><label>모스 부호표</label><div class="mtab">${Object.entries(MORSE).map(([k,v])=>`<span><b>${k}</b> ${v}</span>`).join('')}</div>`,
 hint:'공백으로 나뉜 덩어리 하나가 글자 하나예요.',
 lesson:'모스 부호처럼 널리 알려진 규칙으로 바꾼 것은 암호가 아니라 인코딩이에요.'}
];
