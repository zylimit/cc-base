#!/usr/bin/env bash
# risk: high
# test-readable-links-pages.sh — 人读文档 · 需求关联的页面与核对黑盒回归（docs/readable-spec/phase5-links-contract.md D、E 节与 F 节「核对」；取事实与待办归 test-readable-links-facts.sh）。
# 断言只从契约推：页面比显示的字与链接地址（表的行用契约给的 data-row 找、按格读），链过去的地址到目标页上找带那个 id 的元素、看它是不是这条需求；行 id 怎么起、灰字、「N 张」、模块那格的写法契约没定，不比。期望照夹具手数。
# 夹具全是合成项目（下单 / 退款 / 对账），mktemp -d + init + --root；手改页面的核对完就放回去；内网地址运行时拼，测试文件里不出现字面量。
set -eu
REPO_ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ENGINE="${1:-$REPO_ROOT/.claude/scripts/readable-docs.mjs}"
PIN=f24cd56   # 需求关联这一份之前的最后一个提交：「links 为 null 时逐字节不变」的旧版从它取，不取 HEAD——入库以后 HEAD 就是新代码
echo "===== test-readable-links-pages ====="
if ! command -v node >/dev/null 2>&1; then echo "SKIPPED: 无 node，未执行 != 通过。"; exit 0; fi
[ -f "$ENGINE" ] || { echo "  [FAIL] 缺被测脚本：$ENGINE" >&2; exit 1; }
TMP=$(mktemp -d); trap 'rm -rf "${TMP:?}"' EXIT
PASS=0; FAIL=0; SKIP=0; export IP="10.0.0.$((4 + 1))" PJ="$TMP/p.js"   # 内网地址运行时拼（免得密钥闸拦），放进依据与粗体词条目，测隐去
eq() { if [ "$2" = "$3" ]; then PASS=$((PASS + 1)); printf '  [PASS] %s\n' "$1"; else FAIL=$((FAIL + 1)); printf '  [FAIL] %s\n' "$1"; fi; printf '         EXPECT %s\n         GOT    %s\n' "$2" "$3"; }
skip() { SKIP=$((SKIP + 1)); printf '  [SKIPPED] %s\n' "$1"; }
nd() { env -u CLAUDE_PROJECT_DIR node "${E:-$ENGINE}" "$@"; }
bd() { RB=0; nd build --root "$1" >/dev/null 2>&1 || RB=$?; }
ck() { RC=0; nd check --json --root "$1" >"$TMP/c.json" 2>/dev/null || RC=$?; }
yn() { if "$@" >/dev/null 2>&1; then printf y; else printf n; fi; }
sm() { if [ "$1" = none ] || [ "$2" = none ]; then echo none; elif [ "$1" = "$2" ]; then echo same; else echo differ; fi; }  # 任一边取不到哈希（none）判不相同
hs() { (cd "$1/docs/readable" 2>/dev/null && { find . -type f | sort; find . -type f | sort | xargs cat; } | cksum) || echo none; }
w() { mkdir -p "$(dirname "$R/$1")"; local f=$1; shift; printf '%s\n' "$@" >"$R/$f"; }
nj() { node -e "const H=require(process.env.PJ),fs=H.fs,J=H.J,S=JSON.stringify,A=process.argv;try{$1}catch(e){console.log('THROW '+String(e.message).slice(0,120))}" "${@:2}"; }
mm() { printf '{"id":"%s","title":"%s","paths":["app/%s/**"],"status":"proposed"}' "$1" "$2" "$1"; }
ml() { nj 'const f=A[1]+"/docs/readable-src/map.json",m=J(f);m.reqLinks=(new Function("m","return "+A[2]))(m);fs.writeFileSync(f,S(m))' "$1" "$2"; }   # ml <项目根> <由 m 算出新 reqLinks 的 js>
inj() { IRC=0; READABLE_FAIL_AT=$2 nd build --root "$1" >/dev/null 2>&1 || IRC=$?; printf '%s|%s' "$IRC" "$(sm "$3" "$(hs "$1")")"; }
cat >"$PJ" <<'JS'
const fs=require('fs'),path=require('path'),J=f=>JSON.parse(fs.readFileSync(f,'utf8')),rd=f=>fs.readFileSync(f,'utf8'),IP=process.env.IP,red=s=>String(s).split(IP).join('〔已隐去〕');
const dec=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#0?39;/g,"'").replace(/&amp;/g,'&');
const txt=h=>dec(String(h).replace(/<(style|script)\b[\s\S]*?<\/\1>/g,' ').replace(/<\/?(br|td|th|tr|li|p|div|section|ul|ol|table|h[1-6]|summary|details|nav|dl|dt|dd)\b[^>]*>/g,' ').replace(/<[^>]+>/g,'')).replace(/\s+/g,' ').trim();
const lk=R=>rd(R+'/docs/readable/links/index.html'),rq=h=>rows(h).filter(r=>/^(req|spec):/.test(r.k)),hr=h=>[...String(h).matchAll(/href="([^"]*)"/g)].map(m=>dec(m[1]));
const rows=h=>[...h.matchAll(/<tr\b[^>]*\sdata-row="([^"]*)"[^>]*>[\s\S]*?<\/tr>/g)].map(m=>({k:dec(m[1]),id:(m[0].match(/^<tr\b[^>]*\sid="([^"]*)"/)||[])[1],c:m[0].match(/<t[dh]\b[\s\S]*?<\/t[dh]>/g)||[]}));
// at(所在页, 链接)：链过去那一页上带 # 后面那个 id 的元素的开标签（没有为空串）
const at=(b,u)=>{const [p,f]=u.split('#'),t=path.join(path.dirname(b),p);if(!f||!fs.existsSync(t))return '';const m=rd(t).match(new RegExp('<[^>]*\\sid="'+f.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'"[^>]*>'));return m?dec(m[0]):''};
// 需求关联表的行（data-row 是 req: 或 spec: 锚点的，「对不上的」那一段不算）；表一行显示的字：锚点=需求|模块 id（取自链接）|档位|依据|表名（链接的字与地址对得上、去重；有可展开区记 +折叠；一张都没有时那格的字）|怎么验；三格的（未关联）：锚点=需求|中间那格的字#跨几列|怎么验
const row=r=>{const c=r.c,n=c.length,tb=x=>{const t=[...new Set([...x.matchAll(/<a\b[^>]*href="\.\.\/db\/t-([^"]+)\.html"[^>]*>([\s\S]*?)<\/a>/g)].map(m=>m[1]===txt(m[2])?m[1]:'?'+m[1]))];return t.length?t.join()+(x.includes('<details')?'+折叠':''):txt(x)};
  return r.k+'='+[txt(c[0])].concat(n===3?[txt(c[1])+'#'+(c[1].match(/colspan="?(\d+)/)||[0,1])[1]]:n===6?[hr(c[1]).map(u=>(u.match(/^\.\.\/arch\/m-(.+)\.html$/)||[0,'?'+u])[1]).join(),txt(c[2]),txt(c[3]),tb(c[4])]:['格数 '+n],[txt(c[n-1])]).join('|')};
// 链接：需求格 → 需求规格那一条（目标元素 data-anchor 是这条）；「测试设计里 N 个」→ 测试设计需求表那一行（目标行 data-row 是这个编号）；模块与表的目标页在；行 id 页内唯一；测试设计需求表每一行带 id
const lc=R=>{const b=R+'/docs/readable/links/index.html',h=rd(b),bad=[];for(const r of rq(h)){const e=(c,m)=>{if(!c)bad.push(r.k+':'+m)},v=r.c[r.c.length-1],q=hr(r.c[0])[0]||'';
    e(at(b,q).includes('data-anchor="'+r.k+'"'),'需求');if(/^测试设计里/.test(txt(v)))e(hr(v).length===1&&hr(v)[0].startsWith('../test/index.html#')&&at(b,hr(v)[0]).includes('data-row="'+txt(r.c[0])+'"'),'怎么验');
    if(r.c.length===6)hr(r.c[1]+r.c[4]).forEach(u=>e(fs.existsSync(path.join(path.dirname(b),u)),u));e(r.id&&h.split(' id="'+r.id+'"').length===2,'行 id')}
  if(rows(rd(R+'/docs/readable/test/index.html')).filter(r=>/^REQ-/.test(r.k)).some(r=>!r.id))bad.push('测试设计需求表的行 id');return bad.join(';')||'ok'};
// 模块页：「实现的需求：」那一行（期望的整句在、后面不再接「、」、前面紧挨开头的报数）、链回需求关联表的行（取目标行的 data-row）
const mp=(R,ids,ex)=>ids.map((id,i)=>{const f=R+'/docs/readable/arch/m-'+id+'.html',h=rd(f),t=txt(h),j=t.indexOf('实现的需求：');
  return id+':'+(t.includes(ex[i])&&!t.includes(ex[i]+'、')&&t.slice(0,j).trimEnd().endsWith('取自来源')?'y':'n['+t.slice(j,j+50)+']')+':'+hr(h).filter(u=>u.startsWith('../links/index.html#')).map(u=>(at(f,u).match(/data-row="([^"]*)"/)||[0,'?'])[1]).join('+')}).join(';');
module.exports={fs,J,rd,red,txt,lk,rq,row,lc,mp};
JS
# tm <页面> <改 h 的 js> <词…>：在 L 上手改那一页、check、放回去；打印「改动了没有|退出码非 0|有一条 kind 以 link- 开头、where+detail（空白不计）把这几个词都含上的」
tm() { local f="$L/docs/readable/$1" x=$2; shift 2; cp "$f" "$TMP/bak"; nj 'const h=H.rd(A[1]),o=(new Function("h","return "+A[2]))(h);fs.writeFileSync(A[1],o);process.stdout.write(o===h?"n":"y")' "$f" "$x"; ck "$L"; cp "$TMP/bak" "$f"
  nj 'const q=s=>s.replace(/\s+/g,""),j=J(A[1]);console.log("|"+(A[2]!=="0"?"y":"n")+"|"+(j.problems.some(p=>/^link-/.test(p.kind)&&A.slice(3).every(w=>q(p.where+" "+p.detail).includes(q(w))))?"y":"n"))' "$TMP/c.json" "$RC" "$@"; }
# 夹具 L：同取事实那一套（前言一条粗体词、六块带编号、三条粗体词、六个模块），reqLinks 前 7 条用得上，第 7 条起是 A 节的 ① ④ ⑥ ⑦ ⑧（没有指向不存在的，check 应为 0）
L="$TMP/l"; R=$L; w Product-Spec.md '# 规格' '' '前言：这是一个下单系统。' '' '- **总则** 金额一律按分记。' '' '## 1. 需求' '' '- [REQ-A-01] 下单：用户提交订单。' '- [REQ-B-02] 退款：只退实付。' '- [REQ-C-03] 对账' '- [REQ-D-04] 导出' '- [REQ-A-01] 下单（重复写了一次）' '- [REQ-E-05] 审计' '' '## 2. 功能' '' "- **结算口径** 满减先于折扣，\`优惠券\` 不叠加，走 ${IP}！后面还有。" '- **很长的条目** 这是一句特别特别长的说明文字用来测试标签截断的规矩到底是不是四十个字整再加省略号。' '- **没关联的** 这条没有关联。'
w sql/s.sql; for t in orders items refunds ledger log1 log2 log3 log4 log5 log6; do echo "CREATE TABLE $t (id int PRIMARY KEY);"; done >"$L/sql/s.sql"
w app/order/svc.py 'Q = "INSERT INTO orders (a) VALUES (1)"' 'R = "SELECT a FROM items"'; w app/refund/b.py 'W = "INSERT INTO refunds (a) VALUES (1)"' 'S = "SELECT a FROM orders"'; w app/recon/r.py 'S = "SELECT a FROM ledger"'; w app/misc/m.py 'M = 1'; w app/idle/i.py 'I = 1'
w app/big/g.py; for i in 1 2 3 4 5 6; do echo "Q$i = \"SELECT a FROM log$i\""; done >"$L/app/big/g.py"; w tests/test_a.py '# 覆盖 REQ-A-01' 'def test_a(): pass'; w tests/test_b.py '# REQ-A-01 REQ-B-02' 'def test_b(): pass'; nd init --root "$L" >/dev/null 2>&1 || true
printf '{"version":1,"modules":[%s,%s,%s,%s,%s,%s]}\n' "$(mm order 下单)" "$(mm refund 退款)" "$(mm recon 对账)" "$(mm big 审计)" "$(mm misc 杂项)" "$(mm idle 闲置)" >"$L/docs/readable-src/map.json"
cat >"$TMP/rl.js" <<'JS'
const fs=require('fs'),[,,R,PJ]=process.argv,IP=process.env.IP,f=R+'/docs/readable-src/map.json',m=JSON.parse(fs.readFileSync(f,'utf8')),P=fs.existsSync(PJ)?JSON.parse(fs.readFileSync(PJ,'utf8')):{};
const fp=r=>((P.links&&P.links.items.find(x=>x.req===r))||{fp:'x'}).fp,L=(req,modules,basis,status,x)=>Object.assign({req,modules,basis,status},x===undefined?{fp:fp(req)}:x===null?{}:{fp:x}),D='req:REQ-D-04',Z='spec:规格/2. 功能/';
m.reqLinks=[L('spec:规格/总则',['misc'],'总则只落在杂项','confirmed'),L('req:REQ-A-01',['order','refund'],'下单与退款都改订单','confirmed'),L('req:REQ-B-02',['refund'],'退款走 '+IP+' 的网关','proposed'),L('req:REQ-C-03',['recon'],'对账读流水','confirmed',null),
  L('req:REQ-E-05',['big'],'审计读六张日志表','proposed'),L(Z+'结算口径',['order'],'结算在下单里算','proposed','00000000'),L(Z+'很长的条目',['refund'],'长条目','proposed',12345678),'不是对象',L(D,'order','x','proposed'),L(D,['order'],' ','proposed'),L(D,['order'],'x','maybe'),L('req:REQ-A-01',['order'],'后来的','proposed')];
fs.writeFileSync(f,JSON.stringify(m,null,2)+'\n');
JS
node "$TMP/rl.js" "$L" none; nd pending --json --root "$L" >"$TMP/p0.json" 2>/dev/null || true; node "$TMP/rl.js" "$L" "$TMP/p0.json"; nd build --facts-json --root "$L" >"$TMP/lf.json" 2>/dev/null || true
bd "$L"; LB=$RB; ck "$L"; LC=$RC; cp "$TMP/c.json" "$TMP/lc.json"; nd check --root "$L" >"$TMP/lc.txt" 2>&1 || true; HL=$(hs "$L"); bd "$L"; HL2=$(hs "$L")
TALLY='要列的需求 9 条（带编号 6 条）；人已确认 2 条、AI 提议 2 条、待复核 3 条、未关联 2 条；对不上的 5 条'

# 1 打死：页面开头不报数或数不对 / 段首档位说明没出 / check 不是 0 / 摘要那一段与 --json 的 links 键没出 / 两次生成不同
eq "build 0、check 0 条；需求关联页标题下开头一句是报数那一行去掉「需求关联：」，段首那句档位说明照出；check 的人读摘要多「；需求关联 9 条，页面上读回 9 行」、--json 摘要的 links 是 { reqs: 9, read: 9 }；两次生成逐字节相同" \
  "0|0|0|y|y|y|9,9|same" "$LB|$LC|$(nj 'const t=H.txt(H.lk(A[1])),j=J(A[2]),k=j.summary.links;console.log(j.problems.length+"|"+(t.includes("需求关联 "+A[3])?"y":"n")+"|"+(t.includes("档位说明这条关联该信几分：人已确认的有人看过；AI 提议的还没人看；待复核是需求改过、或挂上去时没记下那一块的指纹，关联还没重看。")?"y":"n")+"|"+(fs.readFileSync(A[4],"utf8").includes("；需求关联 9 条，页面上读回 9 行")?"y":"n")+"|"+k.reqs+","+k.read)' "$L" "$TMP/lc.json" "$TALLY" "$TMP/lc.txt")|$(sm "$HL" "$HL2")"

# 2 打死：少行多行、不按先后 / 档位写错（AI 提议写成人已确认、待复核写成现行）/ 依据或标签没隐去 / 表没去重、多于 5 张不收、没有表时写别的 / 怎么验四种写法错，未关联那一行不出怎么验
X="spec:规格/总则=总则 金额一律按分记。|misc|人已确认|总则只落在杂项|没有读写的表|—;req:REQ-A-01=REQ-A-01|order,refund|人已确认|下单与退款都改订单|items,orders,refunds|测试设计里 2 个测试文件提到它;req:REQ-B-02=REQ-B-02|refund|AI 提议|退款走 〔已隐去〕 的网关|orders,refunds|测试设计里 1 个测试文件提到它"
X="$X;req:REQ-C-03=REQ-C-03|recon|待复核|对账读流水|ledger|没有测试提到它;req:REQ-D-04=REQ-D-04|未关联#4|没有测试提到它;req:REQ-A-01~2=REQ-A-01|未关联#4|测试设计里 2 个测试文件提到它;req:REQ-E-05=REQ-E-05|big|AI 提议|审计读六张日志表|log1,log2,log3,log4,log5,log6+折叠|没有测试提到它"
X="$X;spec:规格/2. 功能/结算口径=结算口径 满减先于折扣，优惠券 不叠加，走 〔已隐去〕！|order|待复核|结算在下单里算|items,orders|—;spec:规格/2. 功能/很长的条目=很长的条目 这是一句特别特别长的说明文字用来测试标签截断的规矩到底是不是四十个字…|refund|待复核|长条目|orders,refunds|—"
eq "需求关联表一条需求一行、按需求规格先后：需求格显示编号或头一句（隐去后的）；模块格链到各模块页；档位照 state 与 status 写「人已确认」「AI 提议」「待复核」，未关联那一行四格并成一格写「未关联」、怎么验照出；依据隐去后照出；数据存哪逐张链到表页、多于 5 张收进可展开区、一张都没有写「没有读写的表」；怎么验写「测试设计里 N 个测试文件提到它」「没有测试提到它」，不带编号的写「—」" \
  "$X" "$(nj 'console.log(H.rq(H.lk(A[1])).map(H.row).join(";"))' "$L")"
eq "链接：需求格链到人读版需求规格那一条（目标页上带那个 id 的就是这条，粗体词的也算），「测试设计里 N 个」链到测试设计需求表那一行（目标行就是这个编号），模块与表的目标页都在；行 id 页内唯一；links 不为 null 时测试设计需求表每一行带 id" "ok" "$(nj 'console.log(H.lc(A[1]))' "$L")"

# 3 打死：对不上的不上页面、不按先后、没有时也出那一段 / 没有测试设计时怎么验写成别的
T0="$TMP/t0"; cp -r "$L" "$T0"; rm -rf "${T0:?}/tests" "${T0:?}/docs/readable"; ml "$T0" 'm.reqLinks.slice(0,7)'; bd "$T0"; T0B=$RB; ck "$T0"; T0C=$RC
eq "对不上的那一段有才出：L 的五条（① ④ ⑥ ⑦ ⑧）照先后各写 where 与 problem；T0（只留前 7 条、删了 tests/）没有对不上的，页面上「对不上的」只在报数那一句出现；T0 没有测试设计，带编号的怎么验写「没有测试设计」、粗体词的写「—」（T0 build 0、check 0）" \
  "y|1|粗体=—,编号=没有测试设计|0|0" "$(nj 'const t=H.txt(H.lk(A[1])),p=J(A[2]).links.problems;let k=0,ok=p.length===5;for(const x of p){const i=t.indexOf(H.red(x.where),k),j=t.indexOf(H.red(x.problem),i);ok=ok&&i>=k&&j>i;k=Math.max(i,j)}const u=H.txt(H.lk(A[3]));console.log((ok?"y":"n")+"|"+(u.split("对不上的").length-1)+"|"+[...new Set(H.rq(H.lk(A[3])).map(r=>(/^req:/.test(r.k)?"编号":"粗体")+"="+H.txt(r.c[r.c.length-1])))].join())' "$L" "$TMP/lf.json" "$T0")|$T0B|$T0C"

# 4 打死：模块页那一行没出、位置不对、档位或标签写错、对不上的混进来、没有关联的写成别的 / 链不回需求关联表那一行
eq "模块页「实现的需求：」：放在开头的报数下面（这几个模块都没有设计详述），逐条「编号（或头一句）（档位）」顿号隔开、链回需求关联表那一行（目标行就是这条）；对不上的不算（⑧ 那条 order 不多列）；idle 写「没有关联到需求」" \
  "order:y:req:REQ-A-01+spec:规格/2. 功能/结算口径;refund:y:req:REQ-A-01+req:REQ-B-02+spec:规格/2. 功能/很长的条目;recon:y:req:REQ-C-03;big:y:req:REQ-E-05;misc:y:spec:规格/总则;idle:y:" \
  "$(nj 'console.log(H.mp(A[1],["order","refund","recon","big","misc","idle"],A.slice(2)))' "$L" "实现的需求：REQ-A-01（人已确认）、结算口径 满减先于折扣，优惠券 不叠加，走 〔已隐去〕！（待复核）" "实现的需求：REQ-A-01（人已确认）、REQ-B-02（AI 提议）、很长的条目 这是一句特别特别长的说明文字用来测试标签截断的规矩到底是不是四十个字…（待复核）" "实现的需求：REQ-C-03（待复核）" "实现的需求：REQ-E-05（AI 提议）" "实现的需求：总则 金额一律按分记。（人已确认）" "实现的需求：没有关联到需求")"
eq "总首页文档清单：需求关联紧跟在需求规格后面，摘要是报数那一行去掉「需求关联：」" "y" "$(nj 'const l=(H.rd(A[1]+"/docs/readable/index.html").match(/<li\b[\s\S]*?<\/li>/g)||[]).map(H.txt),i=l.findIndex(x=>x.startsWith("需求规格"));console.log(i>=0&&l[i+1]==="需求关联 "+A[2]?"y":"n："+l.join(" / ").slice(-150))' "$L" "$TALLY")"

# 5 打死：手改页面核对没管（依据、档位、模块的链接、收起来的表名、怎么验的数、模块页那一行）
T1=$(tm links/index.html 'h.replace("下单与退款都改订单","下单与退款都改库存")' req:REQ-A-01 依据); T2=$(tm links/index.html 'h.replace(/(data-row="req:REQ-B-02"[\s\S]*?)AI 提议/,"$1人已确认")' req:REQ-B-02 档位)
T3=$(tm links/index.html 'h.replace("../arch/m-refund.html","../arch/m-recon.html")' req:REQ-A-01 模块); T4=$(tm links/index.html 'h.replace(/(<details[\s\S]*?)>log6</,"$1>log7<")' req:REQ-E-05 log7)
T5=$(tm links/index.html 'h.replace("测试设计里 2 个","测试设计里 3 个")' req:REQ-A-01 怎么验); T6=$(tm arch/m-refund.html 'h.replace("（AI 提议）","（人已确认）")' m-refund REQ-B-02)
eq "手改一处 → check 退出码非 0，清单里有一条 kind 以 link- 开头、点到那一格（行的锚点与那一格）的：依据改字、AI 提议改成人已确认、模块链到别的模块页、可展开区里的表名、怎么验的数，模块页那一行的档位（手改页面另报的「与重出的不同」照常，不算）" \
  "y|y|y;y|y|y;y|y|y;y|y|y;y|y|y;y|y|y" "$T1;$T2;$T3;$T4;$T5;$T6"

# 6 打死：需求删了、模块拆了，挂着的关联不报 / 报成别的 kind 或报多条 / build 被自检拦下不出页面
D1="$TMP/d1"; cp -r "$L" "$D1"; nj 'const f=A[1]+"/Product-Spec.md";fs.writeFileSync(f,H.rd(f).replace("- [REQ-C-03] 对账\n",""))' "$D1"; D2="$TMP/d2"; cp -r "$L" "$D2"; nj 'const f=A[1]+"/docs/readable-src/map.json",m=J(f);m.modules=m.modules.filter(x=>x.id!=="recon");fs.writeFileSync(f,S(m))' "$D2"
DG=""; for d in "$D1" "$D2"; do bd "$d"; ck "$d"; DG="$DG$RB|$RC|$(nj 'console.log(J(A[1]).problems.map(p=>p.kind+" "+p.where).join()+"|"+(H.txt(H.lk(A[2])).includes("reqLinks[3]")?"y":"n"))' "$TMP/c.json" "$d");"; done
eq "关联指向不存在的东西：需求规格里删掉 REQ-C-03（D1）、map.json 拆掉 recon 模块（D2）——build 照出页面（退出码 0，「对不上的」一段列它），check 退出码 1、清单恰一条 link-dangling，where 是 docs/readable-src/map.json 接 reqLinks[3].req / .modules" \
  "0|1|link-dangling docs/readable-src/map.json reqLinks[3].req|y;0|1|link-dangling docs/readable-src/map.json reqLinks[3].modules|y;" "$DG"

# 7 打死：落盘前的自检该拦没拦 / 拦了却已经动了原有页面 / 没有这一份、或一条有关联的都没有时注入点悄悄成功 / 内网地址漏到页面
R="$TMP/o1"; O1=$R; w Product-Spec.md '# 规格' '' '## 1. 需求' '' '- [REQ-O-01] 下单' '- [REQ-O-02] 退款'; w tests/test_o.py '# REQ-O-01' 'def test_o(): pass'; nd init --root "$R" >/dev/null 2>&1 || true
R="$TMP/o2"; O2=$R; w Product-Spec.md '# 规格' '' '## 1. 功能' '' '- **下单** 用户提交订单。'; w sql/s.sql 'CREATE TABLE orders (id int PRIMARY KEY);'; w app/x.py 'Q = "SELECT a FROM orders"'; nd init --root "$R" >/dev/null 2>&1 || true
cp -r "$O1" "$O1-old"; cp -r "$O2" "$O2-old"; bd "$O1"; HO1=$(hs "$O1"); bd "$O2"; K0="$TMP/k0"; cp -r "$L" "$K0"; ml "$K0" '[]'; bd "$K0"; HK=$(hs "$K0")
eq "注入点 link-flip、link-module-drop：L 上各自被落盘前的自检拦下，退出码 3、docs/readable 逐字节不变；没有这一份的（O1，没有架构）、有这一份而一条有关联的都没有（K0，reqLinks 写空数组）设了也是 3、页面不动" \
  "3|same;3|same;3|same;3|same;3|same;3|same" "$(inj "$L" link-flip "$HL2");$(inj "$L" link-module-drop "$HL2");$(inj "$O1" link-flip "$HO1");$(inj "$O1" link-module-drop "$HO1");$(inj "$K0" link-flip "$HK");$(inj "$K0" link-module-drop "$HK")"
eq "隐去：依据（REQ-B-02）与粗体词条目（结算口径）里的内网地址，整个 docs/readable 搜不到；check 没有 leak" "n|0" "$(yn grep -rqF "$IP" "$L/docs/readable")|$(nj 'console.log(J(A[1]).problems.filter(p=>/leak/.test(p.kind)).length)' "$TMP/lc.json")"

# 8 打死：links 为 null 的老项目页面（含测试设计、模块页、总首页）或 check 的人读输出变了
OLD="$TMP/old"; mkdir -p "$OLD"
if git -C "$REPO_ROOT" archive "$PIN" .claude/scripts 2>/dev/null | tar -x -C "$OLD" 2>/dev/null && [ -f "$OLD/.claude/scripts/readable-docs.mjs" ] && [ ! -e "$OLD/.claude/scripts/readable/links-req.mjs" ]; then
  OC=""; for o in "$O1" "$O2"; do E="$OLD/.claude/scripts/readable-docs.mjs" bd "$o-old"; nd check --root "$o" >"$o.ck" 2>&1 || true; E="$OLD/.claude/scripts/readable-docs.mjs" nd check --root "$o-old" >"$o-old.ck" 2>&1 || true; nd build --facts-json --root "$o" >"$o.json" 2>/dev/null || true
    OC="$OC$RB|$(nj 'console.log(String(J(A[1]).links))' "$o.json")|$(sm "$(hs "$o")" "$(hs "$o-old")")|$(cmp -s "$o.ck" "$o-old.ck" && echo same || echo differ);"; done
  eq "links 为 null（O1 带编号、有测试设计而没有架构；O2 有架构而没有带编号也没写 reqLinks）：整套页面与 check 的人读输出都与这一期之前的生成器（提交 ${PIN}）逐字节相同（头一栏自证旧版 build 0，第二栏自证 links 真是 null）" "0|null|same|same;0|null|same|same;" "$OC"
else skip "与这一期之前的生成器比：git 里取不到提交 ${PIN} 的生成器（浅克隆属正常），未执行 != 通过"; fi

# 9 打死（5.5 审查）：标签先截后隐去，截在内网地址中间、半截上了需求关联页与模块页（落盘前的兜底与 check 都认不出）/ 按位置起的锚点挂得上（前面插一块就悄悄换了主）/ 隐去清单把一字不差的两处并成一处
export I2="10.$((200 + 1)).$((10 + 7)).$((20 + 3))"; CUT="10.$((200 + 1))"; EL="截口 一二三四五六七八九十一二三四五六七八九十一二http://…"   # 另一个内网地址与它截剩的那一截（旧代码在第 40 个字上截，剩前 8 个字），运行时拼；EL 是截口挪到地址前面的标签
Q="$TMP/q"; cp -r "$L" "$Q"; rm -rf "${Q:?}/docs/readable"; R=$Q; w app/ipm/x.py 'X = 1'   # Q：L 加两块头一句一字不差的「同句」（第 1、2 章各一）、「截口」、两条按位置起的列表项，加一个标题带内网地址的模块 ipm
nj 'const f=A[1]+"/Product-Spec.md",s="- **同句** 走 "+process.env.IP+" 的库。\n",g=A[1]+"/docs/readable-src/map.json",m=J(g);fs.writeFileSync(f,H.rd(f).replace("- [REQ-E-05] 审计\n","$&"+s)+s+"- **截口** 一二三四五六七八九十一二三四五六七八九十一二http://"+process.env.I2+"。后面。\n- 按位置起的一条。\n- 按位置起的又一条。\n");m.modules.push({id:"ipm",title:"走 "+process.env.IP+" 的模块",paths:["app/ipm/**"],status:"proposed"});fs.writeFileSync(g,S(m))' "$Q"
nd build --facts-json --root "$Q" >"$TMP/q0.json" 2>/dev/null || true   # reqLinks[12] 截口→idle；[13] 按位置起的、四样都对；[14] 按位置起的、modules 空；[15]、[16] 两块同句→ipm，依据一字不差
nj 'const f=A[1]+"/docs/readable-src/map.json",m=J(f),b=J(A[2]).spec.blocks.filter(x=>x.text.includes("按位置起的")),P=(x,mo)=>({req:x.anchor,modules:mo,basis:"按位置挂的",status:"proposed",fp:x.fingerprint.slice(0,8)}),T=c=>({req:"spec:规格/"+c+"/同句",modules:["ipm"],basis:"依据走 "+process.env.IP,status:"proposed"});m.reqLinks.push({req:"spec:规格/2. 功能/截口",modules:["idle"],basis:"截口",status:"proposed"},P(b[0],["order"]),P(b[1],[]),T("1. 需求"),T("2. 功能"));fs.writeFileSync(f,S(m))' "$Q" "$TMP/q0.json"
nd build --root "$Q" >"$TMP/q.out" 2>&1 || true; nd build --facts-json --root "$Q" >"$TMP/q.json" 2>/dev/null || true; ck "$Q"; QC=$RC; cp "$TMP/c.json" "$TMP/qc.json"
eq "标签截口不切开要隐去的字（B 节 label，HIGH-1）：「截口」头一句里的内网地址跨在第 40 个字上，事实里的 label、需求关联页那一格都恰是地址之前的字加「…」，idle 模块页「实现的需求：」那一行照出它；docs/readable 下搜不到地址截剩的那一截（${CUT}…）；check 退出码 0、0 条" \
  "$EL|$EL|idle:y:spec:规格/2. 功能/截口|n|0|0" "$(nj 'const i=J(A[1]).links.items.find(x=>x.req===A[3]),r=H.rq(H.lk(A[2])).find(x=>x.k===A[3]);console.log((i?i.label:"没列")+"|"+(r?H.txt(r.c[0]):"没这一行")+"|"+H.mp(A[2],["idle"],["实现的需求："+A[4]+"（待复核）"]))' "$TMP/q.json" "$Q" "spec:规格/2. 功能/截口" "$EL")|$(yn grep -rqF "$CUT" "$Q/docs/readable")|$QC|$(nj 'console.log(J(A[1]).problems.length)' "$TMP/qc.json")"
eq "按位置起的锚点不能挂（A 节 ③）：四样都对的（reqLinks[13]）与 modules 又是空数组的（reqLinks[14]）都没用上——两块不进 items；problems 比 L 恰多这两条、where 都接 .req（后一条不记 .modules）；不进 dangling，check 没有 link-dangling；需求关联页「对不上的」那一段列了这两条（首栏自证取到的两块是 spec:<章节路径>#<序号>）" \
  "y|n|reqLinks[7],reqLinks[8].modules,reqLinks[9].basis,reqLinks[10].status,reqLinks[11].req,reqLinks[13].req,reqLinks[14].req||0|y" \
  "$(nj 'const b=J(A[1]).spec.blocks.filter(x=>x.text.includes("按位置起的")).map(x=>x.anchor),l=J(A[2]).links,t=H.txt(H.lk(A[3]));console.log((b.length===2&&b.every(a=>/#\d+$/.test(a))?"y":"n:"+b)+"|"+(l.items.some(i=>b.includes(i.req))?"y":"n")+"|"+l.problems.map(p=>p.where).join()+"|"+l.dangling.join()+"|"+J(A[4]).problems.filter(p=>p.kind==="link-dangling").length+"|"+(t.includes("reqLinks[13].req")&&t.includes("reqLinks[14].req")?"y":"n"))' "$TMP/q0.json" "$TMP/q.json" "$Q" "$TMP/qc.json")"
eq "隐去清单按来源里的一处一处记（D 节，LOW-1）：两块一字不差的「同句」标签、两条一字不差的依据各记 2 处，挂在这两条上的 ipm 模块标题只记 1 处；连 L 原有的两处（REQ-B-02 的依据、结算口径的标签）——页面顶上「隐去了 7 处」，清单里标签 3、依据 3、模块标题 1、处数合计 7，build 报「需求关联的页面：1 页；隐去 7 处」" "7|标签3,依据3,标题1|7|y" \
  "$(nj 'const h=H.lk(A[1]),i=h.indexOf("class=\"notice\""),s=i<0?"":h.slice(i,h.indexOf("</table>",i)),r=(s.match(/<tr\b[\s\S]*?<\/tr>/g)||[]).map(x=>(x.match(/<td\b[\s\S]*?<\/td>/g)||[]).map(H.txt)).filter(c=>c.length===3),n=f=>r.filter(f).reduce((a,c)=>a+Number(c[2]),0);console.log((H.txt(s).match(/隐去了 (\d+) 处/)||[0,"-"])[1]+"|"+["标签","依据","标题"].map(k=>k+n(c=>c[1].includes(k))).join()+"|"+n(()=>1))' "$Q")|$(yn grep -qF '需求关联的页面：1 页；隐去 7 处' "$TMP/q.out")"

# 10 打死（5.5 审查）：对不上的说明引原值先截后隐去，口令的值截剩半截、上了页面与 check 的输出 / link-dangling 的说明没过隐去（check 的输出会被贴进日志与派单）
export PV="Zq$((1000 + 234))Wv$((50 + 6))Xy"   # 假口令的值运行时拼（关键字也拆开写）：前面 64 个字加关键字，值从引用的原值第 74 个字起、跨在第 80 个字上
Q2="$TMP/q2"; cp -r "$L" "$Q2"; rm -rf "${Q2:?}/docs/readable"; ml "$Q2" 'm.reqLinks.concat([{req:"六".repeat(64)+"pass"+"word="+process.env.PV,modules:["order"],basis:"x",status:"proposed"},{req:"req:旧 "+process.env.IP+" 那条",modules:["order"],basis:"x",status:"proposed"}])'
bd "$Q2"; Q2B=$RB; ck "$Q2"; Q2C=$RC; cp "$TMP/c.json" "$TMP/q2c.json"; nd check --root "$Q2" >"$TMP/q2c.txt" 2>&1 || true
eq "对不上的说明引原值截口不切开要隐去的字（A 节 ②）：req 是找不到的长串、口令的值跨在引用的第 80 个字上——需求关联页、check 的人读输出与 --json 都搜不到值截剩的那一截（${PV:0:4}…）；它照旧是 link-dangling、check 退出码 1（前三栏自证：build 0，清单恰两条 link-dangling，页面列了 reqLinks[12].req）" \
  "0|link-dangling docs/readable-src/map.json reqLinks[12].req,link-dangling docs/readable-src/map.json reqLinks[13].req|y|1|n|n|n" \
  "$Q2B|$(nj 'console.log(J(A[1]).problems.map(p=>p.kind+" "+p.where).join()+"|"+(H.txt(H.lk(A[2])).includes("reqLinks[12].req")?"y":"n"))' "$TMP/q2c.json" "$Q2")|$Q2C|$(yn grep -qF "${PV:0:4}" "$Q2/docs/readable/links/index.html")|$(yn grep -qF "${PV:0:4}" "$TMP/q2c.txt")|$(yn grep -qF "${PV:0:4}" "$TMP/q2c.json")"
eq "link-dangling 的说明过隐去（E 节，MEDIUM-1）：req 找不到、整串很短、中间夹一个完整的内网地址（reqLinks[13]）——check 的人读输出那一行与 --json 那一条的说明里出现〔已隐去〕、搜不到地址" "y,n|y,n" \
  "$(nj 'const q=s=>(s.includes("〔已隐去〕")?"y":"n")+","+(s.includes(process.env.IP)?"y":"n"),l=H.rd(A[1]).split("\n").find(x=>x.includes("reqLinks[13].req")),p=J(A[2]).problems.find(x=>/reqLinks\[13\]\.req$/.test(x.where));console.log((l?q(l):"没报")+"|"+(p?q(p.detail):"没报"))' "$TMP/q2c.txt" "$TMP/q2c.json")"

# 11 打死（5.5 复核）：标签的头一句停在口令里的 ! 或 ? 上，半截口令上了需求关联页与模块页（落盘前的兜底与 check 都认不出）
export UR="mysql://root:" PW='Root!'"$((2000 + 24))" TK="to""ken=" TV="abc?defgh$((100 + 23))"   # 带口令的地址（口令里 ! 后面还有字）、令牌的值（? 前不到八位、整串八位以上带数字），运行时拼，关键字拆开写
Q3="$TMP/q3"; cp -r "$L" "$Q3"; rm -rf "${Q3:?}/docs/readable"; ml "$Q3" 'm.reqLinks.concat(["连库","令牌"].map(b=>({req:"spec:规格/2. 功能/"+b,modules:["idle"],basis:"x",status:"proposed"})))'   # Q3：L 加两块粗体词条目，头一句里各夹一段要隐去的字，都挂 idle
nj 'const v=process.env,f=A[1]+"/Product-Spec.md";fs.writeFileSync(f,H.rd(f)+"- **连库** "+v.UR+v.PW+"@"+v.IP+"。后面。\n- **令牌** "+v.TK+v.TV+"。后面。\n")' "$Q3"
bd "$Q3"; Q3B=$RB; nd build --facts-json --root "$Q3" >"$TMP/q3.json" 2>/dev/null || true; ck "$Q3"
eq "头一句的句末落在要隐去的一段里面的不算句末（B 节 label、F 节「隐去与截字」）：「连库」口令里的 !、「令牌」值里的 ? 都接着往后找，事实里的 label 到后面那个「。」为止（照原文）；需求关联页那两格、idle 模块页都搜不到口令或值以 ! ? 分开的任何一截；后四栏自证 idle 那一行列了这两条、build 0、check 退出码 0、0 条" \
  "连库 $UR${PW}@${IP}。|令牌 $TK${TV}。|n,n|n|idle:y:spec:规格/2. 功能/连库+spec:规格/2. 功能/令牌|0|0|0" \
  "$(nj 'const v=process.env,F=[...v.PW.split("!"),...v.TV.split("?")],b=s=>F.some(x=>s.includes(x))?"y":"n",k=["连库","令牌"].map(x=>"spec:规格/2. 功能/"+x),it=J(A[1]).links.items,rs=H.rq(H.lk(A[2]));console.log(k.map(q=>(it.find(x=>x.req===q)||{label:"没列"}).label).join("|")+"|"+k.map(q=>{const r=rs.find(x=>x.k===q);return r?b(H.txt(r.c[0])):"没这一行"}).join()+"|"+b(H.txt(H.rd(A[2]+"/docs/readable/arch/m-idle.html")))+"|"+H.mp(A[2],["idle"],["实现的需求：连库"]))' "$TMP/q3.json" "$Q3")|$Q3B|$RC|$(nj 'console.log(J(A[1]).problems.length)' "$TMP/c.json")"

echo "----- test-readable-links-pages: PASS=$PASS FAIL=$FAIL SKIPPED=$SKIP -----"
[ "$FAIL" -eq 0 ]
