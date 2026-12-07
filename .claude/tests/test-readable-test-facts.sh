#!/usr/bin/env bash
# risk: high
# test-readable-test-facts.sh — 人读文档 · 测试设计取事实黑盒回归（docs/readable-spec/phase5-test-contract.md A、B、C 节与 F 节「取事实」）。
# 断言只从契约推：事实取 build --facts-json（报数那一行在 stderr），导读取 pending --json 与 note put；期望照夹具手数，行号用 grep -n 从夹具现数。
# 夹具全是合成项目（下单 / 退款 / 计价），mktemp -d + init + --root；不出页面、不跑 check（页面与核对另成一套）。
set -eu
REPO_ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ENGINE="${1:-$REPO_ROOT/.claude/scripts/readable-docs.mjs}"
PIN=31a9824   # 测试设计这一份之前的最后一个提交：旧版从它取，不取 HEAD——入库以后 HEAD 就是新代码，对照会变成自己比自己
echo "===== test-readable-test-facts ====="
if ! command -v node >/dev/null 2>&1; then echo "SKIPPED: 无 node，未执行 != 通过。"; exit 0; fi
[ -f "$ENGINE" ] || { echo "  [FAIL] 缺被测脚本：$ENGINE" >&2; exit 1; }
TMP=$(mktemp -d); trap 'rm -rf "${TMP:?}"' EXIT
PASS=0; FAIL=0; SKIP=0
eq() { if [ "$2" = "$3" ]; then PASS=$((PASS + 1)); printf '  [PASS] %s\n' "$1"; else FAIL=$((FAIL + 1)); printf '  [FAIL] %s\n' "$1"; fi; printf '         EXPECT %s\n         GOT    %s\n' "$2" "$3"; }
skip() { SKIP=$((SKIP + 1)); printf '  [SKIPPED] %s\n' "$1"; }
nd() { env -u CLAUDE_PROJECT_DIR node "$ENGINE" "$@" >/dev/null 2>&1 || true; }
fj() { FRC=0; env -u CLAUDE_PROJECT_DIR node "${3:-$ENGINE}" build --facts-json --root "$1" >"$2" 2>"$2.err" || FRC=$?; }
pj() { env -u CLAUDE_PROJECT_DIR node "${3:-$ENGINE}" pending --json --root "$1" >"$2" 2>/dev/null || true; }
nj() { node -e "const fs=require('fs'),J=f=>JSON.parse(fs.readFileSync(f,'utf8')),S=JSON.stringify,A=process.argv;try{$1}catch(e){console.log('THROW '+String(e.message).slice(0,120))}" "${@:2}"; }
w() { mkdir -p "$(dirname "$R/$1")"; local f=$1; shift; printf '%s\n' "$@" >"$R/$f"; }
cl() { local f=$1 x o=; shift; for x in "$@"; do o="$o${o:+;}$x@$(grep -n -E "def ${x##*::}\(|\(['\"\`]${x##*::}['\"\`]" "$R/$f" | head -1 | cut -d: -f1)"; done; echo "$o"; }  # 用例名@它那一行
tly() { local l; l=$(grep -a '测试设计：' "$1" | head -1); echo "${l#*: }"; }
PY=backend/tests/unit/test_py.py; SH=backend/tests/run.sh; TS=frontend/src/cart.test.ts; SP=frontend/tests/spec/flow.spec.js; RT=test_root.py; GO=tools/check_test.go
mkfx() { R=$1; mkdir -p "$R"; w Product-Spec.md '# 规格' '' '- [REQ-A-01] 下单' '- [REQ-A-01.2] 下单的子条' '- [REQ-B-02] 退款'
  w docs/design/a-计价-设计.md '# 计价设计' '' '> 代码范围：`app/**`' '' '## 2. 规则' '' '#### PR-A-01 满减' '' '#### PR-A-02 归零'
  w "$PY" '# rule: PR-ZZ-09, PR-A-01' 'import pytest, unittest' 'from pytest import fixture' 'def test_top(): assert "REQ-A-01"' 'async def test_async(): pass' 'def testFoo(): pass' \
    'def helper(): pass' 'def test_outer():' '    def test_nested(): pass' '@pytest.fixture' 'def test_client(): pass' '@fixture' 'def test_fx(): pass' '@pytest.mark.parametrize("x", [1, 2])' \
    'def test_param(x): pass' 'if True:' '    def test_in_if(): pass' 'try:' '    def test_in_try(): pass' 'except ImportError:' '    pass' 'with open(__file__):' '    def test_in_with(): pass' \
    'class TestA:' '    def test_m(self): pass' '    async def test_am(self): pass' '    def helper_m(self): pass' '    class TestInner:' '        def test_x(self): pass' '    class Inner:' \
    '        def test_y(self): pass' 'class HelperTests:' '    def test_h(self): pass' 'class Other:' '    def test_z(self): pass' '    class TestDeep:' '        def test_w(self): pass' \
    'class Foo(unittest.TestCase):' '    def test_u(self): pass' 'class Bar(MyTestCase):' '    def test_v(self): pass' 'class Baz(Base):' '    def test_q(self): pass' 's = """' 'def test_in_str(): pass' '"""' '# rule: PR-A-01'
  w "$TS" "// it('in comment', () => {})" "const s = \"it('in string', () => {})\";" "describe('cart REQ-A-010 xREQ-B-02', () => {" "  it('plain', () => {});" '  test("dq", () => {});' "  it.only('only', () => {});" \
    '  test.skip(`tpl`, () => {});' '  it(`with ${s}`, () => {});' "  it.each([1, 2])('each %s', () => {});" '  it(name, () => {});' "  /abc/.test('abc');" '});'
  w "$SP" '// REQ-A-01.2 与 REQ-B-02' "test('flow', () => {});"; w "$SH" '# rule: PR-A-01' 'echo REQ-ZZ-99'; w "$RT" '# 覆盖 REQ-B-02' 'def test_r(): pass' '# 覆盖REQ-A-01的边界'; w "$GO" 'package tools' 'func TestX(t *testing.T) {}'
  w backend/tests/notes.txt 'def test_txt(): pass'; w frontend/node_modules/lib/x.test.js "it('nm', () => {})"; w app/util.py 'def test_app(): pass'; nd init --root "$R"; }
B="$TMP/b"; mkfx "$B"; F="$TMP/f.json"; fj "$B" "$F"; R=$B
eq "取事实起得来：build --facts-json 退出码 0；夹具自证 init 起草的 ignore 排掉了测试目录与 *.test.*" "0|y" "$FRC|$(nj 'const i=J(A[1]).ignore;console.log(i.includes("**/tests/**")&&i.includes("**/*.test.*")?"y":"n")' "$B/docs/readable-src/config.json")"

# 1 打死：ignore 把测试目录排掉了 / 不在代码扩展名表里的（.txt）、跳过的目录（node_modules）、非测试文件算进来 / 没按路径排 / kind 认错 / 键多了少了
eq "files：恰六个测试文件按路径排（ignore 排掉的照取；.txt、node_modules 里的、app/ 下的非测试文件不算），每项恰 file/layer/kind/cases/rules/reqs 六个键，kind 照扩展名认" "$SH:shell;$PY:pytest;$TS:js;$SP:js;$RT:pytest;$GO:other" \
  "$(nj 'console.log(J(A[1]).tests.files.map(x=>{if(S(Object.keys(x).sort())!==S(["cases","file","kind","layer","reqs","rules"]))throw Error("键集 "+Object.keys(x));return x.file+":"+x.kind}).join(";"))' "$F")"

# 2 打死：按目录分时取了最靠里的测试目录 / 与代码放在一起的没归第一段目录 / 项目根那一层的 id 或标题不对 / 末一段撞了不改整条路径 / 层没按 id 排 / 数不对
eq "没有 testLayers 时按目录分：最靠外的测试目录连同前面的路径一层（backend/tests 与 frontend/tests 末一段撞了改用整条路径）、与代码放在一起的归第一段目录、项目根下的归 root「项目根」；按 id 排，run 没有，files/cases/unread 照数" \
  "$SH=backend-tests;$PY=backend-tests;$TS=frontend;$SP=frontend-tests;$RT=root;$GO=tools#backend-tests|backend/tests|-|2|13|1;frontend|frontend|-|1|4|0;frontend-tests|frontend/tests|-|1|1|0;root|项目根|-|1|1|0;tools|tools|-|1|0|1#0" \
  "$(nj 'const t=J(A[1]).tests;console.log(t.files.map(x=>x.file+"="+x.layer).join(";")+"#"+t.layers.map(l=>[l.id,l.title,l.run==null?"-":l.run,l.files,l.cases,l.unread].join("|")).join(";")+"#"+t.unlayered.length)' "$F")"

# 3 打死：testFoo 或 async def 漏 / 函数里套的、别的类里的、名字只含 Test 的类里的、fixture 装饰的、字符串里的算了 / if、try、with 底下的漏了 / 不带类名或类套类没接上 / TestCase 子类不认 / 参数化展开 / 行号不是 def 那行
eq "pytest 用例：模块级（含 if/try/with 底下）test 开头的函数（testFoo、async def 都算）、Test 开头的类与基类以 TestCase 结尾的类的类体方法（类名::方法名，类套类一级级接）；别的类里的、函数里套的、fixture 装饰的、字符串里的不算；一个 def 一条" \
  "$(cl "$PY" test_top test_async testFoo test_outer test_param test_in_if test_in_try test_in_with TestA::test_m TestA::test_am TestA::TestInner::test_x Foo::test_u Bar::test_v)" \
  "$(nj 'console.log(J(A[1]).tests.files.find(x=>x.file==A[2]).cases.map(c=>c.name+"@"+c.line).join(";"))' "$F" "$PY")"

# 4 打死：.only/.skip 漏 / 带 ${} 的模板串、.each(、非字面量、注释与字符串里的 it(、/re/.test( 算了 / 用例名带了引号 / shell、other 不是 null
eq "js 用例：it( / test( 与 .only( .skip(，头一个参数是字面量字符串（无 \${} 的模板串也算），名字不带引号；.each(、带 \${} 的、非字面量、注释与字符串里的、/re/.test( 不算；shell 与 other 的 cases 是 null" \
  "$(cl "$TS" plain dq only tpl)#$(cl "$SP" flow)#null,null" \
  "$(nj 'const f=J(A[1]).tests.files,c=p=>{const x=f.find(y=>y.file==p).cases;return x===null?"null":x.map(c=>c.name+"@"+c.line).join(";")};console.log(c(A[2])+"#"+c(A[3])+"#"+c(A[4])+","+c(A[5]))' "$F" "$TS" "$SP" "$SH" "$GO")"

# 5 打死：rules 没去重 / 没排序
eq "rules：文件里标签标的规则编号，去重、排序（设计详述里没有的编号照记）" "$SH=PR-A-01;$PY=PR-A-01,PR-ZZ-09;$TS=;$SP=;$RT=;$GO=" "$(nj 'console.log(J(A[1]).tests.files.map(x=>x.file+"="+x.rules.join()).join(";"))' "$F")"

# 6 打死：不整词（REQ-A-010、xREQ-B-02 命中）/ 同一处只认短的（REQ-A-01.2 顺带记 REQ-A-01）/ 需求规格里没有的编号算了 / 注释与字符串里的不算 / byReq 漏文件
eq "reqs 与 byReq：只认需求规格里带编号的条目，整词匹配（REQ-A-010、xREQ-B-02 不算，汉字紧贴的「覆盖REQ-A-01的边界」照样算），同一处只算最长的（REQ-A-01.2 不顺带记 REQ-A-01），注释与字符串里的算；byReq 每条列提到它的文件" \
  "$SH=;$PY=REQ-A-01;$TS=;$SP=REQ-A-01.2,REQ-B-02;$RT=REQ-A-01,REQ-B-02;$GO=#REQ-A-01=$PY,$RT;REQ-A-01.2=$SP;REQ-B-02=$SP,$RT" \
  "$(nj 'const t=J(A[1]).tests;console.log(t.files.map(x=>x.file+"="+x.reqs.join()).join(";")+"#"+t.byReq.map(q=>q.id+"="+q.files.join()).join(";"))' "$F")"

# 7 打死：byDesign 另扫一遍或数错
eq "byDesign：每份设计详述 {file,name,rules,tested,untested}，与同一份事实里 designDocs 的现行规则及其 tests 算出来的相同" "docs/design/a-计价-设计.md|计价设计|2|1|1|same" \
  "$(nj 'const f=J(A[1]),b=f.tests.byDesign,d=f.designDocs.map(x=>{const k=x.rules.filter(r=>r.tests.length).length;return {file:x.file,name:x.name,rules:x.rules.length,tested:k,untested:x.rules.length-k}});console.log(b.map(x=>[x.file,x.name,x.rules,x.tested,x.untested].join("|")).join(";")+"|"+(S(b)===S(d)?"same":"differ"))' "$F")"
eq "报数多一行（按目录分）" "测试设计：测试文件 6 个（pytest 2、js 2、shell 1、other 1）、分 5 层（按目录分的，还没有项目判断）、读得出的用例 19 条、读不出用例的文件 2 个；标了规则的文件 2 个、提到需求编号的文件 3 个；没归到哪一层的 0 个、分层对不上的 0 条" "$(tly "$F.err")"
fj "$B" "$TMP/f2.json"; eq "两次取事实逐字节相同" "y" "$(cmp -s "$F" "$TMP/f2.json" && echo y || echo n)"

# 8 打死：没有带编号的需求时仍按字面编号去认 / 没有设计详述时 byDesign 不是空数组
Q="$TMP/q"; cp -r "$B" "$Q"; rm -rf "${Q:?}/docs/design"; printf '%s\n' '# 规格' '' '- 下单 REQ-A-01' >"$Q/Product-Spec.md"; fj "$Q" "$TMP/q.json"
eq "需求规格里没有带编号的条目、也没有设计详述：每个文件的 reqs、byReq、byDesign 都是空数组" "|||||#[]#[]" "$(nj 'const t=J(A[1]).tests;console.log(t.files.map(x=>x.reqs.join()).join("|")+"#"+S(t.byReq)+"#"+S(t.byDesign))' "$TMP/q.json")"

# 9 打死：层不按项目判断的先后 / run、status 没照抄 / 空层被丢 / 被两层匹配的不归第一层 / id 写错的层还在用 / 没匹配到的不进 unlayered、layer 不是 null / 对不上的漏报或进了数据库设计那张清单
tl() { printf '{"version":1,"testLayers":[{"id":"unit","title":"单元测试","paths":["backend/tests/unit/**","**/*.test.ts"],"run":"%s","status":"confirmed"},{"id":"e2e","title":"端到端","paths":["frontend/tests/**","backend/tests/unit/**"],"status":"proposed"},{"id":"Bad_Id","title":"坏","paths":["tools/**"],"status":"proposed"},{"id":"ghost","title":"空层","paths":["nothing/**"],"status":"proposed"},"oops"]}\n' "$2" >"$1/docs/readable-src/map.json"; }
L="$TMP/l"; cp -r "$B" "$L"; tl "$L" 'cd backend && pytest tests/unit'; fj "$L" "$TMP/l.json"
eq "有 testLayers：层按项目判断的先后（id 写错的 Bad_Id 与不成形的那项不用，空层 ghost 照留），run、status 照抄；被两层匹配的归第一层；哪层都没匹配到的 layer 为 null、进 unlayered" \
  "unit|单元测试|cd backend && pytest tests/unit|confirmed|2|17|0;e2e|端到端|-|proposed|1|1|0;ghost|空层|-|proposed|0|0|0#$SH=-;$PY=unit;$TS=unit;$SP=e2e;$RT=-;$GO=-#$SH,$RT,$GO" \
  "$(nj 'const t=J(A[1]).tests;console.log(t.layers.map(l=>[l.id,l.title,l.run==null?"-":l.run,l.status,l.files,l.cases,l.unread].join("|")).join(";")+"#"+t.files.map(x=>x.file+"="+(x.layer===null?"-":x.layer)).join(";")+"#"+t.unlayered.join())' "$TMP/l.json")"
eq "分层对不上的四种各一条进 tests.problems（{where,problem}）：double（点名 unit 与 e2e 并举文件）、empty（ghost）、id（Bad_Id，指到 testLayers[2]）、format（指到 testLayers[4]）；数据库设计的 mapProblems 不收" "4|y|y|y|y|y|0" \
  "$(nj 'const f=J(A[1]),P=f.tests.problems,h=g=>P.some(g)?"y":"n";console.log([P.length,P.every(p=>S(Object.keys(p).sort())==S(["problem","where"])&&p.where.startsWith("testLayers"))?"y":"n",h(p=>/unit/.test(p.problem)&&/e2e/.test(p.problem)&&p.problem.includes(A[2])),h(p=>p.problem.includes("ghost")),h(p=>p.problem.includes("Bad_Id")&&p.where.includes("[2]")),h(p=>p.where.includes("[4]")),f.mapProblems.length].join("|"))' "$TMP/l.json" "$PY")"
eq "报数多一行（取自项目判断）" "测试设计：测试文件 6 个（pytest 2、js 2、shell 1、other 1）、分 3 层（取自项目判断）、读得出的用例 19 条、读不出用例的文件 2 个；标了规则的文件 2 个、提到需求编号的文件 3 个；没归到哪一层的 3 个、分层对不上的 4 条" "$(tly "$TMP/l.json.err")"

# 10 打死：没写导读时 pending 不列 / 上下文缺层或数不对 / 每层列的文件超过 5 个 / 文件路径没过隐去 / contextBytes 不是真字节数或过了 4KB
C="$TMP/c"; cp -r "$B" "$C"; R=$C; IP="10.0.0.$((4 + 1))"; for k in 1 2 3 4 5 6; do w "backend/tests/k$k.sh" 'echo k'; done; w "frontend/tests/$IP/ip.spec.js" "test('ip', () => {});"; pj "$C" "$TMP/c.json"; R=$B
eq "pending --json：导读 doc:test 没写时列出（missing），上下文每层 id/标题/run/文件数/用例数/读不出的文件数与事实相同，每层最多列 5 个文件路径、路径过隐去，contextBytes 是上下文的字节数、不过 4KB" \
  "doc:test|true|true|backend-tests|backend/tests|-|8|13|7|5;frontend|frontend|-|1|4|0|1;frontend-tests|frontend/tests|-|2|2|0|2;root|项目根|-|1|1|0|1;tools|tools|-|1|0|1|1|hidden|y" \
  "$(nj 'const p=J(A[1]),d=p.testDoc,c=d.context,s=S(c),q=c.layers.flatMap(l=>l.paths);console.log([d.anchor,d.missing,p.summary.testDoc,c.layers.map(l=>[l.id,l.title,l.run==null?"-":l.run,l.files,l.cases,l.unread,l.paths.length].join("|")).join(";"),!s.includes(A[2])&&q.some(x=>x.endsWith("/ip.spec.js"))?"hidden":"raw",d.contextBytes===Buffer.byteLength(s)&&d.contextBytes<=4096?"y":"n"].join("|"))' "$TMP/c.json" "$IP")"
M="$TMP/m"; R=$M; mkdir -p "$M"; for i in $(seq -w 1 60); do w "pkg-$i-with-a-rather-long-directory-name/tests/test_case_file_number_$i.py" 'def test_a(): pass'; done; nd init --root "$M"; fj "$M" "$TMP/m.json"; pj "$M" "$TMP/mp.json"; R=$B
eq "60 层的项目：pending 的上下文截到 4KB 以内，contextBytes 是截后的真字节数（夹具自证：事实里 60 层、层的清单本身就过 4KB）" "60|y|y" \
  "$(nj 'const t=J(A[1]).tests,d=J(A[2]).testDoc;console.log([t.layers.length,Buffer.byteLength(S(t.layers))>4096?"y":"n",d.contextBytes<=4096&&d.contextBytes===Buffer.byteLength(S(d.context))?"y":"n"].join("|"))' "$TMP/m.json" "$TMP/mp.json")"

# 11 打死：导读的指纹算进了文件数或用例数（加一个用例、一个文件就标待更新）/ 改了某层的 run 不标
S1="$TMP/s"; cp -r "$L" "$S1"; printf '## doc:test\n先跑单元测试，再跑端到端。\n' | nd note put --root "$S1"
st() { pj "$S1" "$TMP/sp.json"; nj 'const d=J(A[1]).testDoc;console.log(d===null?"null":d.missing+":"+(d.stale?"stale":"-"))' "$TMP/sp.json"; }
P1=$(st); printf 'def test_more(): pass\n' >>"$S1/$PY"; printf 'def test_n(): pass\n' >"$S1/backend/tests/unit/test_new.py"; P2=$(st); tl "$S1" 'pytest -q tests/unit'; P3=$(st)
eq "导读 doc:test：写过后 pending 不列；加一个用例、加一个文件仍不列（指纹只算层的 id、标题、run）；改了某层的 run 标待更新" "null|null|false:stale" "$P1|$P2|$P3"

# 12 打死：没有测试文件时 tests 不是 null / 报数多出一行 / pending 多出键；与这一期之前的生成器比逐字节
N="$TMP/n"; cp -r "$B" "$N"; rm -rf "${N:?}/backend/tests/unit" "${N:?}/${SH:?}" "${N:?}/frontend/src" "${N:?}/frontend/tests" "${N:?}/${RT:?}" "${N:?}/tools"; node -e 'const fs=require("fs"),f=process.argv[1],c=JSON.parse(fs.readFileSync(f,"utf8"));delete c.guides;fs.writeFileSync(f,JSON.stringify(c))' "$N/docs/readable-src/config.json"; fj "$N" "$TMP/n.json"; pj "$N" "$TMP/np.json"
eq "一个测试文件都没有（测试目录里只剩 .txt、node_modules 里的不算）：事实里 tests 是 null，报数没有测试设计那一行，pending 没有 testDoc" "null|0|n" \
  "$(nj 'const f=J(A[1]);console.log(("tests" in f?S(f.tests):"缺键")+"|"+(fs.readFileSync(A[1]+".err","utf8").match(/测试设计/g)||[]).length+"|"+("testDoc" in J(A[2])?"y":"n"))' "$TMP/n.json" "$TMP/np.json")"
OLD="$TMP/old"; mkdir -p "$OLD"
if git -C "$REPO_ROOT" archive "$PIN" .claude/scripts 2>/dev/null | tar -x -C "$OLD" 2>/dev/null && [ -f "$OLD/.claude/scripts/readable-docs.mjs" ] && [ ! -e "$OLD/.claude/scripts/readable/sources/tests-scan.mjs" ]; then
  OE="$OLD/.claude/scripts/readable-docs.mjs"; fj "$N" "$TMP/no.json" "$OE"; pj "$N" "$TMP/op.json" "$OE"
  eq "一个测试文件都没有（配置里没有 guides，同老项目）：去掉 tests 与 biz、guide 两个 null，再去掉需求关联这一期新加的几样（这个夹具带编号又有架构，按契约有这一份：事实的 links 与各模块的 reqs、报数里「需求关联：」那一行、pending --json 的 links 与 summary.links，test-readable-links-*.sh 另验）后的事实、报数（stderr）、pending --json 都与这一期之前的生成器（提交 ${PIN}）逐字节相同" "same|same|same" \
    "$(nj 'const a=J(A[1]),b=J(A[2]);delete a.tests;if(a.biz===null&&a.guide===null){delete a.biz;delete a.guide}delete a.links;a.arch.modules.forEach(m=>delete m.reqs);console.log(S(a)===S(b)?"same":"differ："+Object.keys(a).filter(k=>S(a[k])!==S(b[k])).join())' "$TMP/n.json" "$TMP/no.json")|$(grep -av '^readable-docs: 需求关联：' "$TMP/n.json.err" | cmp -s - "$TMP/no.json.err" && echo same || echo differ)|$(nj 'const t=fs.readFileSync(A[2],"utf8"),p=J(A[1]),g=x=>[S(x),S(x)+"\n",S(x,null,2),S(x,null,2)+"\n"],i=g(J(A[2])).indexOf(t);delete p.links;delete p.summary.links;console.log(i>=0&&g(p)[i]===t?"same":"differ")' "$TMP/np.json" "$TMP/op.json")"
else skip "与这一期之前的生成器比：git 里取不到提交 ${PIN} 的生成器（浅克隆属正常），未执行 != 通过"; fi

# 13 打死：.gitignore 排掉的目录里的测试混进来 / 没跟踪的、add -f 强加的漏了 / 已跟踪而磁盘上删了的还在 / 找不到 git 就整次失败（A 节、F 节「只取 git 认的文件」）
G="$TMP/g"; R=$G; w .gitignore 'env/' '.tox/'; w env/lib/test_e.py 'def test_e(): pass'; w .tox/py/test_t.py 'def test_t(): pass'; w env/vendor/test_f.py 'def test_f(): pass'
w tests/test_k.py 'def test_k(): pass'; w tests/test_u.py 'def test_u(): pass'; w tests/test_g.py 'def test_g(): pass'; nd init --root "$G"
git -C "$G" init -q; git -C "$G" add tests/test_k.py tests/test_g.py; git -C "$G" add -f env/vendor/test_f.py; rm -f "${G:?}/tests/test_g.py"
fl() { nj 'const t=J(A[1]).tests;console.log(t?t.files.map(x=>x.file).join():"null")' "$1"; }; TV=.tox/py/test_t.py,env/lib/test_e.py,env/vendor/test_f.py,tests/test_k.py,tests/test_u.py
fj "$G" "$TMP/g1.json"; G1=$FRC; TB="$TMP/bin"; mkdir -p "$TB"; ln -s "$(command -v node)" "$TB/node"; G2=0; env -u CLAUDE_PROJECT_DIR PATH="$TB" node "$ENGINE" build --facts-json --root "$G" >"$TMP/g2.json" 2>/dev/null || G2=$?
cp -r "$G" "$TMP/g3"; rm -rf "${TMP:?}/g3/.git"; fj "$TMP/g3" "$TMP/g3.json"
eq "只取 git 认的文件：.gitignore 排掉的 env/、.tox/ 里的不算，add -f 强加的算，没跟踪也没排掉的算，已跟踪而磁盘上删了的不算；找不到 git（PATH 里只有 node）build 0、照遍历；同一夹具去掉 .git 也照遍历（env/、.tox/ 里的都算）" \
  "0:env/vendor/test_f.py,tests/test_k.py,tests/test_u.py#0:$TV#$TV" "$G1:$(fl "$TMP/g1.json")#$G2:$(fl "$TMP/g2.json")#$(fl "$TMP/g3.json")"

# 14 打死：子模块与没被排掉的嵌套仓里的测试漏了 / 路径没从项目根算起 / 父仓或子模块自己的 .gitignore 排掉的混进来 / 子模块里 add -f 跟踪的被排文件漏了 / 没取出来的子模块出东西（A 节、F 节）
R="$TMP/sub"; w tests/test_api.py 'def test_a(): pass'; w .gitignore 'tmp/'; w tmp/test_keep.py 'def test_k(): pass'; git -C "$R" init -q; git -C "$R" add -A; git -C "$R" add -f tmp/test_keep.py; git -C "$R" -c user.name=t -c user.email=t@example.test commit -qm s
R="$TMP/um"; w tests/test_base.py 'def test_b(): pass'; w .gitignore 'ign/'; w nested/tests/test_n.py 'def test_n(): pass'; w ign/tests/test_x.py 'def test_x(): pass'; nd init --root "$R"
for d in "" nested ign; do git -C "$R/$d" init -q; done; for s in backend ui; do git -C "$R" -c protocol.file.allow=always submodule add -q "$TMP/sub" "$s" >/dev/null 2>&1; done
git -C "$R" submodule deinit -q -f ui >/dev/null 2>&1; w backend/tmp/test_t.py 'def test_t(): pass'; fj "$R" "$TMP/um.json"
eq "子模块与嵌套仓：伞仓自己的 tests/test_base.py、登记的子模块 backend 里的 tests/test_api.py（路径从项目根算起）、子模块里被它自己 .gitignore 罩住却 add -f 跟踪了的 backend/tmp/test_keep.py、没登记也没被排掉的嵌套仓 nested 里的都算；父仓 .gitignore 排掉的嵌套仓 ign、子模块自己 .gitignore 排掉的 backend/tmp/test_t.py、没取出来的子模块 ui（空目录）都不算（夹具自证：backend 真取出来了、ui 里真没东西、test_keep.py 随子模块的提交检出来了）" \
  "0:backend/tests/test_api.py,backend/tmp/test_keep.py,nested/tests/test_n.py,tests/test_base.py#yny" "$FRC:$(fl "$TMP/um.json")#$([ -f "$R/backend/tests/test_api.py" ] && echo y || echo n)$([ -e "$R/ui/tests" ] && echo y || echo n)$([ -f "$R/backend/tmp/test_keep.py" ] && echo y || echo n)"

# 15 打死：项目里 git worktree add 出来的同一个仓库的另一份检出被当成嵌套仓算进来（A 节、F 节）
R="$TMP/wt"; w tests/test_a.py 'def test_a(): pass'; nd init --root "$R"; git -C "$R" init -q; git -C "$R" add tests/test_a.py
git -C "$R" -c user.name=t -c user.email=t@example.test commit -qm a; git -C "$R" worktree add -q wt-feature >/dev/null 2>&1; fj "$R" "$TMP/wt.json"
eq "worktree 不算：项目根下 git worktree add 出来的 wt-feature（没进 .gitignore）是同一个仓库的另一份检出，里面的 tests/test_a.py 不算，只算项目根的 tests/test_a.py（夹具自证：wt-feature 登记成了 worktree、里面真有 tests/test_a.py）" \
  "0:tests/test_a.py#1y" "$FRC:$(fl "$TMP/wt.json")#$(git -C "$R" worktree list | grep -c '/wt-feature ')$([ -f "$R/wt-feature/tests/test_a.py" ] && echo y || echo n)"

# 16 打死：在 git 钩子里调用（环境里带着 GIT_DIR、GIT_INDEX_FILE）时，子模块那次 git 继承了它们、读的是伞仓（A 节、F 节）。子仓自己的文件照样当「没跟踪」列得出来，
# 只有被它自己 .gitignore 罩住、却 add -f 跟踪了的 test_keep.py 会因此少掉——#14 夹具里放它就是为了这条
U="$TMP/um"; HR=0; env -u CLAUDE_PROJECT_DIR GIT_DIR="$U/.git" GIT_INDEX_FILE="$U/.git/index" node "$ENGINE" build --facts-json --root "$U" >"$TMP/uh.json" 2>/dev/null || HR=$?
eq "钩子环境（带 GIT_DIR=伞仓/.git 与 GIT_INDEX_FILE=伞仓/.git/index，模拟在 git 钩子里调用）跑 #14 那份夹具：结果与不带时相同，子模块 backend 里的 tests/test_api.py 与 add -f 跟踪的 tmp/test_keep.py 照算、路径从项目根算起" \
  "0:backend/tests/test_api.py,backend/tmp/test_keep.py,nested/tests/test_n.py,tests/test_base.py" "$HR:$(fl "$TMP/uh.json")"

echo "----- test-readable-test-facts: PASS=$PASS FAIL=$FAIL SKIPPED=$SKIP -----"
[ "$FAIL" -eq 0 ]
