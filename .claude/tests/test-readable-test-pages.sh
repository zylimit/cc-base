#!/usr/bin/env bash
# risk: high
# test-readable-test-pages.sh — 人读文档 · 测试设计的页面与核对黑盒回归（docs/readable-spec/phase5-test-contract.md D、E 节与 F 节「页面与核对」；取事实归 test-readable-test-facts.sh）。
# 断言只从契约推：页面按 D 节的读回标记（data-section / data-row / data-k）自己读回，期望的数取 build --facts-json，隐去的期望由夹具自己的内网地址推，另留写死的字面量当对照。
# 夹具全是合成项目（下单 / 退款 / 对账），mktemp -d + init + --root；手改页面的核对完就放回去。
set -eu
REPO_ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ENGINE="${1:-$REPO_ROOT/.claude/scripts/readable-docs.mjs}"
PIN=31a9824   # 测试设计这一份之前的最后一个提交：「没有测试文件时逐字节不变」的旧版从它取，不取 HEAD——入库以后 HEAD 就是新代码
echo "===== test-readable-test-pages ====="
if ! command -v node >/dev/null 2>&1; then echo "SKIPPED: 无 node，未执行 != 通过。"; exit 0; fi
[ -f "$ENGINE" ] || { echo "  [FAIL] 缺被测脚本：$ENGINE" >&2; exit 1; }
TMP=$(mktemp -d); trap 'chmod -R u+rwx "${TMP:?}" 2>/dev/null; rm -rf "${TMP:?}"' EXIT   # 读不了的那几例万一半路断了，先放回权限再删
PASS=0; FAIL=0; SKIP=0; export IP="10.0.0.$((4 + 1))" PW="pw$((6 * 7))fake"   # 内网地址与假口令运行时拼：地址放进用例名、命令、路径，口令放进带口令的地址（协议头、@ 分开拼；隐去换掉整段「用户:口令」），测隐去
eq() { if [ "$2" = "$3" ]; then PASS=$((PASS + 1)); printf '  [PASS] %s\n' "$1"; else FAIL=$((FAIL + 1)); printf '  [FAIL] %s\n' "$1"; fi; printf '         EXPECT %s\n         GOT    %s\n' "$2" "$3"; }
skip() { SKIP=$((SKIP + 1)); printf '  [SKIPPED] %s\n' "$1"; }
nd() { env -u CLAUDE_PROJECT_DIR node "${E:-$ENGINE}" "$@"; }
bd() { RB=0; nd build --root "$1" >/dev/null 2>&1 || RB=$?; }
ck() { RC=0; nd check --json --root "$1" >"$TMP/c.json" 2>/dev/null || RC=$?; }
fj() { nd build --facts-json --root "$1" >"$2" 2>/dev/null || true; }
yn() { if "$@" >/dev/null 2>&1; then printf y; else printf n; fi; }
sm() { if [ "$1" = none ] || [ "$2" = none ]; then echo none; elif [ "$1" = "$2" ]; then echo same; else echo differ; fi; }  # 任一边取不到哈希（none）判不相同，不拿 none 比 none
hs() { (cd "$1/docs/readable" 2>/dev/null && { find . -type f | sort; find . -type f | sort | xargs cat; } | cksum) || echo none; }
w() { mkdir -p "$(dirname "$R/$1")"; local f=$1; shift; printf '%s\n' "$@" >"$R/$f"; }
cat >"$TMP/p.js" <<'JS'
const fs=require('fs'),J=f=>JSON.parse(fs.readFileSync(f,'utf8')),rd=f=>fs.readFileSync(f,'utf8'),sq=s=>String(s).replace(/\s+/g,''),IP=process.env.IP,red=s=>String(s).split(IP).join('〔已隐去〕').split('demo:'+process.env.PW).join('〔已隐去〕');
const dec=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#0?39;/g,"'").replace(/&amp;/g,'&');
const txt=h=>dec(String(h).replace(/<\/?(br|td|th|tr|li|p|div|section|ul|table|h[1-6]|summary|details)\b[^>]*>/g,' ').replace(/<[^>]+>/g,'')).replace(/\s+/g,' ').trim();
const spans=(h,at)=>{const o=[],re=new RegExp('<(\\w+)[^>]*\\s'+at+'=[^>]*>','g');let m;while((m=re.exec(h))){const re2=new RegExp('<(/?)'+m[1]+'(?=[\\s>/])[^>]*>','g');re2.lastIndex=m.index+m[0].length;let d=1,x;while(d&&(x=re2.exec(h)))d+=x[1]?-1:1;o.push([m.index,d?h.length:re2.lastIndex,m[0]])}return o};
const val=(t,at)=>(t.match(new RegExp('\\s'+at+'="([^"]*)"'))||[])[1],sec=(h,s)=>{const x=spans(h,'data-section').find(t=>val(t[2],'data-section')===s);return x?h.slice(x[0],x[1]):null};
const rows=h=>spans(h||'','data-row').map(([a,b,t])=>({k:dec(val(t,'data-row')||''),h:h.slice(a,b)})),ks=(h,k)=>spans(h||'','data-k').filter(s=>val(s[2],'data-k')===k).map(s=>txt(h.slice(s[0],s[1]))),k1=(h,k)=>ks(h,k)[0];
const inRow=(h,k,fn)=>{const s=spans(h,'data-row').find(t=>dec(val(t[2],'data-row')||'')===k);return s?h.slice(0,s[0])+fn(h.slice(s[0],s[1]))+h.slice(s[1]):h};
const JM={proposed:'项目判断 · AI 提议',confirmed:'项目判断 · 人已确认',default:'项目判断 · 按目录分的'},sh=s=>String(s).replace('项目判断 · ',''),P=R=>R+'/docs/readable/',T=F=>J(F).tests,sum=t=>t.files.reduce((s,x)=>s+(x.cases?x.cases.length:0),0),E=b=>(c,m)=>{if(!c)b.push(m)};
// 首页：报数四个数、紧跟的口径句；分层一览每层（层名与链到的层页、文件数、用例数、「怎么跑」）；按目录分的那段只在按目录分时出、在表头上方；没归层的与对不上的有才出
const ix=(R,F)=>{const t=T(F),h=rd(P(R)+'test/index.html'),b=[],e=E(b),S=sec(h,'tally')||'',L=sec(h,'layers')||'',LR=rows(L),U=sec(h,'unlayered'),Q=sec(h,'problems');
  e(['files','layers','cases','unread'].map(k=>k1(S,k)).join()===[t.files.length,t.layers.length,sum(t),t.files.filter(x=>x.cases===null).length].join(),'tally');
  e(sq(txt(h)).includes(sq('参数化展开的、运行时才定的不算')),'口径句');e(LR.map(r=>r.k).join()===t.layers.map(l=>l.id).join(),'layers.keys');
  t.layers.forEach((l,i)=>{const r=LR[i]||{h:''};e(k1(r.h,'title')===red(l.title)&&r.h.includes('href="layer-'+l.id+'.html"')&&k1(r.h,'files')===String(l.files)&&k1(r.h,'cases')===String(l.cases),'layer:'+l.id);
    e(k1(r.h,'run')===(l.run==null?'未写明':red(l.run))&&k1(r.h,'judged')===JM[l.status],'run:'+l.id)});
  const hd=(L.match(/<h2[\s\S]*?<\/h2>/)||[''])[0];e(ks(L,'byDir').join()===(t.layers.some(l=>l.status==='default')?'按目录分的，还没有项目判断':''),'byDir');
  e((U!==null)===(t.unlayered.length>0)&&rows(U).map(r=>r.k).join()===t.unlayered.map(red).join()&&(Q!==null)===(t.problems.length>0)&&rows(Q).length===t.problems.length,'有才出');
  return b.join(';')+'|'+['files','layers','cases','unread'].map(k=>k1(S,k)).join()+'|'+rows(U).length+','+rows(Q).length+'|'+sh(k1(hd,'judged'))+'/'+LR.map(r=>sh(k1(r.h,'judged'))).join()};
// 需求表：段首那句；每条带编号的需求一行，个数与列出的每个文件（含可展开区）同事实，多于 5 个才收进可展开区，没有的写「没有测试提到它」；编号链到需求规格章页上 data-anchor 是它的那一块
const rq=(R,F)=>{const t=T(F),S=sec(rd(P(R)+'test/index.html'),'reqs')||'',RR=rows(S),b=[],e=E(b);
  if(!t.byReq.length)return(RR.length||S.includes('<table')||!txt(S).includes('需求规格里没有带编号的条目，连不上')?'noreq':'')+'|';
  e(sq(txt(S)).includes(sq('这是照测试文件里出现的需求编号算的：提到了不等于测了（注释里写着「还没测」也算提到），没提编号的测试不在这张表里，也不等于没测')),'段首');e(RR.map(r=>r.k).join()===t.byReq.map(q=>red(q.id)).join(),'keys');
  t.byReq.forEach((q,i)=>{const r=RR[i]||{h:''},m=r.h.match(/href="\.\.\/(spec\/[^"#]+)#([^"]+)"/),g=m&&fs.existsSync(P(R)+m[1])&&(rd(P(R)+m[1]).match(new RegExp('<[^>]*\\sid="'+m[2]+'"[^>]*>'))||[''])[0];
    e(q.files.length?k1(r.h,'count')===String(q.files.length)&&ks(r.h,'file').join()===q.files.map(red).join()&&(q.files.length>5)===r.h.includes('<details'):txt(r.h).includes('没有测试提到它'),'files:'+q.id);
    e(g&&g.includes('data-anchor="req:'+q.id+'"'),'link:'+q.id)});
  return b.join(';')+'|'+RR.map(r=>r.k+'='+(k1(r.h,'count')||'none')).join()};
// 规则表：每份设计详述一行，三个数同事实，链到算法设计那一份真有的规则表；没有设计详述时这一段不出
const ds=(R,F)=>{const t=T(F),S=sec(rd(P(R)+'test/index.html'),'designs');if(!t.byDesign.length)return S===null?'|':'不该出|';const RR=rows(S);
  return t.byDesign.filter((d,i)=>{const r=RR[i]||{k:'',h:''},m=r.h.match(/href="\.\.\/(design\/doc-\d\d\/rules\.html)"/);return r.k!==d.file||['rules','tested','untested'].map(k=>k1(r.h,k)).join()!==[d.rules,d.tested,d.untested].join()||!m||!fs.existsSync(P(R)+m[1])}).map(d=>d.file).join(';')+'|'+RR.map(r=>r.k+'='+['rules','tested','untested'].map(k=>k1(r.h,k)).join('/')).join()};
// 各层页：报数、「怎么跑」、这一层的文件每个一行（data-row 是隐去后的路径），种类、用例个数与每个名字（含可展开区，多于 30 条才收）、读不出的那句、标的规则、提到的需求
const lp=(R,F)=>{const t=T(F),b=[],o=[];for(const l of t.layers){const p=P(R)+'test/layer-'+l.id+'.html';if(!fs.existsSync(p)){b.push('缺 '+l.id);continue}
  const h=rd(p),S=sec(h,'tally')||'',FL=t.files.filter(x=>x.layer===l.id),RR=rows(sec(h,'files')),RS=sec(h,'run')||'',e=(c,m)=>{if(!c)b.push(l.id+':'+m)};o.push(l.id+'='+RR.length);
  e([k1(S,'files'),k1(S,'cases'),k1(S,'unread')].join()===[l.files,l.cases,l.unread].join(),'tally');e(k1(RS,'run')===(l.run==null?'未写明':red(l.run))&&k1(RS,'judged')===JM[l.status],'run');e(k1(sec(h,'title')||'','title')===red(l.title),'h1');e(RR.map(r=>r.k).join()===FL.map(x=>red(x.file)).join(),'keys');
  FL.forEach((x,i)=>{const r=RR[i]||{h:''};e(k1(r.h,'kind')===x.kind&&(x.cases===null?k1(r.h,'unreadable')===(x.kind==='pytest'||x.kind==='js'?'这个文件读不出用例':'这类文件读不出用例'):k1(r.h,'count')===String(x.cases.length)&&ks(r.h,'case').join('|')===x.cases.map(c=>red(c.name)).join('|')&&(x.cases.length>30)===r.h.includes('<details'))
    &&ks(r.h,'rule').join()===x.rules.join()&&ks(r.h,'req').join()===x.reqs.join(),'row:'+x.file)})}
  return b.join(';')+'|'+o.join()};
// dz(新, 旧, 不比的路径)：两边 docs/readable 的文件清单相同、各页逐字节相同；只许模块页多一段「实现的需求：」、总首页多一项「需求关联」，都得是一整段插进去（需求关联那一期契约 D 节加的，test-readable-links-pages.sh 另验）
const dz=(a,b,sk)=>{const L=d=>{const o=[],go=p=>{for(const e of fs.readdirSync(d+p,{withFileTypes:true}))e.isDirectory()?go(p+e.name+'/'):o.push(p+e.name)};go('');return o.filter(f=>!sk.test(f)).sort()},x=L(a+'/docs/readable/'),y=L(b+'/docs/readable/'),bad=x.join()===y.join()?[]:['清单'];
  for(const f of x.filter(f=>y.includes(f))){const n=rd(a+'/docs/readable/'+f),o=rd(b+'/docs/readable/'+f);if(n===o)continue;let p=0,s=0;while(p<o.length&&n[p]===o[p])p++;while(s<o.length-p&&n[n.length-1-s]===o[o.length-1-s])s++;
    const t=txt(n.slice(p,n.length-s));if(p+s!==o.length||!(/^arch\/m-[^/]+\.html$/.test(f)&&t.includes('实现的需求：')||f==='index.html'&&t.includes('需求关联')))bad.push(f)}return bad.join()||'same'};
module.exports={fs,rd,txt,spans,rows,ks,sec,inRow,ix,rq,ds,lp,T,sum,dz};
JS
nj() { node -e "const H=require('$TMP/p.js'),A=process.argv;try{$1}catch(e){console.log('THROW '+String(e.message).slice(0,120))}" "${@:2}"; }
# pk <词>：check 退出码非 0？｜有没有一条 kind 以 test- 或 note- 开头、where+detail（空白不计）把这几个词都含上的问题
pk() { node -e 'const q=s=>s.replace(/\s+/g,""),A=process.argv;try{const j=JSON.parse(require("fs").readFileSync(A[1],"utf8"));console.log((A[2]!=="0"?"y":"n")+"|"+(j.problems.some(p=>/^(test|note)-/.test(p.kind)&&A.slice(3).every(w=>q(p.where+" "+p.detail).includes(q(w))))?"y":"n"))}catch(e){console.log("NOJSON")}' "$TMP/c.json" "$RC" "$@"; }
tm() { local f="$1/docs/readable/$2" r=$1 p=$2 x=$3 d=$4; shift 4; [ -f "$f" ] || { eq "手改 $d（页面不在，没法改）" "页面在" "不在：$p"; return 0; }; cp "$f" "$TMP/bak"
  node -e 'const H=require(process.argv[1]),f=process.argv[2],h=H.rd(f),o=(new Function("h","H","return "+process.argv[3]))(h,H);H.fs.writeFileSync(f,o);if(o===h)console.log("  （这处手改没改动页面）")' "$TMP/p.js" "$f" "$x"; ck "$r"; cp "$TMP/bak" "$f"
  eq "手改 $d → check 退出码非 0，有一条 test- / note- 开头的问题点到「$*」" "y|y" "$(pk "$@")"; }
tl() { printf '{"version":1,"testLayers":[{"id":"unit","title":"单元测试","paths":["backend/tests/**"],"run":"%s","status":"confirmed"},{"id":"e2e","title":"端到端","paths":["frontend/**"],"status":"proposed"},{"id":"ghost","title":"空层","paths":["nothing/**"],"status":"proposed"}]}\n' "$2" >"$1/docs/readable-src/map.json"; }
F0="$TMP/f0"; R=$F0; mkdir -p "$R/backend/tests/unit"; w Product-Spec.md '# 规格' '' '## 1. 需求' '' '- [REQ-A-01] 下单' '- [REQ-B-02] 退款' '- [REQ-C-03] 对账'
w docs/design/a-计价-设计.md '# 计价设计' '' '> 代码范围：`app/**`' '' '## 2. 规则' '' '#### PR-A-01 满减' '' '#### PR-A-02 归零'
{ echo '# rule: PR-A-01'; echo '# 覆盖 REQ-A-01'; for i in $(seq -w 1 32); do echo "def test_c$i(): pass"; done; } >"$R/backend/tests/unit/test_big.py"
w backend/tests/run.sh 'echo ok'; w frontend/src/cart.test.ts "it('连 $IP 的库', () => {});" "it('plain', () => {}); // REQ-B-02"; for k in 1 2 3 4 5 6; do w "frontend/tests/r$k.test.js" "test('r$k', () => {}); // REQ-B-02"; done
w "frontend/tests/$IP/ip.spec.js" "test('ip', () => {});"; w test_root.py 'def test_r(): pass'; w app/util.py 'X = 1'; nd init --root "$R" >/dev/null 2>&1 || true
B="$TMP/b"; cp -r "$F0" "$B"; bd "$B"; ck "$B"; FB="$TMP/fb.json"; fj "$B" "$FB"; HB=$(hs "$B")
L="$TMP/l"; cp -r "$F0" "$L"; tl "$L" "DB=$IP pytest tests/unit"; bd "$L"; LB=$RB; ck "$L"; LC=$RC; FL="$TMP/fl.json"; fj "$L" "$FL"
N0="$TMP/n0"; cp -r "$F0" "$N0"; rm -rf "${N0:?}/backend/tests/unit" "${N0:?}/backend/tests/run.sh" "${N0:?}/frontend/src" "${N0:?}/frontend/tests" "${N0:?}/test_root.py"; node -e 'const fs=require("fs"),f=process.argv[1],c=JSON.parse(fs.readFileSync(f,"utf8"));delete c.guides;fs.writeFileSync(f,JSON.stringify(c))' "$N0/docs/readable-src/config.json"; N="$TMP/n"; cp -r "$N0" "$N"; bd "$N"; HN=$(hs "$N")

# 1 打死：漏出页面 / 干净夹具上核对误报 / 摘要不报测试设计 / 总首页没有入口
eq "页面齐全：build 0，test/index.html 与每层一页都在；未动过 check 退出码 0、摘要有「测试设计 11 个文件、42 条用例」；总首页有「测试设计」入口链到 test/index.html；测试设计首页没写导读时写「还没有导读」" "0|y|0|y|y|y" \
  "$RB|$(nj 'console.log(["index",...H.T(A[2]).layers.map(l=>"layer-"+l.id)].every(p=>H.fs.existsSync(A[1]+"/docs/readable/test/"+p+".html"))?"y":"n")' "$B" "$FB")|$RC|$(yn eval 'nd check --root "$B" 2>&1 | grep -qF "测试设计 11 个文件、42 条用例"')|$(nj 'const h=H.rd(A[1]+"/docs/readable/index.html");console.log((h.includes("href=\"test/index.html\"")&&H.txt(h).includes("测试设计")?"y":"n")+"|"+(H.txt(H.rd(A[1]+"/docs/readable/test/index.html")).includes("还没有导读")?"y":"n"))' "$B")"

# 2–3 打死：首页报数取错 / 分层一览的数、层名、链接与事实不符 / 「怎么跑」写错或出处没标 / 按目录分那段该出不出、不该出却出 / 没归层的与对不上的漏段。末一栏是照夹具写死的报数
eq "首页（按目录分）：报数四个数与事实相同并紧跟口径句；分层一览每层一行，层名链到层页、文件数、用例数同事实，「怎么跑」写「未写明」；表头上方有「按目录分的」那段；没归层的与对不上的都没有、两段都不出；表头与每行的出处标记都是「项目判断 · 按目录分的」，表头上方 byDir 那句是「按目录分的，还没有项目判断」（末两栏：两段的行数｜表头/各行的出处标记）" "|11,4,42,1|0,0|按目录分的/按目录分的,按目录分的,按目录分的,按目录分的" "$(nj 'console.log(H.ix(A[1],A[2]))' "$B" "$FB")"
eq "首页（有 testLayers，build 0、check 0）：同上，「怎么跑」那一格只放 run 原文（内网地址隐去）或「未写明」，出处标记另起一格：表头「AI 提议」（有一层没确认），unit「人已确认」，没写 run 的 e2e、ghost 也标「AI 提议」；没有 byDir 那句；没归层的与对不上的各有一段、各 1 行（test_root.py 没归到哪一层；ghost 一个文件都没匹配上）" "0|0||11,3,42,1|1,1|AI 提议/人已确认,AI 提议,AI 提议" "$LB|$LC|$(nj 'console.log(H.ix(A[1],A[2]))' "$L" "$FL")"

# 4–6 打死：需求表行数、个数、列出的文件（可展开区里的漏了）与事实不符 / 链接指空或指错块 / 规则表的数或链接错 / 层页的数、用例名、可展开区、读不出那句、规则与需求编号错
eq "需求表：段首那句；三条需求各一行，个数与列出的每个文件同事实，多于 5 个的收进可展开区，没有的写「没有测试提到它」；编号链到需求规格章页上 data-anchor 是它的那一块" "|REQ-A-01=1,REQ-B-02=7,REQ-C-03=none" "$(nj 'console.log(H.rq(A[1],A[2]))' "$B" "$FB")"
eq "规则表：设计详述一行，现行 / 有测试 / 没有测试三个数同事实，链到算法设计那一份的规则表" "|docs/design/a-计价-设计.md=2/1/1" "$(nj 'console.log(H.ds(A[1],A[2]))' "$B" "$FB")"
eq "各层页（按目录分 / 有 testLayers 两种）：h1 的层名、报数、「怎么跑」与出处标记、文件每个一行，种类、用例个数与每个名字（多于 30 条的收进可展开区）、读不出那句（shell / other「这类」，pytest / js「这个」）、规则与需求编号同事实" "|backend-tests=2,frontend=1,frontend-tests=7,root=1#|unit=2,e2e=8,ghost=0" \
  "$(nj 'console.log(H.lp(A[1],A[2]))' "$B" "$FB")#$(nj 'console.log(H.lp(A[1],A[2]))' "$L" "$FL")"

# 7 打死：内网地址漏上页面（用例名、命令、data-row 里的路径）
eq "隐去：test/ 下搜不到内网地址；层页 data-row 是 frontend/tests/〔已隐去〕/ip.spec.js，用例名「连 〔已隐去〕 的库」，首页 unit 的「怎么跑」是「DB=〔已隐去〕 pytest tests/unit」" "n|y|y|y" \
  "$(yn grep -rqF "$IP" "$L/docs/readable/test")|$(nj 'const p=A[1]+"/docs/readable/test/",h=H.rd(p+"layer-e2e.html");console.log([H.rows(h).some(r=>r.k==="frontend/tests/〔已隐去〕/ip.spec.js"),H.ks(h,"case").includes("连 〔已隐去〕 的库"),H.ks(H.rd(p+"index.html"),"run").some(s=>s.includes("DB=〔已隐去〕 pytest tests/unit"))].map(v=>v?"y":"n").join("|"))' "$L")"

# 8 打死：没有设计详述时规则段照出 / 没有带编号的需求时需求段出表或缺那句 / 别的段跟着少了
V="$TMP/v"; cp -r "$F0" "$V"; rm -rf "${V:?}/docs/design"; printf '%s\n' '# 规格' '' '- 下单 REQ-A-01' >"$V/Product-Spec.md"; bd "$V"; ck "$V"; fj "$V" "$TMP/fv.json"
eq "没有设计详述、需求规格里没有带编号的条目：build 0、check 0；规则那一段不出，需求那一段只一句「需求规格里没有带编号的条目，连不上」，报数、导读、分层一览照出（各栏等号后空着 = 没挑出毛病）" "0|0|规则=|需求=|首页=|导读=y" \
  "$RB|$RC|$(nj 'console.log("规则="+H.ds(A[1],A[2]).replace("|","")+"|需求="+H.rq(A[1],A[2]).split("|")[0]+"|首页="+H.ix(A[1],A[2]).split("|")[0]+"|导读="+(H.rd(A[1]+"/docs/readable/test/index.html").includes("data-note=\"doc:test\"")?"y":"n"))' "$V" "$TMP/fv.json")"

# 9 打死：两次生成不是逐字节相同
B3="$TMP/b3"; cp -r "$F0" "$B3"; bd "$B3"; bd "$B"; eq "两次生成逐字节相同：另起目录从头生成、原地再 build 一次，整个 docs/readable 哈希都相同" "same|same" "$(sm "$HB" "$(hs "$B3")")|$(sm "$HB" "$(hs "$B")")"

# 10 打死：落盘前的自检该拦没拦 / 拦了却已经动了原有页面 / 没有测试设计这一份时注入点悄悄成功
inj() { IRC=0; READABLE_FAIL_AT=$2 nd build --root "$1" >/dev/null 2>&1 || IRC=$?; printf '%s|%s' "$IRC" "$(sm "$3" "$(hs "$1")")"; }
I1=$(inj "$B" test-layer-drop "$HB"); I2=$(inj "$B" test-req-flip "$HB"); ck "$B"; I3=$(inj "$N" test-layer-drop "$HN"); I4=$(inj "$N" test-req-flip "$HN")
eq "两个注入点 test-layer-drop / test-req-flip：build 各自退出码 3、原有页面哈希不变，之后 check 0；没有测试文件的项目设了也是 3、页面不动" "3|same;3|same;0;3|same;3|same" "$I1;$I2;$RC;$I3;$I4"

# 11–17 打死：核对只比属性不比显示的字。每处只手改一个页面的一处，核对完把页面放回去
tm "$B" test/layer-backend-tests.html 'h.replace(">test_c05<",">test_cO5<")' "层页上一个用例名改一个字（test_c05 → test_cO5）" "test_big.py"
tm "$B" test/layer-backend-tests.html 'h.replace("<li><code data-k=\"case\">test_c32</code></li>","")' "层页可展开区里删掉一条用例（个数不动）" "test_big.py"
tm "$B" test/index.html 'H.inRow(h,"REQ-B-02",x=>x.replace(/<li><code data-k="file">(?:(?!<\/li>).)*r1\.test\.js<\/code><\/li>/,""))' "需求表 REQ-B-02 列出的文件少一个（个数不动）" "REQ-B-02"
tm "$B" test/index.html '(m=>H.inRow(h,"REQ-A-01",x=>x.replace(/href="[^"]*"/,m)))(H.rows(H.sec(h,"reqs")).find(r=>r.k=="REQ-C-03").h.match(/href="[^"]*"/)[0])' "需求表 REQ-A-01 的编号链到 REQ-C-03 那一块（块真有，只是不是它）" "REQ-A-01"
tm "$B" test/index.html 'h.replace("design/doc-01/rules.html","design/doc-01/index.html")' "规则表链到的地址（规则表换成清单页）" "a-计价-设计.md"
tm "$L" test/index.html 'H.inRow(h,"unit",x=>x.replace("pytest tests/unit","pytest tests/unix"))' "首页 unit 那层「怎么跑」那一格的字" "unit"

# 18 打死：导读的状态不跟指纹走（加用例就标待更新 / 改了 run 不标）/ 手改 data-state 核对看不出
S="$TMP/s"; cp -r "$L" "$S"; printf '## doc:test\n先跑单元测试，再跑端到端。\n' | nd note put --root "$S" >/dev/null 2>&1 || true
st() { bd "$S"; nj 'const h=H.rd(A[1]+"/docs/readable/test/index.html"),m=(h.match(/<section[^>]*data-note="doc:test"[^>]*>/)||[""])[0];console.log(((m.match(/data-state="([^"]*)"/)||[])[1]||"?")+(H.txt(h).includes("待更新")?"+待更新":""))' "$S"; }
S1=$(st); ck "$S"; SC=$RC; tm "$S" test/index.html 'h.replace("data-state=\"draft\"","data-state=\"reviewed\"")' "导读的 data-state（draft 写成 reviewed）" "doc:test"
echo 'def test_more(): pass' >>"$S/backend/tests/unit/test_big.py"; S2=$(st); tl "$S" "DB=$IP pytest -q tests/unit"; S3=$(st)
eq "导读 doc:test：写过后首页是 draft、check 0；只加一个用例重出仍是 draft；改了某层的 run 重出变 stale、页面上写「待更新」" "draft|0|draft|stale+待更新" "$S1|$SC|$S2|$S3"

# 20 打死：核对只认属性、不比出处标记 / byDir 那句 / 层页 h1（E 节、F 节末条）。行外的格子点名带 data-k，行里的格子点名用格子的名字（「出处标记」）
tm "$B" test/index.html 'h.replace(/(分层一览[^<]*<span data-k="judged">[\s\S]*?)项目判断 · 按目录分的/,"$1项目判断 · 人已确认")' "首页表头的出处标记（按目录分的写成人已确认）" 表头 'data-k="judged"'
tm "$L" test/index.html 'H.inRow(h,"unit",x=>x.replace("项目判断 · 人已确认","项目判断 · AI 提议"))' "首页 unit 那一行的出处标记（人已确认写成 AI 提议）" unit 出处标记
tm "$L" test/index.html 'h.replace(/(分层一览[\s\S]*?<\/h2>)/,"$1<p><span data-k=\"byDir\">按目录分的，还没有项目判断</span></p>")' "有 testLayers 的首页塞进 byDir 那句" 'data-k="byDir"'
tm "$B" test/index.html 'h.replace(/<span data-k="byDir">[^<]*<\/span>/,"")' "按目录分的首页删掉 byDir 那句" 'data-k="byDir"'
tm "$B" test/layer-backend-tests.html 'h.replace(/(<h1 data-section="title"><span data-k="title">)[^<]*/,"$1改过的层名")' "层页 h1 的层名" 标题 'data-k="title"'

# 21 打死：读不了的文件让整次生成失败 / 读不出的两种说法混了（B 节、D 节「每层一页」、F 节「读不了的文件」）
for v in 文件 所在目录; do if [ "$(id -u)" = 0 ]; then skip "读不了的${v}：以 root 跑（id -u 为 0），chmod 000 挡不住 root 读，造不出来；未执行 != 通过"; continue; fi
  U="$TMP/u${v}"; cp -r "$F0" "$U"; X="$U/backend/tests/unit/test_big.py"; [ "${v}" = 文件 ] || { git -C "$U" init -q; git -C "$U" add -A; X=${X%/*}; }; chmod 000 "$X"; bd "$U"; ck "$U"; fj "$U" "$TMP/fu.json"; chmod 755 "$X"
  eq "读不了的${v}（chmod 000 一个 pytest 测试文件$([ "${v}" = 文件 ] || echo '所在的目录，文件在 git 里已跟踪')）：build 0、check 0；事实里它 cases 为 null、rules 与 reqs 为空；层页上它写「这个文件读不出用例」，同页 shell 文件写「这类文件读不出用例」，各层页与事实相符" "0|0|null,[],[]|run.sh=这类文件读不出用例;test_big.py=这个文件读不出用例|" \
    "$RB|$RC|$(nj 'const f=H.T(A[2]).files.find(x=>x.file.endsWith("test_big.py")),h=H.rd(A[1]+"/docs/readable/test/layer-backend-tests.html");console.log(String(f.cases)+","+JSON.stringify(f.rules)+","+JSON.stringify(f.reqs)+"|"+H.rows(H.sec(h,"files")).map(r=>r.k.split("/").pop()+"="+H.ks(r.h,"unreadable").join()).join(";")+"|"+H.lp(A[1],A[2]).split("|")[0])' "$U" "$TMP/fu.json")"; done

# 22 打死：git 别的失败时悄悄退回遍历 / 报错丢了 git 的全文、打了调用栈 / 半路失败动了原有页面（A 节）
G="$TMP/g"; cp -r "$F0" "$G"; git -C "$G" init -q; bd "$G"; GB=$RB; HG=$(hs "$G"); printf 'garbage%.0s' 1 2 3 4 5 6 >"$G/.git/index"; GE=0; nd build --root "$G" >/dev/null 2>"$TMP/g.err" || GE=$?
git -C "$G" ls-files -co --exclude-standard >/dev/null 2>"$TMP/g.git" || true   # 写坏够 32 字节 git 才报两行（error: bad signature… 与 fatal: index file corrupt）；短了只报一行 fatal，「只留第一行」验不出
eq "git 别的失败（.git/index 写坏）：build 退出码 3，报「测试设计：取 git 认的文件失败」，原有页面不动（写坏之前在 git 里 build 为 0）" "0|3|y|same" "$GB|$GE|$(yn grep -qF '测试设计：取 git 认的文件失败' "$TMP/g.err")|$(sm "$HG" "$(hs "$G")")"
eq "同一次失败的 stderr 带上 git 报错的全文（git 自己报的每一行都在，其中有 fatal 那一行），不报「脚本自身出错」、不打调用栈（没有空白加 at 开头的行）" "y||n|n" \
  "$(yn grep -q '^fatal: ' "$TMP/g.git")|$(while IFS= read -r l; do grep -qF -- "$l" "$TMP/g.err" || printf '缺「%s」' "$l"; done <"$TMP/g.git")|$(yn grep -qF 脚本自身出错 "$TMP/g.err")|$(yn grep -qE '^[[:space:]]+at ' "$TMP/g.err")"

# 23 打死：层层确认了表头不标已确认 / 折叠边界差一（多于 5、多于 30）/ 隐去按种类不按次数、同一处同一项没并成一行（D 节）
R2="$TMP/r2"; R=$R2; SL=':'; SL="$SL//"; AT='@'; mkdir -p "$R/py"; w Product-Spec.md '# 规格' '' '## 1. 需求' '' '- [REQ-X-05] 恰五个' '- [REQ-X-06] 恰六个'
for k in 1 2 3 4 5 6; do w "web/a$k.test.js" "test('a$k', () => {}); // REQ-X-06$([ "$k" = 6 ] || echo ' REQ-X-05')"; done; w web/pay.test.js "it('连 https${SL}demo:$PW${AT}db.example.test/x', () => {});" "it('连 https${SL}demo:$PW${AT}db.example.test/x', () => {});"
for n in 30 31; do for i in $(seq -w 1 "$n"); do echo "def test_c$i(): pass"; done >"$R/py/test_n$n.py"; done; nd init --root "$R" >/dev/null 2>&1 || true
printf '{"version":1,"testLayers":[{"id":"web","title":"前端","paths":["web/**"],"run":"npm test","status":"confirmed"},{"id":"py","title":"后端","paths":["py/**"],"status":"confirmed"}]}\n' >"$R/docs/readable-src/map.json"
RO=0; nd build --root "$R" >"$TMP/r2.out" 2>&1 || RO=$?; ck "$R"; fj "$R" "$TMP/fr2.json"
eq "层层确认、恰在折叠边界、同一个文件里两条同名用例带同一个假口令：build 0、check 0；表头与两行都标「人已确认」；需求 5 个文件不收、6 个收，用例 30 条不收、31 条收（首页、需求表、层页都与事实相符）；build 报「隐去 2 处」，首页写「隐去了 2 处」、清单并成一行处数 2，页面上搜不到那串假口令" \
  "0|0||9,2,69,0|0,0|人已确认/人已确认,人已确认#|REQ-X-05=5,REQ-X-06=6#|web=7,py=2|y|y|n" \
  "$RO|$RC|$(nj 'console.log(H.ix(A[1],A[2])+"#"+H.rq(A[1],A[2])+"#"+H.lp(A[1],A[2]))' "$R2" "$TMP/fr2.json")|$(yn grep -qE '测试设计的页面：.*；隐去 2 处' "$TMP/r2.out")|$(nj 'const h=H.rd(A[1]+"/docs/readable/test/index.html"),s=H.spans(h,"role").find(x=>x[2].includes("notice")),N=s?H.txt(h.slice(s[0],s[1])):"";console.log(N.startsWith("隐去了 2 处")&&/web\/pay\.test\.js 用例名 2$/.test(N)?"y":"n "+N.slice(-60))' "$R2")|$(yn grep -rqF "$PW" "$R2/docs/readable")"

# 24 打死：同一个路径显示几次就记几处（D 节「一个字段一处」、F 节末条）。路径段里放运行时拼的内网地址
R="$TMP/r3"; w Product-Spec.md '# 规格' '' '## 1. 需求' '' '- [REQ-Y-01] 甲' '- [REQ-Y-02] 乙'; w "web/$IP/a.test.js" "test('a', () => {}); // REQ-Y-01 REQ-Y-02"; nd init --root "$R" >/dev/null 2>&1 || true
RO=0; nd build --root "$R" >"$TMP/r3.out" 2>&1 || RO=$?
eq "带隐去的路径 web/〔已隐去〕/a.test.js 提到两条需求：页面上显示 3 次（需求表 2、层页文件清单 1），隐去清单这一项只记 1 处、首页写「隐去了 1 处」，build 报的「隐去 1 处」与之相符" "0|3|y|y" \
  "$RO|$(nj 'const p=A[1]+"/docs/readable/test/",h=H.rd(p+"index.html"),f="web/〔已隐去〕/a.test.js",s=H.spans(h,"role").find(x=>x[2].includes("notice")),N=s?H.txt(h.slice(s[0],s[1])):"";console.log(H.ks(H.sec(h,"reqs"),"file").filter(x=>x===f).length+H.rows(H.sec(H.rd(p+"layer-web.html"),"files")).filter(r=>r.k===f).length+"|"+(N.startsWith("隐去了 1 处")&&N.endsWith(f+" 路径 1")?"y":"n："+N.slice(0,8)+"…"+N.slice(-24)))' "$R")|$(yn grep -qE '测试设计的页面：.*；隐去 1 处' "$TMP/r3.out")"

# 19 打死：没有测试文件时整套页面多出东西 / 有测试文件时测试设计以外的页面被带着改了
OLD="$TMP/old"; mkdir -p "$OLD"
if git -C "$REPO_ROOT" archive "$PIN" .claude/scripts 2>/dev/null | tar -x -C "$OLD" 2>/dev/null && [ -f "$OLD/.claude/scripts/readable-docs.mjs" ] && [ ! -e "$OLD/.claude/scripts/readable/render/test.mjs" ]; then
  O1="$TMP/o1"; cp -r "$N0" "$O1"; O2="$TMP/o2"; cp -r "$F0" "$O2"; E="$OLD/.claude/scripts/readable-docs.mjs" bd "$O1"; OB1=$RB; E="$OLD/.claude/scripts/readable-docs.mjs" bd "$O2"; OB2=$RB
  eq "与这一期之前的生成器（提交 ${PIN}）比：没有测试文件时整套页面逐字节相同；有测试文件时除了总首页 index.html 与 test/、biz/、guide/ 下的页，其余也逐字节相同；需求关联这一期加的不算（两份都带编号、有按目录分的模块，按契约有这一份：links/ 下的页不比，模块页只许多一段「实现的需求：」、总首页只许多一项「需求关联」，都得是一整段插进去，别处另验）（没有测试文件的那份配置去掉 guides，同老项目；有测试文件的那份留着 init 起草的 guides，上手指南另验）（哪一边读不出来记 THROW、判不相同；前两栏自证旧版两次 build 都是 0，末一栏自证比的真是旧版：出了总首页、不出 test/）" "0|0|same|same|yn" "$OB1|$OB2|$(nj 'console.log(H.dz(A[1],A[2],/^links\//)+"|"+H.dz(A[3],A[4],/^(index\.html$|(test|biz|guide|links)\/)/))' "$N" "$O1" "$B" "$O2")|$(yn test -f "$O2/docs/readable/index.html")$(yn test -e "$O2/docs/readable/test")"
else skip "与这一期之前的生成器比：git 里取不到提交 ${PIN} 的生成器（浅克隆属正常），未执行 != 通过"; fi

echo "----- test-readable-test-pages: PASS=$PASS FAIL=$FAIL SKIPPED=$SKIP -----"
[ "$FAIL" -eq 0 ]
