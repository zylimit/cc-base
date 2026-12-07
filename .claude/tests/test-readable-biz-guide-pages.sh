#!/usr/bin/env bash
# risk: high
# test-readable-biz-guide-pages.sh — 人读文档 · 业务入门与上手指南的页面与核对黑盒回归（docs/readable-spec/phase5-biz-guide-contract.md D、E 节与 F 节「页面与核对」；取事实归 test-readable-biz-guide-facts.sh）。
# 断言只从契约推：D 节没规定读回标记，页面一律比显示的字（txt 把 HTML 变成显示的字，核对单按表格的一行读），期望照夹具手数或取 build --facts-json；不比属性名。
# 夹具全是合成项目（下单 / 退款 / 对账），mktemp -d + init + --root；手改页面的核对完就放回去；内网地址运行时拼，测试文件里不出现字面量。
set -eu
REPO_ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ENGINE="${1:-$REPO_ROOT/.claude/scripts/readable-docs.mjs}"
PIN=751410c   # 业务入门与上手指南这一份之前的最后一个提交：「两样都没有时整套页面逐字节不变」的旧版从它取，不取 HEAD——入库以后 HEAD 就是新代码
echo "===== test-readable-biz-guide-pages ====="
if ! command -v node >/dev/null 2>&1; then echo "SKIPPED: 无 node，未执行 != 通过。"; exit 0; fi
[ -f "$ENGINE" ] || { echo "  [FAIL] 缺被测脚本：$ENGINE" >&2; exit 1; }
TMP=$(mktemp -d); trap 'rm -rf "${TMP:?}"' EXIT
PASS=0; FAIL=0; SKIP=0; export IP="10.0.0.$((4 + 1))" PJ="$TMP/p.js"   # 内网地址运行时拼（免得密钥闸拦），放进口径库正文、README、runs.json 的谁与备注，测隐去
eq() { if [ "$2" = "$3" ]; then PASS=$((PASS + 1)); printf '  [PASS] %s\n' "$1"; else FAIL=$((FAIL + 1)); printf '  [FAIL] %s\n' "$1"; fi; printf '         EXPECT %s\n         GOT    %s\n' "$2" "$3"; }
skip() { SKIP=$((SKIP + 1)); printf '  [SKIPPED] %s\n' "$1"; }
nd() { env -u CLAUDE_PROJECT_DIR node "${E:-$ENGINE}" "$@"; }
bd() { RB=0; nd build --root "$1" >/dev/null 2>&1 || RB=$?; }
ck() { RC=0; nd check --json --root "$1" >"$TMP/c.json" 2>/dev/null || RC=$?; }
fj() { nd build --facts-json --root "$1" >"$2" 2>/dev/null || true; }
yn() { if "$@" >/dev/null 2>&1; then printf y; else printf n; fi; }
sm() { if [ "$1" = none ] || [ "$2" = none ]; then echo none; elif [ "$1" = "$2" ]; then echo same; else echo differ; fi; }  # 任一边取不到哈希（none）判不相同
hs() { (cd "$1/docs/readable" 2>/dev/null && { find . -type f | sort; find . -type f | sort | xargs cat; } | cksum) || echo none; }
w() { mkdir -p "$(dirname "$R/$1")"; local f=$1; shift; printf '%s\n' "$@" >"$R/$f"; }
nj() { node -e "const H=require(process.env.PJ),fs=require('fs'),J=f=>JSON.parse(fs.readFileSync(f,'utf8')),S=JSON.stringify,A=process.argv;try{$1}catch(e){console.log('THROW '+String(e.message).slice(0,120))}" "${@:2}"; }
nog() { nj 'const f=A[1]+"/docs/readable-src/config.json",c=J(f);delete c.guides;fs.writeFileSync(f,S(c))' "$1"; }   # 老项目的配置：没有 guides 这一项
cat >"$PJ" <<'JS'
const fs=require('fs'),rd=f=>fs.readFileSync(f,'utf8'),dec=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#0?39;/g,"'").replace(/&amp;/g,'&');
const txt=h=>dec(String(h).replace(/<(style|script)\b[\s\S]*?<\/\1>/g,' ').replace(/<\/?(br|td|th|tr|li|p|div|section|ul|ol|table|h[1-6]|summary|details|nav|header|footer|main)\b[^>]*>/g,' ').replace(/<[^>]+>/g,'')).replace(/\s+/g,' ').trim();
const trs=h=>(h.match(/<tr\b[\s\S]*?<\/tr>/g)||[]).map(txt),has=(f,s)=>txt(rd(f)).includes(s)?'y':'n';
// 核对单一行（A 节四步的说法开头的那一行）：[该有的字都在, 日期, 通过 / 没通过, 「导读改过（跑的时候是 X），之后没人再跑过」里的 X, 没人跑过]
const STEP={env:'装好环境',run:'把项目跑起来',test:'把测试跑通',change:'完成一次示范性的小改动'};
const run=(h,s,toks)=>{const t=trs(h).find(x=>x.startsWith(STEP[s]))||'';return [toks.every(x=>t.includes(x))?'y':'n',(t.match(/\d{4}-\d{2}-\d{2}/)||['-'])[0],t.includes('没通过')?'fail':t.includes('通过')?'pass':'-',(t.match(/导读改过（跑的时候是 (\S+?)），之后没人再跑过/)||[0,'-'])[1],t.includes('没人跑过')?'none':'-'].join(',')};
module.exports={rd,txt,trs,has,run};
JS
P="$TMP/p"; R=$P; w Product-Spec.md '# 规格' '' '前言。' '' '## 1. 背景' '' '下单要快。' '' '## 2. 规则与例外' '' '退款只退实付。' '' '满减先于折扣。'
w domain/a.md '# 甲' '' '只有一级标题。'; w domain/b.md '# 乙' '' '### 一' '' '起订一件。' '' '### 二' '' '满减先算。'; w domain/c.md '## 丙一' '' '### 对账' '' "对账走 ${IP} 的接口。" '' '### 退款' '' '### 运费' '' '## 丙二'
w README.md '# 读我' '' '## 安装' '' "服务地址 ${IP}，先装 node。" '' '## 运行' '' 'npm start 起服务。'; w CONTRIBUTING.md '# 贡献' '' '提交前跑测试。'
w sql/s.sql 'CREATE TABLE orders (id int PRIMARY KEY);'; w app/main.py 'def main(): pass'; w tests/test_a.py 'def test_a(): pass'; nd init --root "$P" >/dev/null 2>&1 || true; P0="$TMP/p0"; cp -r "$P" "$P0"
printf '## doc:guide\n先装 node，再 npm start。\n' | nd note put --root "$P" >/dev/null 2>&1 || true; fj "$P" "$TMP/pv.json"; V=$(nj 'console.log(J(A[1]).guide.noteVersion)' "$TMP/pv.json")
printf '{"version":1,"guide":[{"step":"env","by":"张三","on":"2026-12-01","result":"pass","guide":"%s","note":"补了 libpq"},{"step":"run","by":"李四","on":"2026-12-02","result":"fail","guide":"deadbeef"},{"step":"test","by":"值班 %s","on":"2026-12-03","result":"pass","note":"连 %s 跑的"},{"step":"deploy","by":"甲","on":"2026-12-04","result":"pass"}]}\n' "$V" "${IP}" "${IP}" >"$P/docs/readable-src/runs.json"
printf '{"version":1,"guide":[{"step":"env","by":"张三","on":"2026-12-01","result":"pass","guide":"deadbeef"}]}\n' >"$P0/docs/readable-src/runs.json"; P3="$TMP/p3"; cp -r "$P" "$P3"
bd "$P"; PB=$RB; ck "$P"; PC=$RC; cp "$TMP/c.json" "$TMP/c0.json"; fj "$P" "$TMP/fp.json"; HP=$(hs "$P"); bd "$P0"; P0B=$RB; GI="$P/docs/readable/guide/index.html"; BI="$P/docs/readable/biz/index.html"

# 1 打死：核对单写错人、日期、结果 / 导读版本相同或没带也另标 / 不同时不标 / 没人跑过写成别的 / 现在没有导读而记录带了版本时不标 / 导读版本没标
eq "核对单四行显示的字：env 张三、2026-12-01、通过、备注，带的导读版本与现在的相同不另标；run 李四、没通过，带的 deadbeef 与现在的不同，另标「导读改过（跑的时候是 deadbeef），之后没人再跑过」；test 没带版本不标（谁与备注里的内网地址显示成〔已隐去〕）；change「没人跑过」；导读下方标「导读版本 <8 位>」（前两栏：build 0、check 0）" \
  "0|0|y,2026-12-01,pass,-,-;y,2026-12-02,fail,deadbeef,-;y,2026-12-03,pass,-,-;y,-,-,-,none|y" \
  "$PB|$PC|$(nj 'const h=H.rd(A[1]);console.log([["env",["张三","补了 libpq"]],["run",["李四"]],["test",["值班 〔已隐去〕","连 〔已隐去〕 跑的"]],["change",[]]].map(([s,t])=>H.run(h,s,t)).join(";")+"|"+(/^[0-9a-f]{8}$/.test(A[2])&&H.txt(h).includes("导读版本 "+A[2])?"y":"n"))' "$GI" "$V")"
eq "现在没有导读（没写 doc:guide）而记录带了版本 deadbeef：那一行另标「导读改过（跑的时候是 deadbeef），之后没人再跑过」，导读处写「还没有导读」" "0|y,2026-12-01,pass,deadbeef,-|y" "$P0B|$(nj 'console.log(H.run(H.rd(A[1]),"env",["张三"])+"|"+H.has(A[1],"还没有导读"))' "$P0/docs/readable/guide/index.html")"
eq "记录对不上的有才出：P 的 runs.json 第 4 条 step 是 deploy，首页列出它（显示 guide[3].step）；P0 没有对不上的，首页一个「记录对不上」的字都没有" "y|n" "$(nj 'console.log(H.has(A[1],"guide[3].step")+"|"+H.has(A[2],"记录对不上"))' "$GI" "$P0/docs/readable/guide/index.html")"

# 2 打死：三句「没有」写成别的或不出
E1="$TMP/e1"; R=$E1; w Product-Spec.md '# 规格' '' '## 1. 背景' '' '下单要快。'; w domain/a.md '# 甲' '' '## 起订量' '' '至少一件。'; nd init --root "$E1" >/dev/null 2>&1 || true; bd "$E1"; E1B=$RB; HE1=$(hs "$E1")
E2="$TMP/e2"; R=$E2; w Product-Spec.md '# 规格' '' '## 1. 规则与例外' '' '退款只退实付。'; nd init --root "$E2" >/dev/null 2>&1 || true; bd "$E2"; E2B=$RB; HE2=$(hs "$E2")
eq "三句「没有」：需求规格里没有那一章写「需求规格里没有规则与例外这一章」；没有 domain/ 写「项目里没有口径库（domain/）」；guides 是空数组写「项目里没有现成的上手文档」（前三栏自证：两份 build 0，E1 的 guides 是空数组）" "0|0|[]|y|y|y" \
  "$E1B|$E2B|$(nj 'console.log(S(J(A[1]).guides))' "$E1/docs/readable-src/config.json")|$(nj 'console.log(H.has(A[1],"需求规格里没有规则与例外这一章")+"|"+H.has(A[2],"项目里没有口径库（domain/）")+"|"+H.has(A[3],"项目里没有现成的上手文档"))' "$E1/docs/readable/biz/index.html" "$E2/docs/readable/biz/index.html" "$E1/docs/readable/guide/index.html")"

# 3 打死：总首页清单的先后不对 / 口径库入口的条目数数法不对（算了当份名的一级标题、没有一级标题时不数最深一级）
eq "总首页的文档清单：业务入门、上手指南排在最前，接着数据库设计、架构设计、测试设计、需求规格（这个夹具没有算法设计）" "业务入门,上手指南,数据库设计,架构设计,测试设计,需求规格" \
  "$(nj 'const N=["业务入门","上手指南","数据库设计","架构设计","算法设计","测试设计","需求规格"],o=[];(H.rd(A[1]).match(/<a\b[^>]*>[\s\S]*?<\/a>/g)||[]).map(H.txt).forEach(t=>{const n=N.find(x=>t.startsWith(x));if(n&&!o.includes(n))o.push(n)});console.log(o.join())' "$P/docs/readable/index.html")"
eq "口径库入口的条目数（显示的数）：只有一级标题的 a 记 0，一级加两个三级的 b 记 2，没有一级标题的 c 照数最深一级（3 个三级）" "a=0;b=2;c=3" \
  "$(nj 'console.log(H.trs(H.rd(A[1])).filter(t=>/domain\/\w+\.md/.test(t)).map(t=>t.match(/domain\/(\w+)\.md/)[1]+"="+(t.match(/(\d+)\s*$/)||[0,"-"])[1]).join(";"))' "$BI")"

# 4 打死：核对只比属性不比显示的字。每处只手改一页的一处，核对完把页面放回去
tm() { cp "$P/docs/readable/$1" "$TMP/bak.html"; nj "const f=A[1],h=fs.readFileSync(f,'utf8'),g=$2;if(g===h)throw Error('没改到');fs.writeFileSync(f,g)" "$P/docs/readable/$1"; ck "$P"; printf '%s|%s' "$RC" "$(nj 'const p=J(A[1]).problems;console.log(p.filter(x=>/^(biz|guide)-/.test(x.kind)).length+"|"+(p.every(x=>/^(biz|guide)-/.test(x.kind)||x.kind==="stale-page")?"y":"n:"+p.map(x=>x.kind).join()))' "$TMP/c.json")"; cp "$TMP/bak.html" "$P/docs/readable/$1"; }
T1=$(tm guide/index.html 'h.replace("张三","张五")'); T2=$(tm biz/index.html 'h.replace("退款只退实付","退款只退实收")'); T3=$(tm biz/index.html 'h.split("<tr").map(s=>s.includes("doc-02/")?s.replace(">2<",">3<"):s).join("<tr")')
eq "核对拦得下手改：核对单里的人名张三改成张五、规则与例外一块里改一个字、口径库入口乙那一行的条目数 2 改成 3——check 各报一条 kind 以 biz- 或 guide- 开头的（退出码 1；手改过的页同时照第一期 H 节记 stale-page，不算在内，别的 kind 不许有）" "1|1|y;1|1|y;1|1|y" "$T1;$T2;$T3"

# 5 打死：落盘前的自检该拦没拦 / 拦了却已经动了原有页面 / 没有对应那一份时注入点悄悄成功
O="$TMP/o"; R=$O; w Product-Spec.md '# 规格' '' '## 1. 背景' '' '下单要快。' '' '## 2. 范围' '' '只管下单。'; w README.md '# 读我' '' '先装 node。'; w sql/s.sql 'CREATE TABLE orders (id int PRIMARY KEY);'; w app/main.py 'def main(): pass'; w tests/test_o.py 'def test_o(): pass'
nd init --root "$O" >/dev/null 2>&1 || true; nog "$O"; O1="$TMP/o1"; cp -r "$O" "$O1"; bd "$O"; OB=$RB; HO=$(hs "$O")
inj() { IRC=0; READABLE_FAIL_AT=$2 nd build --root "$1" >/dev/null 2>&1 || IRC=$?; printf '%s|%s' "$IRC" "$(sm "$3" "$(hs "$1")")"; }
I1=$(inj "$P" guide-run-flip "$HP"); I2=$(inj "$P" biz-doc-cut "$HP"); ck "$P"; IC=$RC; I3=$(inj "$E2" biz-doc-cut "$HE2"); I4=$(inj "$O" guide-run-flip "$HO"); I5=$(inj "$O" biz-doc-cut "$HO"); I6=$(inj "$E1" guide-run-flip "$HE1")
eq "注入点 guide-run-flip / biz-doc-cut：build 各自退出码 3、docs/readable 逐字节不变，之后 check 0；没有口径库（E2）设 biz-doc-cut、没有上手指南（老项目 O）设两个、有上手指南却一条记录都没有（E1）设 guide-run-flip，也都是 3、页面不动" \
  "3|same;3|same;0;3|same;3|same;3|same;3|same" "$I1;$I2;$IC;$I3;$I4;$I5;$I6"

# 6 打死：两次生成不是逐字节相同 / biz 与 guide 都为 null 的老项目页面变了
bd "$P3"; bd "$P"; eq "两次生成逐字节相同：另起目录从头生成、原地再 build 一次，整个 docs/readable 哈希都相同" "same|same" "$(sm "$HP" "$(hs "$P3")")|$(sm "$HP" "$(hs "$P")")"
OLD="$TMP/old"; mkdir -p "$OLD"
if git -C "$REPO_ROOT" archive "$PIN" .claude/scripts 2>/dev/null | tar -x -C "$OLD" 2>/dev/null && [ -f "$OLD/.claude/scripts/readable-docs.mjs" ] && [ ! -e "$OLD/.claude/scripts/readable/sources/biz-guide.mjs" ]; then
  E="$OLD/.claude/scripts/readable-docs.mjs" bd "$O1"
  eq "biz、guide 都为 null（老项目：配置里没有 guides、没有 domain/、需求规格里没有规则与例外，根目录有 README.md）：整套页面与这一期之前的生成器（提交 ${PIN}）逐字节相同（前两栏自证两边 build 都是 0，末栏自证新版没出 biz/、guide/）" "0|0|same|nn" \
    "$OB|$RB|$(sm "$HO" "$(hs "$O1")")|$(yn test -e "$O/docs/readable/biz")$(yn test -e "$O/docs/readable/guide")"
else skip "与这一期之前的生成器比：git 里取不到提交 ${PIN} 的生成器（浅克隆属正常），未执行 != 通过"; fi

# 7 打死：口径库、README、runs.json 的谁与备注里的内网地址漏到页面上 / 核对没管 / 摘要那一句与 --json 的两个键没出或老项目也出
nd check --root "$P" >"$TMP/ch.out" 2>&1 || true; nd check --root "$O" >"$TMP/cho.out" 2>&1 || true; nd check --json --root "$O" >"$TMP/co.json" 2>/dev/null || true
eq "隐去：口径库正文、README、runs.json 的谁与备注里的内网地址，整个 docs/readable 搜不到，biz/ 与 guide/ 下都换成了〔已隐去〕；check 没有 leak" "n|y|y|0" \
  "$(yn grep -rqF "${IP}" "$P/docs/readable")|$(yn grep -rqF '〔已隐去〕' "$P/docs/readable/biz")|$(yn grep -rqF '〔已隐去〕' "$P/docs/readable/guide")|$(nj 'console.log(J(A[1]).problems.filter(p=>/leak/.test(p.kind)).length)' "$TMP/c0.json")"
eq "check 的摘要多一句「业务入门 N 块、上手指南核对单跑过 R 步」（N 是规则与例外与口径库各份的块数之和、R 是有一条用得上的记录的步数，都取自事实）；--json 的摘要多 biz、guide 两个键；老项目那一句不出、两个键都不在" "y|y,y|n|n,n" \
  "$(nj 'const f=J(A[1]),g=f.guide,N=f.biz.rules.blocks.length+f.biz.domainDocs.reduce((s,d)=>s+d.blocks.length,0),R=g.runs.filter(r=>r.latest).length,s=J(A[3]).summary,o=J(A[4]).summary;console.log((fs.readFileSync(A[2],"utf8").includes("业务入门 "+N+" 块、上手指南核对单跑过 "+R+" 步")?"y":"n")+"|"+("biz" in s?"y":"n")+","+("guide" in s?"y":"n")+"|"+(/业务入门|上手指南核对单/.test(fs.readFileSync(A[5],"utf8"))?"y":"n")+"|"+("biz" in o?"y":"n")+","+("guide" in o?"y":"n"))' "$TMP/fp.json" "$TMP/ch.out" "$TMP/c0.json" "$TMP/co.json" "$TMP/cho.out")"

# 8 打死：没配需求规格的项目也写「需求规格里没有规则与例外这一章」（读者会回头去找一份不存在的规格）/ 总首页清单的摘要没跟着分开写
E3="$TMP/e3"; cp -r "$E1" "$E3"; nj 'const f=A[1]+"/docs/readable-src/config.json",c=J(f);c.spec=null;fs.writeFileSync(f,S(c))' "$E3"; bd "$E3"; ck "$E3"
eq "没配需求规格（配置的 spec 是 null，有 domain/）：biz/index.html 写「没配需求规格」、不出「需求规格里没有规则与例外这一章」；总首页清单里业务入门那一项的摘要同样写「没配需求规格」、不出「需求规格里没有」（前两栏：build 0、check 0 条）" "0|0|y,n|y,n" \
  "$RB|$(nj 'const h=H.rd(A[2]),i=H.txt(h.slice(h.search(/<a\b[^>]*>\s*业务入门/))).split("上手指南")[0],q=(t,n)=>(t.includes("没配需求规格")?"y":"n")+","+(t.includes(n)?"y":"n");console.log(J(A[3]).problems.length+"|"+q(H.txt(H.rd(A[1])),"需求规格里没有规则与例外这一章")+"|"+q(i,"需求规格里没有"))' "$E3/docs/readable/biz/index.html" "$E3/docs/readable/index.html" "$TMP/c.json")"

# 9 打死：业务入门首页的规则与例外少出一块，落盘前的自检没拦（另两个注入点一个在取事实那一侧、一个只碰核对单，都够不着这一项）/ 拦了却动了原有页面 / 没有这一章时悄悄成功
eq "注入点 biz-rule-drop：有规则与例外那一章的（P）build 退出码 3、docs/readable 逐字节不变；没有这一章、只有口径库的（E1）与两样都没有的老项目（O）设了也是 3、页面不动" "3|same;3|same;3|same" "$(inj "$P" biz-rule-drop "$HP");$(inj "$E1" biz-rule-drop "$HE1");$(inj "$O" biz-rule-drop "$HO")"

# 10 打死（5.4 复核轮的三条残留）：被 .gitignore 排掉的构建文件进了 buildFiles、写完导读再建它导读就过期 / 两头带空白的导读版本被当成改过 / 规则与例外只有标题时 biz-rule-drop 悄悄成功
G="$TMP/g"; cp -r "$P" "$G"; git -C "$G" init -q; printf '.python-version\n' >"$G/.gitignore"; bd "$G"; GB=$RB; : >"$G/.python-version"; ck "$G"; GC=$RC; fj "$G" "$TMP/g.json"; NG="$TMP/ng"; cp -r "$P" "$NG"; : >"$NG/.python-version"; fj "$NG" "$TMP/ng.json"
eq "R-1：git 仓库里被 .gitignore 排掉的 .python-version 不进 buildFiles，写好 doc:guide、build 之后再建它，check 仍是 0 条；不是 git 仓库的照遍历、算进去（前两栏：build 0、check 退出码 0）" "0|0|0|n|y" \
  "$GB|$GC|$(nj 'const b=f=>J(f).guide.buildFiles.includes(".python-version")?"y":"n";console.log(J(A[1]).problems.length+"|"+b(A[2])+"|"+b(A[3]))' "$TMP/c.json" "$TMP/g.json" "$TMP/ng.json")"
W2="$TMP/w2"; cp -r "$P" "$W2"; printf '{"version":1,"guide":[{"step":"env","by":"张三","on":"2026-12-01","result":"pass","guide":"  %s\\t"}]}\n' "$V" >"$W2/docs/readable-src/runs.json"; bd "$W2"; ck "$W2"
eq "R-2：记录里的 guide 是两头带空白的现行导读版本，核对单 env 那一行不另标「导读改过」（build 0、check 0；末栏整页搜「导读改过」——run() 取版本的写法认不出带空白的版本，不能只靠它）" "0|0|y,2026-12-01,pass,-,-|n" "$RB|$RC|$(nj 'console.log(H.run(H.rd(A[1]),"env",["张三"])+"|"+H.has(A[1],"导读改过"))' "$W2/docs/readable/guide/index.html")"
R="$TMP/e4"; w Product-Spec.md '# 规格' '' '## 1. 规则与例外' '' '## 2. 背景' '' '下单要快。'; nd init --root "$R" >/dev/null 2>&1 || true; bd "$R"; E4B=$RB; HE4=$(hs "$R")
eq "R-3：规则与例外这一章只有标题时设 biz-rule-drop，退出码 3、docs/readable 逐字节不变（首栏：build 0）" "0|3|same" "$E4B|$(inj "$R" biz-rule-drop "$HE4")"

# 11 打死（5.5 审查补清，A 节 runs.json 那一段）：记录对不上的说明引原值先截后隐去，内网地址截剩的半截上了上手指南首页（同需求关联 B 节 label 的毛病）
W7="$TMP/w7"; cp -r "$P0" "$W7"; printf '{"version":1,"guide":[{"step":"%s10.%s.%s.%s尾巴","by":"甲","on":"2026-12-01","result":"pass"}]}\n' "$(printf '七%.0s' $(seq 1 72))" $((200 + 1)) $((10 + 7)) $((20 + 3)) >"$W7/docs/readable-src/runs.json"; bd "$W7"
eq "runs.json 一条的 step 是认不出的长串（72 个字后接一个内网地址，地址跨在说明引用的第 80 个字上）：上手指南首页「记录对不上的」那一段列了它（guide[0].step），整页搜不到地址截剩的那一截（10.$((200 + 1))…）（首栏：build 0）" "0|y|n" \
  "$RB|$(nj 'console.log(H.has(A[1],"guide[0].step"))' "$W7/docs/readable/guide/index.html")|$(yn grep -qF "10.$((200 + 1))" "$W7/docs/readable/guide/index.html")"

echo "----- test-readable-biz-guide-pages: PASS=$PASS FAIL=$FAIL SKIPPED=$SKIP -----"
[ "$FAIL" -eq 0 ]
