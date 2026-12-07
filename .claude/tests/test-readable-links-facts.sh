#!/usr/bin/env bash
# risk: high
# test-readable-links-facts.sh — 人读文档 · 需求关联的项目判断、取事实、报数与待办黑盒回归（docs/readable-spec/phase5-links-contract.md A、B、C 节与 F 节「取事实」；页面与核对归 test-readable-links-pages.sh）。
# 断言只从契约推：事实取 build --facts-json（报数在 stderr），待办取 pending --json 与人读的 pending；期望照夹具手数，fp 照 A 节的路子从 pending --json 照抄（先挂一个对不上的，再抄它给的）。
# 夹具全是合成项目（下单 / 退款 / 对账），mktemp -d + init + --root；不出页面、不跑 check（页面与核对另成一套）；内网地址运行时拼，测试文件里不出现字面量。
set -eu
REPO_ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ENGINE="${1:-$REPO_ROOT/.claude/scripts/readable-docs.mjs}"
echo "===== test-readable-links-facts ====="
if ! command -v node >/dev/null 2>&1; then echo "SKIPPED: 无 node，未执行 != 通过。"; exit 0; fi
[ -f "$ENGINE" ] || { echo "  [FAIL] 缺被测脚本：$ENGINE" >&2; exit 1; }
TMP=$(mktemp -d); trap 'rm -rf "${TMP:?}"' EXIT
PASS=0; FAIL=0; SKIP=0; export IP="10.0.0.$((4 + 1))"   # 内网地址运行时拼（免得密钥闸拦），放进依据、需求原文、文件头说明，测隐去
eq() { if [ "$2" = "$3" ]; then PASS=$((PASS + 1)); printf '  [PASS] %s\n' "$1"; else FAIL=$((FAIL + 1)); printf '  [FAIL] %s\n' "$1"; fi; printf '         EXPECT %s\n         GOT    %s\n' "$2" "$3"; }
nd() { env -u CLAUDE_PROJECT_DIR node "$ENGINE" "$@"; }
fj() { nd build --facts-json --root "$1" >"$2" 2>"$2.err" || true; }
pj() { nd pending --json --root "$1" >"$2" 2>/dev/null || true; }
nj() { node -e "const fs=require('fs'),J=f=>JSON.parse(fs.readFileSync(f,'utf8')),S=JSON.stringify,A=process.argv,IP=process.env.IP,red=s=>String(s).split(IP).join('〔已隐去〕');try{$1}catch(e){console.log('THROW '+String(e.message).slice(0,120))}" "${@:2}"; }
w() { mkdir -p "$(dirname "$R/$1")"; local f=$1; shift; printf '%s\n' "$@" >"$R/$f"; }
ml() { nj 'const f=A[1]+"/docs/readable-src/map.json",m=fs.existsSync(f)?J(f):{version:1};m.reqLinks=JSON.parse(A[2]);fs.writeFileSync(f,S(m))' "$1" "$2"; }   # ml <项目根> <reqLinks 的 JSON>
cf() { nj 'const f=A[1]+"/docs/readable-src/config.json",c=J(f);c[A[2]]=JSON.parse(A[3]);fs.writeFileSync(f,S(c))' "$1" "$2" "$3"; }   # cf <项目根> <配置的键> <值的 JSON>
mm() { printf '{"id":"%s","title":"%s","paths":["app/%s/**"],"status":"proposed"}' "$1" "$2" "$1"; }
# 夹具 L：前言一条粗体词，第 1 章六块带编号（REQ-A-01 写了两次），第 2 章三条粗体词；六个模块，big 读六张表，misc、idle 不读表；两个测试文件提到 REQ-A-01、一个提到 REQ-B-02
L="$TMP/l"; R=$L; LONG=$(printf '第%s段说明文字。' $(seq 1 40))
w Product-Spec.md '# 规格' '' '前言：这是一个下单系统。' '' '- **总则** 金额一律按分记。' '' '## 1. 需求' '' '- [REQ-A-01] 下单：用户提交订单。' '- [REQ-B-02] 退款：只退实付。' '- [REQ-C-03] 对账' "- [REQ-D-04] 导出：连 ${IP} 的报表库，${LONG}" '- [REQ-A-01] 下单（重复写了一次）' '- [REQ-E-05] 审计' '' '## 2. 功能' '' "- **结算口径** 满减先于折扣，\`优惠券\` 不叠加，走 ${IP}！后面还有。" '- **很长的条目** 这是一句特别特别长的说明文字用来测试标签截断的规矩到底是不是四十个字整再加省略号。' '- **没关联的** 这条没有关联。'
w sql/s.sql; for t in orders items refunds ledger log1 log2 log3 log4 log5 log6; do echo "CREATE TABLE $t (id int PRIMARY KEY);"; done >"$L/sql/s.sql"
w app/order/svc.py 'Q = "INSERT INTO orders (a) VALUES (1)"' 'R = "SELECT a FROM items"'; w app/refund/a.py 'A = 1'; w app/refund/b.py "\"\"\"退款入口，走 ${IP}。第二句。\"\"\"" 'W = "INSERT INTO refunds (a) VALUES (1)"' 'S = "SELECT a FROM orders"'
w app/refund/c.py '"""第三个文件。"""'; w app/recon/r.py 'S = "SELECT a FROM ledger"'; w app/misc/m.py 'M = 1'; w app/idle/i.py 'I = 1'; w app/big/g.py; for i in 1 2 3 4 5 6; do echo "Q$i = \"SELECT a FROM log$i\""; done >"$L/app/big/g.py"
w tests/test_a.py '# 覆盖 REQ-A-01' 'def test_a(): pass'; w tests/test_b.py '# REQ-A-01 REQ-B-02' 'def test_b(): pass'; nd init --root "$L" >/dev/null 2>&1 || true
printf '{"version":1,"modules":[%s,%s,%s,%s,%s,%s]}\n' "$(mm order 下单)" "$(mm refund 退款)" "$(mm recon 对账)" "$(mm big 审计)" "$(mm misc 杂项)" "$(mm idle 闲置)" >"$L/docs/readable-src/map.json"
printf '## module:order\n订单模块管下单。另一句。\n' | nd note put --root "$L" >/dev/null 2>&1 || true
cat >"$TMP/rl.js" <<'JS'
// rl.js <项目根> <pending --json 的输出>：写 reqLinks，fp 照抄 pending --json 列出的（没列的写 x）；第 7 条起每条一种对不上（A 节 ① ② ④～⑧，② 另有一例 req 不是字符串；③ 按位置起的锚点在 test-readable-links-pages.sh 第 9 条）
const fs=require('fs'),[,,R,PJ]=process.argv,IP=process.env.IP,f=R+'/docs/readable-src/map.json',m=JSON.parse(fs.readFileSync(f,'utf8')),P=fs.existsSync(PJ)?JSON.parse(fs.readFileSync(PJ,'utf8')):{};
const fp=r=>((P.links&&P.links.items.find(x=>x.req===r))||{fp:'x'}).fp,L=(req,modules,basis,status,x)=>Object.assign({req,modules,basis,status},x===undefined?{fp:fp(req)}:x===null?{}:{fp:x}),D='req:REQ-D-04',Z='spec:规格/2. 功能/';
m.reqLinks=[L('spec:规格/总则',['misc'],'总则只落在杂项','confirmed'),L('req:REQ-A-01',['order','refund'],'下单与退款都改订单','confirmed'),L('req:REQ-B-02',['refund'],'退款走 '+IP+' 的网关','proposed'),
  L('req:REQ-C-03',['recon'],'对账读流水','confirmed',null),L('req:REQ-E-05',['big'],'审计读六张日志表','proposed'),L(Z+'结算口径',['order'],'结算在下单里算','proposed','00000000'),L(Z+'很长的条目',['refund'],'长条目','proposed',12345678),
  '不是对象',{req:'req:REQ-NOPE-09',modules:[],status:'proposed'},L(D,'order','x','proposed'),L(D,['order','zzz','yyy'],'x','proposed'),L(D,['order'],'  \t ','proposed'),L(D,['order'],'x','maybe'),L('req:REQ-A-01',['recon'],'后来的','proposed'),L(42,['order'],'x','proposed')];
fs.writeFileSync(f,JSON.stringify(m,null,2)+'\n');
JS
node "$TMP/rl.js" "$L" none; pj "$L" "$TMP/p0.json"; node "$TMP/rl.js" "$L" "$TMP/p0.json"; F="$TMP/l.json"; fj "$L" "$F"; pj "$L" "$TMP/p.json"

# 1 打死：粗体词的锚点挂不上 / 粗体词没关联的也列 / 带编号没关联的不列 / 不按需求规格先后 / 标签没去行内记号、没在「！」收、超长不截或截了不加「…」/ ~2 没去掉 / 前言不是 0 章
eq "要列的：带编号的全列（写了两次的第二块 req:REQ-A-01~2 也列，标签去掉 ~2），粗体词的只列挂上了的（「没关联的」不列）；按需求规格先后；粗体词的标签是去掉行内记号的头一句（到「！」连它），超过 40 个字截到 40 个字加「…」；章号：前言 0、二级标题从 1 数" \
  "spec:规格/总则=总则 金额一律按分记。@0;req:REQ-A-01=REQ-A-01@1;req:REQ-B-02=REQ-B-02@1;req:REQ-C-03=REQ-C-03@1;req:REQ-D-04=REQ-D-04@1;req:REQ-A-01~2=REQ-A-01@1;req:REQ-E-05=REQ-E-05@1;spec:规格/2. 功能/结算口径=结算口径 满减先于折扣，优惠券 不叠加，走 ${IP}！@2;spec:规格/2. 功能/很长的条目=很长的条目 这是一句特别特别长的说明文字用来测试标签截断的规矩到底是不是四十个字…@2" \
  "$(nj 'console.log(J(A[1]).links.items.map(i=>i.req+"="+i.label+"@"+i.chapter).join(";"))' "$F")"

# 2 打死：fp 相同不算现行 / 不同、没写、不是字符串的算成现行（待复核的当人看过）/ 待复核的被删 / 对不上的那条算有关联 / 后来的那条盖掉先用上的 / 未关联的 modules 不是空数组
eq "档位：fp 与 pending --json 给的相同为 current，不同（00000000）、没写、不是字符串（数 12345678）为 review，review 的照列、modules 与 basis 照出；REQ-D-04 挂的四条全对不上，算 unlinked（modules 空数组、basis 与 status 为 null）；REQ-A-01 后来那条（⑧）不算，照先用上的" \
  "current/confirmed/[\"misc\"]/总则只落在杂项;current/confirmed/[\"order\",\"refund\"]/下单与退款都改订单;current/proposed/[\"refund\"]/退款走 ${IP} 的网关;review/confirmed/[\"recon\"]/对账读流水;unlinked/null/[]/null;unlinked/null/[]/null;current/proposed/[\"big\"]/审计读六张日志表;review/proposed/[\"order\"]/结算在下单里算;review/proposed/[\"refund\"]/长条目" \
  "$(nj 'console.log(J(A[1]).links.items.map(i=>[i.state,i.status,S(i.modules),i.basis].map(String).join("/")).join(";"))' "$F")"

# 3 打死：七种对不上（③ 另在 test-readable-links-pages.sh 第 9 条）漏报或多报 / 一条记了几处 / where 写法不对 / ⑤ 没点名第一个找不到的 / dangling 混进别种或不按先后
eq "对不上的：① ② ④～⑧ 各记一条、② 另有 req 不是字符串的一例，一条只记第一处（REQ-NOPE-09 那条 modules 也空、也没写 basis，只记 .req）；where 是 reqLinks[序号] 接 .字段名（① 不接）；⑤ 点名第一个找不到的 zzz；每条都写了 problem；dangling 只含 ② 与 ⑤ 的 where，按出现先后" \
  "reqLinks[7],reqLinks[8].req,reqLinks[9].modules,reqLinks[10].modules,reqLinks[11].basis,reqLinks[12].status,reqLinks[13].req,reqLinks[14].req|y|reqLinks[8].req,reqLinks[10].modules,reqLinks[14].req" \
  "$(nj 'const l=J(A[1]).links,p=l.problems;console.log(p.map(x=>x.where).join()+"|"+(p[3].problem.includes("zzz")&&p.every(x=>typeof x.problem=="string"&&x.problem.trim())?"y":"n")+"|"+l.dangling.join())' "$F")"

# 4 打死：tables 没去重、没排、没关联的不是空数组 / tests 数错、粗体词的不是 null、没有测试设计时不是 null
T0="$TMP/t0"; cp -r "$L" "$T0"; rm -rf "${T0:?}/tests"; fj "$T0" "$TMP/t0.json"
eq "派生的数：tables 是这些模块读写的表，去重、排序（REQ-A-01 的 order、refund 都碰 orders），没关联的与模块不读写表的是空数组；tests 是提到这个编号的测试文件个数（~2 那块同编号，也是 2），粗体词的恒为 null；删掉 tests/、没有测试设计时全是 null" \
  ":null;items+orders+refunds:2;orders+refunds:1;ledger:0;:0;:2;log1+log2+log3+log4+log5+log6:0;items+orders:null;orders+refunds:null#null" \
  "$(nj 'const t=f=>J(f).links.items;console.log(t(A[1]).map(i=>(Array.isArray(i.tables)?i.tables.join("+"):"非数组")+":"+i.tests).join(";")+"#"+[...new Set(t(A[2]).map(i=>String(i.tests)))].join())' "$F" "$TMP/t0.json")"

# 5 打死：模块的 reqs 漏了、混进对不上的、不按需求规格先后、键不对、没关联的模块没有这个键
eq "模块的 reqs：每条恰是 { req, label, status, state }，label 与 items 里的相同；按需求规格先后；对不上的（⑧ 那条 recon）不算；idle 没有关联，是空数组" \
  "order=req:REQ-A-01/confirmed/current+spec:规格/2. 功能/结算口径/proposed/review;refund=req:REQ-A-01/confirmed/current+req:REQ-B-02/proposed/current+spec:规格/2. 功能/很长的条目/proposed/review;recon=req:REQ-C-03/confirmed/review;big=req:REQ-E-05/proposed/current;misc=spec:规格/总则/confirmed/current;idle=" \
  "$(nj 'const f=J(A[1]),L=new Map(f.links.items.map(i=>[i.req,i.label]));console.log(f.arch.modules.map(m=>m.id+"="+m.reqs.map(r=>(S(Object.keys(r).sort())==S(["label","req","state","status"])&&r.label===L.get(r.req)?"":"键或标签不对 ")+[r.req,r.status,r.state].join("/")).join("+")).join(";"))' "$F")"

# 6 打死：报数那一行几个数对不上 / 人已确认、AI 提议没按 current 数（confirmed 而待复核的算进人已确认）
eq "报数那一行：要列 9 条（带编号 6 条）；人已确认 2（总则、REQ-A-01；REQ-C-03 写了 confirmed 但待复核，不算）、AI 提议 2、待复核 3、未关联 2，2+2+3+2=9；对不上的 8 条" \
  "需求关联：要列的需求 9 条（带编号 6 条）；人已确认 2 条、AI 提议 2 条、待复核 3 条、未关联 2 条；对不上的 8 条" "$(l=$(grep -a '需求关联：' "$F.err" | head -1); echo "${l#*: }")"

# 7 打死：pending --json 漏列或多列（现行的、粗体词没关联的列了）/ 不按先后 / text 没隐去、没截、先截后隐去 / fp 不是现在的指纹 / lead 取错、没隐去 / summary 没有 links 或数错 / 超 4KB
eq "pending --json 的 links.items：待复核与未关联的带编号需求，按需求规格先后，键恰是 req、state、chapter、text、fp；text 是块原文先隐去再截到 300 个字，fp 是这一块现在指纹的前 8 位；summary.links 是 5" \
  "req:REQ-C-03/review/1;req:REQ-D-04/unlinked/1;req:REQ-A-01~2/unlinked/1;spec:规格/2. 功能/结算口径/review/2;spec:规格/2. 功能/很长的条目/review/2|ok|5" \
  "$(nj 'const p=J(A[1]),B=new Map(J(A[2]).spec.blocks.map(b=>[b.anchor,b])),it=p.links.items;console.log(it.map(i=>[i.req,i.state,i.chapter].join("/")).join(";")+"|"+(it.filter(i=>S(Object.keys(i).sort())!==S(["chapter","fp","req","state","text"])||i.text!==red(B.get(i.req).text).slice(0,300)||i.fp!==B.get(i.req).fingerprint.slice(0,8)).map(i=>i.req).join()||"ok")+"|"+p.summary.links)' "$TMP/p.json" "$F")"
eq "pending --json 的 links.modules：架构的全部模块各一项、键恰是 id、title、lead；lead 有模块说明的取说明头一句（order），没有的取按路径排第一个带文件头说明的文件的头一句（refund 取 b.py 的、隐去），都没有为 null；每一项 4KB 以内；整份里搜不到内网地址" \
  "order/下单/订单模块管下单。;refund/退款/退款入口，走 〔已隐去〕。;recon/对账/null;big/审计/null;misc/杂项/null;idle/闲置/null|y|n" \
  "$(nj 'const p=J(A[1]),l=p.links;console.log(l.modules.map(m=>(S(Object.keys(m).sort())==S(["id","lead","title"])?"":"键不对 ")+[m.id,m.title,m.lead].map(String).join("/")).join(";")+"|"+(l.items.concat(l.modules).every(x=>Buffer.byteLength(S(x))<=4096)?"y":"n")+"|"+(S(p).includes(IP)?"y":"n"))' "$TMP/p.json")"

# 8 打死：人读的 pending 不列、行的写法不对、放在导读前面
nd pending --root "$L" >"$TMP/ph.txt" 2>&1 || true
eq "人读的 pending：接在各段导读（doc:…）后面，先一行「需求关联要看的：未关联 2 条、待复核 3 条」，再一条一行「锚点、两个空格、未关联或待复核」（现行的、粗体词没关联的不列）" \
  "需求关联要看的：未关联 2 条、待复核 3 条|req:REQ-C-03  待复核|req:REQ-D-04  未关联|req:REQ-A-01~2  未关联|spec:规格/2. 功能/结算口径  待复核|spec:规格/2. 功能/很长的条目  待复核|导读在前" \
  "$(nj 'const t=fs.readFileSync(A[1],"utf8").split("\n").map(x=>x.trim()),i=t.findIndex(x=>x.startsWith("需求关联要看的")),d=t.map((x,j)=>/^doc:/.test(x)?j:-1).filter(j=>j>=0);console.log(t.slice(i,i+6).join("|")+"|"+(i>=0&&d.length&&d.every(j=>j<i)?"导读在前":"位置不对"))' "$TMP/ph.txt")"

# 9 打死：三个条件缺一个仍出 links / links 为 null 时多出 reqs、报数那一行、pending 的键 / reqLinks 写了空数组或不是数组不算有 / 没有要看的不是 null
N1="$TMP/n1"; cp -r "$L" "$N1"; cf "$N1" spec null; N2="$TMP/n2"; cp -r "$L" "$N2"; cf "$N2" codeRoots '[]'
R="$TMP/n3"; w Product-Spec.md '# 规格' '' '## 1. 功能' '' '- **下单** 用户提交订单。' '' '退款只退实付。'; w app/x.py 'X = 1'; nd init --root "$R" >/dev/null 2>&1 || true; Y1="$TMP/y1"; cp -r "$R" "$Y1"; ml "$Y1" '[]'; Y2="$TMP/y2"; cp -r "$R" "$Y2"; ml "$Y2" '{}'
LN=""; for d in "$N1" "$N2" "$R" "$Y1" "$Y2"; do fj "$d" "$d.json"; pj "$d" "$d.p.json"; LN="$LN$(nj 'const f=J(A[1]),p=J(A[2]);console.log(f.links===null?"null"+((f.arch.modules||[]).some(m=>"reqs" in m)?"+reqs":"")+(fs.readFileSync(A[1]+".err","utf8").includes("需求关联")?"+报数":"")+("links" in p||"links" in p.summary?"+待办":""):"有:"+f.links.items.length+":"+f.links.problems.map(x=>x.where).join()+":"+S(p.links)+":"+p.summary.links)' "$d.json" "$d.p.json");"; done
eq "有这一份的条件：没配需求规格（spec 为 null）、没有架构（codeRoots 为空）、需求规格里没有带编号也没写 reqLinks，缺一个就 links: null，模块没有 reqs 键、报数没有那一行、pending --json 一个键都不多；reqLinks 写了空数组、写了不是数组（记一条，where 是 reqLinks）都算有，粗体词没关联的不列，没有要看的为 null、summary.links 为 0" \
  "null;null;null;有:0::null:0;有:0:reqLinks:null:0;" "$LN"

echo "----- test-readable-links-facts: PASS=$PASS FAIL=$FAIL SKIPPED=$SKIP -----"
[ "$FAIL" -eq 0 ]
