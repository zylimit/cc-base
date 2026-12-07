#!/usr/bin/env bash
# risk: high
# test-design-trace-structs.sh — 设计详述「数据结构」表的认法与代码位置核对（docs/readable-spec/phase5-design-contract.md H 节，#156）。
# 期望只从 H 节推：句子逐字比，行号用 grep -n 从夹具现数；「老项目不变」拿钉住的提交 e85279e 的旧版 design-trace 逐字节比。
set -eu
REPO=$(cd "$(dirname "$0")/../.." && pwd); S="$REPO/.claude/scripts"; PIN=e85279e; DOC=docs/design/demo-设计.md; NL=$'\n'
echo "===== test-design-trace-structs ====="
command -v node >/dev/null 2>&1 || { echo "test-design-trace-structs: 无 node，未执行 != 通过" >&2; exit 1; }
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
PASS=0; FAIL=0; SKIP=0
eq() { if [ "$2" = "$3" ]; then PASS=$((PASS + 1)); printf '  [PASS] %s\n' "$1"; else FAIL=$((FAIL + 1)); printf '  [FAIL] %s\n' "$1"; fi; printf '         EXPECT %s\n         GOT    %s\n' "$2" "$3"; }
dt() { RC=0; OUT=$(node "$S/design-trace.mjs" --root "$@" 2>&1) || RC=$?; }
nd() { env -u CLAUDE_PROJECT_DIR node "$S/readable-docs.mjs" "$@"; }
L() { grep -n -- "$2" "$1/$DOC" | head -1 | cut -d: -f1; }
hl() { if printf '%s\n' "$OUT" | grep -qxF -- "$1"; then printf y; else printf n; fi; }   # 文字输出里有没有恰好这一整行
sl() { printf '%s\n' "$OUT" | grep -F '[结构]' | while IFS= read -r x; do printf '         | %s\n' "$x"; done; }   # 照抄实得的结构缺口行，红了好对
z() { case "$OUT" in *'缺口 0 条'*) echo "y|$RC" ;; *) echo "n|$RC" ;; esac; }
jn() { node -e "const fs=require('fs'),J=f=>JSON.parse(fs.readFileSync(f,'utf8'));try{console.log($1)}catch(e){console.log('ERR '+e.message)}" "${@:2}"; }
r() { printf '| %s | `id` 单号 | 一份订单 | DM-AA-01 | 库 | %s |\n' "$1" "$2"; }   # 数据结构表的一行：<名称> <代码位置>
# mk <目录> <概述下 1.1 一节> <「4. 已知例外与坑」段的内容> <文末追加>：别处全对（规则有测试标、代码范围有文件），1.2 主流程三步
mk() { mkdir -p "$1/docs/design" "$1/src" "$1/tests"; printf 'class Order:\n    pass\nx = 订单Orde + $Orde\n' >"$1/src/model.py"
  printf '# rule: DM-AA-01\ndef test_cap():\n    pass\n' >"$1/tests/test_m.py"
  printf '%s\n' '# demo 设计详述' '' '> 代码范围：`src/**`, `tests/**`' '' '## 1. 概述' '' "$2" '' '### 1.2 主流程' '' '1. 读入：读文件（DM-AA-01）' \
    '2. 截断：大于上限的截到上限（DM-AA-01）' '3. 写出：写回文件（DM-AA-01）' '' '## 2. 规则（按执行顺序）' '' '#### DM-AA-01 超过上限的值截断到上限' '' \
    '- **规则**：值大于 100 时取 100' '- **测试**：`tests/test_m.py::test_cap`' '' '## 4. 已知例外与坑' '' "$3" '' '## 5. 取代记录' '' "$4" >"$1/$DOC"; }
TB=$(printf '%s\n' '### 1.1 数据结构' '' '| 名称 | 字段 | 含义 | 从哪来 | 到哪去 | 代码位置 |' '|---|---|---|---|---|---|'; r '`Order`' '`src/model.py:Order`'; r Model src/model.py)
echo "── 1 都在（守）──"
A="$TMP/a"; mk "$A" "$TB" '' ''; dt "$A"
eq "1 一行「文件:名字」名字在、一行只写文件 → 缺口 0 条、退出码 0" "y|0" "$(z)"; sl
echo "── 2 四种缺口（红：现在不认这张表）──"
# 文件不在：写成 ./ 开头、\ 分隔，句子里是整理后的 src/lost.py；字段、含义两格还留着 {{…}}、名称与代码位置填好了，照核照报｜名字找不到：
# Orde 只出现在 Order、订单Orde、$Orde 里，都不是完整一个词｜没写代码位置｜../ 走出根：外面那个文件真在、里面真有 Foo，只查「在不在」的实现会漏报
B="$TMP/b"; mk "$B" "$TB$NL$(printf '%s\n' '| `Lost` | {{`id` 记录号}} | {{一份代表什么}} | DM-AA-01 | 库 | `./src\lost.py` |'; r '`Draft`' '`src/model.py:Orde`'; r '`Blank`' ''; r '`Outside`' '`../outside.py:Foo`')" '' ''
printf 'class Foo:\n    pass\n' >"$TMP/outside.py"
E1="数据结构 Lost 的代码位置 src/lost.py 不存在"; E2="数据结构 Draft 的代码位置 src/model.py 里找不到 Orde"
E3="数据结构 Blank 没写代码位置"; E4="数据结构 Outside 的代码位置 ../outside.py 不存在"; W="[结构] ${DOC}:"
dt "$B"
eq "2a 文字输出四句各占一整行（[结构] 路径:行号  句子）；报数行结构那一项 4；退出码 1" "yyyy|缺口 4 条（无测试 0 / 编号不存在 0 / 常量不一致 0 / 结构 4）|1" \
  "$(hl "$W$(L "$B" Lost)  $E1")$(hl "$W$(L "$B" Draft)  $E2")$(hl "$W$(L "$B" Blank)  $E3")$(hl "$W$(L "$B" Outside)  $E4")|$(printf '%s\n' "$OUT" | tail -1)|$RC"; sl
RC=0; node "$S/design-trace.mjs" --root "$B" --json >"$TMP/tb.json" 2>/dev/null || RC=$?
eq "2b --json：四条 kind 都是 structure、id 是名称，按表里的先后；退出码 1" "structure:Lost,structure:Draft,structure:Blank,structure:Outside|1" \
  "$(jn 'J(process.argv[1]).gaps.map(g=>g.kind+":"+g.id).join()' "$TMP/tb.json")|$RC"
echo "── 3 不报的行（守）──"
C="$TMP/c"; mk "$C" "$TB$NL$(r '`{{TraceRecord}}`' '`{{src/module/model.py:TraceRecord}}`'; r '' '')" "$(printf '%s\n' '| 名称 | 代码位置 |' '|---|---|' '| Ghost | src/ghost.py |')" ''; dt "$C"
eq "3 带 {{ 的占位行、名称与代码位置两格都空的续写行、「4. 已知例外与坑」里表头同样有名称与代码位置的表 → 缺口 0 条、退出码 0" "y|0" "$(z)"; sl
echo "── 4 二级标题也认（红）──"
F="$TMP/f"; mk "$F" '' '' "$(printf '%s\n' '## 6. 数据结构' '' '| 名称 | 代码位置 |' '|---|---|' '| Gone | src/gone.py |')"; dt "$F"
eq "4 「## 6. 数据结构」下的表：文件不在报一句；退出码 1" "y|1" "$(hl "$W$(L "$F" Gone)  数据结构 Gone 的代码位置 src/gone.py 不存在")|$RC"; sl
echo "── 5 生成器同一句（红）──"
nd init --root "$B" >/dev/null 2>&1 || true; nd build --facts-json --root "$B" >"$TMP/fb.json" 2>/dev/null || true
eq "5 第 2 条的夹具：build --facts-json 的 designDocs[0].gaps 恰是那四句，与 design-trace --json 的 detail 逐字同、先后同" "$E1|$E2|$E3|$E4#same" \
  "$(jn '((a,b)=>a+"#"+(a===b?"same":"differ"))(J(process.argv[1]).designDocs[0].gaps.join("|"),J(process.argv[2]).gaps.map(g=>g.detail).join("|"))' "$TMP/fb.json" "$TMP/tb.json")"
echo "── 6 步骤图（守）──"
nd init --root "$A" >/dev/null 2>&1 || true; nd build --root "$A" >/dev/null 2>&1 || true
eq "6 主流程三步在章页 design/doc-01/s-01.html 上画成步骤图（figure.steps 带 data-fig）" "y" \
  "$(grep -qF '<figure class="steps" data-fig=' "$A/docs/readable/design/doc-01/s-01.html" 2>/dev/null && echo y || echo n)"
echo "── 7 老项目不变（守）──"
O="$TMP/old"; mkdir -p "$O"
if (cd "$REPO" && git archive "$PIN" .claude/scripts 2>/dev/null) | tar -x -C "$O" 2>/dev/null && [ -f "$O/.claude/scripts/design-trace.mjs" ]; then
  D="$TMP/d"; mk "$D" '' '' ''; rm -rf "${D:?}/tests"   # 没有数据结构表；删掉测试目录 → DM-AA-01 无测试 + tests/** 匹配 0 个文件的结构缺口
  cap() { for j in '' --json; do rc=0; node "$1/design-trace.mjs" --root "$D" $j 2>&1 || rc=$?; echo "rc=$rc"; done; }
  cap "$O/.claude/scripts" >"$TMP/o.txt"; cap "$S" >"$TMP/n.txt"
  eq "7 没有数据结构表、带一条无测试与一条结构缺口的夹具：现在的与提交 ${PIN} 的 design-trace，文字输出、--json、退出码逐字节相同" "y|y|same" \
    "$(grep -q '^\[无测试\]' "$TMP/n.txt" && echo y || echo n)|$(grep -q '^\[结构\]' "$TMP/n.txt" && echo y || echo n)|$([ "$(cksum <"$TMP/o.txt")" = "$(cksum <"$TMP/n.txt")" ] && echo same || echo differ)"
else SKIP=$((SKIP + 1)); echo "  [SKIPPED] 取不到提交 ${PIN}（浅克隆或不在 git 里），「老项目不变」没跑；未执行 != 通过"; fi
echo "===== test-design-trace-structs: PASS=$PASS FAIL=$FAIL SKIPPED=$SKIP ====="
[ "$FAIL" -eq 0 ]
