#!/usr/bin/env bash
# risk: high
# test-readable-design-facts.sh — 人读文档 · 算法设计取事实黑盒回归（docs/readable-spec/phase5-design-contract.md A、B 节与 G 节「取事实」「design-trace」）。
# 断言只从契约推：事实取 build --facts-json，行号用 grep -n 从夹具现数，缺口句子与 design-trace --json 对照，搬库前后的 design-trace 逐字节比。
# 夹具全是合成项目与合成规则（计价 / 配送），mktemp -d + --root；不出页面、不跑 check（那是 Task 5.2）。
set -eu
REPO_ROOT=$(cd "$(dirname "$0")/../.." && pwd)
ENGINE="${1:-$REPO_ROOT/.claude/scripts/readable-docs.mjs}"
TRACE="$(dirname "$ENGINE")/design-trace.mjs"
PIN=a487b03   # 搬库之前的最后一个提交：旧版从它取，不取 HEAD——入库以后 HEAD 就是新代码，对照会变成自己比自己
echo "===== test-readable-design-facts ====="
if ! command -v node >/dev/null 2>&1; then echo "SKIPPED: 无 node，未执行 != 通过。"; exit 0; fi
[ -f "$ENGINE" ] && [ -f "$TRACE" ] || { echo "  [FAIL] 缺被测脚本：$ENGINE 或 $TRACE" >&2; exit 1; }
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
PASS=0; FAIL=0; SKIP=0
eq() { if [ "$2" = "$3" ]; then PASS=$((PASS + 1)); printf '  [PASS] %s\n' "$1"; else FAIL=$((FAIL + 1)); printf '  [FAIL] %s\n' "$1"; fi; printf '         EXPECT %s\n         GOT    %s\n' "$2" "$3"; }
skip() { SKIP=$((SKIP + 1)); printf '  [SKIPPED] %s\n' "$1"; }
fj() { FRC=0; env -u CLAUDE_PROJECT_DIR node "$ENGINE" build --facts-json --root "$1" >"$2" 2>"$TMP/err" || FRC=$?; }
nj() { node -e "const fs=require('fs'),J=f=>JSON.parse(fs.readFileSync(f,'utf8')),S=JSON.stringify;try{$1}catch(e){console.log('THROW '+String(e.message).slice(0,120))}" "${@:2}"; }
w() { mkdir -p "$(dirname "$R/$1")"; local f=$1; shift; printf '%s\n' "$@" >"$R/$f"; }
ln() { grep -n -- "$2" "$R/$1" | head -1 | cut -d: -f1; }
mm() { printf '{"id":"%s","title":"%s","layer":"业务","paths":["app/%s/**"],"status":"proposed"}' "$1" "$2" "$1"; }
cfg() { printf '{"version":1,"title":"t","spec":"Product-Spec.md","ddl":["sql/s.sql"],"codeRoots":["app"],"ignore":%s}\n' "$2" >"$1/docs/readable-src/config.json"; }
DA=docs/design/a-计价-设计.md; DB=docs/design/b-配送-设计.md; DC=docs/design/c-忽略-设计.md; DD=docs/design/d-空-设计.md
mkfx() { R=$1; mkdir -p "$R/docs/readable-src" "$R/sql"; : >"$R/Product-Spec.md"; echo 'CREATE TABLE orders (id int PRIMARY KEY);' >"$R/sql/s.sql"
  cfg "$R" '["tests/**","docs/design/c-*"]'   # ignore 排掉测试目录与 c 那一份：前者不该影响测试标签，后者那一份不算
  printf '{"version":1,"tableGroups":[],"dynamicTables":[],"layers":["业务"],"modules":[%s,%s,%s,%s]}\n' "$(mm price 计价)" "$(mm ship 配送)" "$(mm mix 混合)" "$(mm misc 杂项)" >"$R/docs/readable-src/map.json"
  w "$DA" '# 计价设计详述' '' '> 代码范围：`app/price/**`, `app/mix/**`, `tests/**`' '' '## 2. 规则（按执行顺序）' '' '### 2.1 第一步：减免' '' \
    '#### **PR-CAL-01**：满额减免' '' '- **规则**：金额不小于 MAX_N 时减去 CUT_N' '- **代码**：`app/price/calc.py:cut`,' '  `app/price/calc.py:cap`' '- **常量**：`MAX_N`' '- **代码**：`app/price/other.py:dup`' '- **测试**：`tests/test_price.py::test_a`' '' \
    '#### PR-CAL-02 负数归零' '' '- **规则**：金额小于零时取零' '' '## 3. 常量表' '' '| 常量名 | 值 | 代码位置 | 含义 | 用于 |' '|---|---|---|---|---|' '| `MAX_N` | 150 | `app/price/calc.py` | 上限 | PR-CAL-01 |' '' \
    '## 5. 取代记录' '' '#### PR-CAL-00 旧折扣 → 被 2026-01-01 PR-CAL-01 取代' '' '- **代码**：`app/price/calc.py:old`'
  w "$DB" '> 代码范围：`app/ship/**`, `app/mix/one.py`, `app/nowhere/**`' '' '## 2. 规则（按执行顺序）' '' '#### SH-RT-01 超重加收' '' '- **常量**：无' '' '#### 没有编号的标题' '' '#### SH-RT-02 偏远加收' '' '## 5. 取代记录'
  w "$DC" '# 忽略设计详述' '' '> 代码范围：`app/misc/**`' '' '## 2. 规则' '' '#### IG-X-01 被排掉的规则'
  w "$DD" '# 空白设计' '' '## 2. 规则' '' '## 5. 取代记录'
  w tests/test_price.py '# rule: PR-CAL-01, PR-CAL-02' 'def test_a(): pass' '# rule: PR-CAL-00' '# rule: ZZ-NO-99' '# rule: IG-X-01' '# rule: PR-CAL-01'
  w tests/ship.test.js '// rule: SH-RT-02'
  w app/price/calc.py '# rule: SH-RT-01' 'MAX_N = 160' 'def cut(v): return v'; w app/ship/route.py 'def fee(): pass'
  w app/mix/one.py 'A = 1'; w app/mix/two.py 'B = 2'; w app/misc/x.py 'C = 3'; }
B="$TMP/b"; mkfx "$B"; F="$TMP/f.json"; fj "$B" "$F"; R=$B
eq "取事实起得来：build --facts-json 退出码 0" "0" "$FRC"

# 1 打死：ignore 命中的那一份混进来 / 排序乱 / 没有一级标题时名字不回落 / 代码范围被改写或丢项 / 切块没跟上
eq "designDocs：恰三份（c 被 ignore 排掉）按文件名排；name 取第一个一级标题、没有就是带 .md 的文件名；scope 原样按先后、没有这一行是空数组；blocks 是非空数组" \
  "$DA|计价设计详述|app/price/**,app/mix/**,tests/**|y;$DB|b-配送-设计.md|app/ship/**,app/mix/one.py,app/nowhere/**|y;$DD|空白设计||y" \
  "$(nj 'console.log(J(process.argv[1]).designDocs.map(d=>[d.file,d.name,d.scope.join(),Array.isArray(d.blocks)&&d.blocks.length?"y":"n"].join("|")).join(";"))' "$F")"

# 2 打死：取代记录里的规则混进现行 / 标题没清掉 ** 与标点 / 行号不对 / 无编号标题被当成规则
eq "rules（现行，文档先后）与 superseded：编号、清理后的标题、标题行号；取代条目标题里「→ 被 … 取代」原样留着" \
  "PR-CAL-01|满额减免|$(ln "$DA" 'PR-CAL-01\*\*');PR-CAL-02|负数归零|$(ln "$DA" '^#### PR-CAL-02')#PR-CAL-00|旧折扣 → 被 2026-01-01 PR-CAL-01 取代|$(ln "$DA" '^#### PR-CAL-00')@SH-RT-01|超重加收|$(ln "$DB" 'SH-RT-01');SH-RT-02|偏远加收|$(ln "$DB" 'SH-RT-02')#@#" \
  "$(nj 'const f=x=>x.map(r=>[r.id,r.title,r.line].join("|")).join(";");console.log(J(process.argv[1]).designDocs.map(d=>f(d.rules)+"#"+f(d.superseded)).join("@"))' "$F")"

# 3 打死：代码 / 常量字段带上字段名或丢反引号 / 续行丢了 / 同条第二处「代码」盖掉第一处 / 没有字段不是空串
eq "code、constants：原文去字段名、反引号留着；续行用换行接上；写了两遍只认第一处；没有这个字段是空串" \
  '["`app/price/calc.py:cut`,","`app/price/calc.py:cap`"]|`MAX_N`|[""]||[""]|无' \
  "$(nj 'const d=J(process.argv[1]).designDocs,r=[...d[0].rules,d[1].rules[0]];console.log(r.map(x=>S(x.code.split("\n").map(s=>s.trim()))+"|"+x.constants).join("|"))' "$F")"

# 4 打死：非测试文件里的标签也算数 / 一个用例标多条只认第一条 / 测试标签的扫描认了 ignore（tests/** 在 ignore 里）/ tests 没排序
eq "tests：每条规则标了它的测试 {file,line}，按路径再按行号；一行标两条的两条都算；只在非测试文件（app/price/calc.py）里标的 SH-RT-01 是空" \
  'PR-CAL-01=tests/test_price.py:1,tests/test_price.py:6;PR-CAL-02=tests/test_price.py:1;SH-RT-01=;SH-RT-02=tests/ship.test.js:1' \
  "$(nj 'console.log(J(process.argv[1]).designDocs.flatMap(d=>d.rules).map(r=>r.id+"="+r.tests.map(t=>{if(S(Object.keys(t).sort())!==S(["file","line"]))throw Error("tests 键集 "+Object.keys(t));return t.file+":"+t.line}).join()).join(";"))' "$F")"

# 5 打死：标了已取代编号不标真 / superseded 不是真假值 / 被排掉那一份的规则没进孤儿、或进了却没带 excluded（页面会写成「哪里都没有」）/ 现行编号被误报成孤儿
eq "designOrphanTags：标了而现行规则里没有的编号 {id,file,line,superseded}——已取代的 PR-CAL-00 为 true，不存在的 ZZ-NO-99 与被 ignore 排掉那一份的 IG-X-01 为 false；只有 IG-X-01 带 excluded: true" \
  'PR-CAL-00|tests/test_price.py|3|true|boolean|;ZZ-NO-99|tests/test_price.py|4|false|boolean|;IG-X-01|tests/test_price.py|5|false|boolean|excluded' \
  "$(nj 'console.log(J(process.argv[1]).designOrphanTags.map(t=>[t.id,t.file,t.line,t.superseded,typeof t.superseded,t.excluded===true?"excluded":""].join("|")).join(";"))' "$F")"

# 6 打死：缺口漏报 / 句子与 design-trace 不是同一句 / gaps 不是字符串数组；design-trace 的 --json 取不到对照时这条会红
node "$TRACE" --root "$B" --json >"$TMP/tr.json" 2>/dev/null || true
eq "gaps：字符串数组；每份的句子集合与 design-trace --json 里点到这一份的结构缺口相同；a 没有缺口，b 有「解析不出编号」与「匹配 0 个文件」两句，d 有「没有现行规则」与「没有代码范围行」两句" "0|2|2|same" \
  "$(nj 'const d=J(process.argv[1]).designDocs,T=S(J(process.argv[2]));if(!d.every(x=>x.gaps.every(g=>typeof g=="string")))throw Error("gaps 不是字符串数组");
const miss=d.flatMap(x=>x.gaps).filter(g=>!T.includes(S(g).slice(1,-1)));console.log(d.map(x=>x.gaps.length).join("|")+"|"+(miss.length?"不在 design-trace 清单里："+miss.join(" / "):"same"))' "$F" "$TMP/tr.json")"

# 7 打死：模块落进两份只记一份 / 不落的没有键或不是空数组 / 不带 * 的范围条目不按前缀算 / files 记成模块的文件总数（mix 两个文件只有 one.py 落进 b）
eq "arch.modules[].designDocs：每项 {file,files}——price 落进 a（1 个文件）、ship 落进 b（1 个）、mix 落进两份（按文件名排；a 里 2 个、b 里只有 1 个）、misc 不落是空数组" "price=$DA:1;ship=$DB:1;mix=$DA:2,$DB:1;misc=" \
  "$(nj 'console.log(J(process.argv[1]).arch.modules.map(m=>m.id+"="+m.designDocs.map(x=>{if(S(Object.keys(x).sort())!==S(["file","files"]))throw Error("designDocs 键集 "+Object.keys(x));return x.file+":"+x.files}).join()).join(";"))' "$F")"

# 7b 打死：来源里写了代码位置而事实里是空（五级小标题之后的字段、写成围栏的字段值取不到）/ 别的字段下面缩进的子项被当成这条的字段 / 两份撞号不报
K="$TMP/k"; cp -r "$B" "$K"; R=$K; F3='```'; DE=docs/design/e-取法-设计.md
w "$DE" '# 取法设计' '' '> 代码范围：`app/misc/**`' '' '## 2. 规则' '' '#### PR-CAL-02 另一份里的同号' '' '#### FD-GET-01 三种取法' '' '- **规则**：分档' '  - **代码**：`app/misc/nested.py:no`' '  - **常量**：`NESTED_NO`' '' '##### 实现要点' '' '- **代码**：`app/misc/x.py:fee`' '- **常量**：' "  $F3" '  FEE_A = 1' "  $F3" '' '#### FD-GET-02 两种写法' '' '1. **代码**：`app/misc/x.py:ord`' '- **常量：**`IN_B`'
fj "$K" "$TMP/k.json"; R=$B
eq "字段取法：别的字段下面缩进的子项不算；五级小标题之后的「代码」照认；「常量」的值写成围栏，围栏里的字照取" '`app/misc/x.py:fee`|y|n' \
  "$(nj 'const r=J(process.argv[1]).designDocs.flatMap(d=>d.rules).find(x=>x.id=="FD-GET-01");console.log(r.code.trim()+"|"+(r.constants.includes("FEE_A = 1")?"y":"n")+"|"+(r.constants.includes("NESTED_NO")?"y":"n"))' "$TMP/k.json")"
eq "字段取法：有序列表项里的「代码」取得到；冒号写在粗体里面的「常量」取得到，值不以两个星号开头" '`app/misc/x.py:ord`|`IN_B`|n' \
  "$(nj 'const r=J(process.argv[1]).designDocs.flatMap(d=>d.rules).find(x=>x.id=="FD-GET-02");console.log(r.code.trim()+"|"+r.constants.trim()+"|"+(r.constants.trim().startsWith("**")?"y":"n"))' "$TMP/k.json")"
eq "两份撞同一编号 PR-CAL-02：两份的 gaps 各恰多一条，句子点到另一份的路径（a 原本 0 条）" "1|y|1|y" \
  "$(nj 'const d=J(process.argv[1]).designDocs,g=(f,o)=>{const x=d.find(y=>y.file==f).gaps;return x.length+"|"+(x.includes("编号 PR-CAL-02 在 "+o+" 里也有，分不清测试守的是哪一份")?"y":"n")};console.log(g(process.argv[2],process.argv[3])+"|"+g(process.argv[3],process.argv[2]))' "$TMP/k.json" "$DA" "$DE")"

# 8 打死：同一份来源两次取事实不一样（排序不稳）
fj "$B" "$TMP/f2.json"; eq "两次取事实逐字节相同" "y" "$(cmp -s "$F" "$TMP/f2.json" && echo y || echo n)"

# 9 打死：没有设计详述的项目被多出东西（模块上多了 designDocs 键 / 事实别处变了）；ignore 命中整个目录时还算
N="$TMP/n"; cp -r "$B" "$N"; rm -rf "$N/docs/design"; node -e 'const fs=require("fs"),f=process.argv[1],c=JSON.parse(fs.readFileSync(f,"utf8"));delete c.guides;fs.writeFileSync(f,JSON.stringify(c))' "$N/docs/readable-src/config.json"; fj "$N" "$TMP/n.json"
E="$TMP/e"; cp -r "$B" "$E"; rm -f "$E"/docs/design/*.md; fj "$E" "$TMP/e.json"; G="$TMP/g"; cp -r "$B" "$G"; cfg "$G" '["docs/design/"]'; fj "$G" "$TMP/g.json"
nodes() { nj 'const f=J(process.argv[1]);console.log(S(f.designDocs)+"|"+S(f.designOrphanTags)+"|"+f.arch.modules.filter(m=>"designDocs" in m).length)' "$1"; }
eq "没有 docs/design/：designDocs、designOrphanTags 是两个空数组，模块上没有 designDocs 这个键" "[]|[]|0" "$(nodes "$TMP/n.json")"
eq "docs/design/ 里没有 .md：同上" "[]|[]|0" "$(nodes "$TMP/e.json")"
eq "ignore 命中 docs/design/ 整个目录：全部不算，designDocs 是空数组、模块上没有这个键" "[]|0" "$(nj 'const f=J(process.argv[1]);console.log(S(f.designDocs)+"|"+f.arch.modules.filter(m=>"designDocs" in m).length)' "$TMP/g.json")"
OLD="$TMP/old"; mkdir -p "$OLD"
if git -C "$REPO_ROOT" archive "$PIN" .claude/scripts/readable-docs.mjs .claude/scripts/readable 2>/dev/null | tar -x -C "$OLD" 2>/dev/null && [ -f "$OLD/.claude/scripts/readable-docs.mjs" ] && ! grep -rqF designDocs "$OLD/.claude/scripts"; then
  env -u CLAUDE_PROJECT_DIR node "$OLD/.claude/scripts/readable-docs.mjs" build --facts-json --root "$N" >"$TMP/o.json" 2>/dev/null || true
  eq "没有 docs/design/（配置里没有 guides，同老项目）：去掉那两个空数组、tests（测试设计那一份，test-readable-test-facts.sh 另验）与 biz、guide 两个 null（业务入门与上手指南，test-readable-biz-guide-facts.sh 另验），links 也是 null 时一并去掉（需求关联，test-readable-links-*.sh 另验）后，事实与这一期之前的生成器（提交 ${PIN}）取出来的相同" "same" \
    "$(nj 'const a=J(process.argv[1]),b=J(process.argv[2]);delete a.designDocs;delete a.designOrphanTags;delete a.tests;if(a.biz===null&&a.guide===null){delete a.biz;delete a.guide}if(a.links===null)delete a.links;console.log(S(a)===S(b)?"same":"differ："+Object.keys(a).filter(k=>S(a[k])!==S(b[k])).join())' "$TMP/n.json" "$TMP/o.json")"
else skip "与这一期之前的生成器比事实：git 里取不到提交 ${PIN} 的生成器（浅克隆属正常），未执行 != 通过"; fi

# 10 打死：规则的认法搬进共用库后 design-trace 的行为悄悄变了（它是发版链上的闸）
tr2() { local rc=0; node "$1" "${@:3}" >"$2" 2>&1 || rc=$?; echo "rc=$rc" >>"$2"; }
if git -C "$REPO_ROOT" show "$PIN:.claude/scripts/design-trace.mjs" >"$TMP/old-trace.mjs" 2>/dev/null && [ -s "$TMP/old-trace.mjs" ] && ! grep -qF 'lib/design-rules' "$TMP/old-trace.mjs"; then
  for k in "b:" "b:--json" "n:" "n:--json"; do tr2 "$TMP/old-trace.mjs" "$TMP/to" --root "$TMP/${k%%:*}" ${k#*:}; tr2 "$TRACE" "$TMP/tn" --root "$TMP/${k%%:*}" ${k#*:}
    eq "design-trace 新旧一致（夹具 ${k%%:*} ${k#*:}）：输出逐字节相同、退出码相同（末行 $(tail -1 "$TMP/to")）" "y" "$(cmp -s "$TMP/to" "$TMP/tn" && echo y || echo n)"; done
  eq "对照有效：旧版 design-trace 在带缺口的夹具上退出码 1、没有设计详述的夹具上退出码 0" "rc=1|rc=0" "$(tr2 "$TMP/old-trace.mjs" "$TMP/to" --root "$B"; tail -1 "$TMP/to")|$(tr2 "$TMP/old-trace.mjs" "$TMP/to" --root "$N"; tail -1 "$TMP/to")"
else skip "design-trace 新旧一致：git 里取不到提交 ${PIN} 的 design-trace.mjs（浅克隆属正常），未执行 != 通过"; fi

echo "----- test-readable-design-facts: PASS=$PASS FAIL=$FAIL SKIPPED=$SKIP -----"
[ "$FAIL" -eq 0 ]
