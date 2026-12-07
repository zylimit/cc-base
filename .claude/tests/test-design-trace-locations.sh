#!/usr/bin/env bash
# risk: high
# test-design-trace-locations.sh — 设计详述表格的拆格与代码位置核对的残留修（docs/readable-spec/phase5-design-contract.md H 节「残留修」，#163）。
# 期望只从 H 节「认法」「核对」与 design-trace 已有的常量句子推：句子逐字比，行号用 grep -n 从夹具现数；大小写两条改动前 Linux 报、不分大小写的 Mac 盘不报，契约要两边都报；第 8 条（盘名与文档的规范化写法不同）只在 Mac 跑。
set -eu
REPO=$(cd "$(dirname "$0")/../.." && pwd); DOC=docs/design/demo-设计.md; OS=$(uname); NFC=$(printf 'caf\303\251'); NFD=$(printf 'cafe\314\201'); OC=$(printf 'ol\303\251'); OD=$(printf 'ole\314\201')   # café、olé 各自的 NFC 与 NFD 写法
echo "===== test-design-trace-locations ====="
command -v node >/dev/null 2>&1 || { echo "test-design-trace-locations: 无 node，未执行 != 通过" >&2; exit 1; }
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
PASS=0; FAIL=0; SKIP=0
eq() { if [ "$2" = "$3" ]; then PASS=$((PASS + 1)); printf '  [PASS] %s\n' "$1"; else FAIL=$((FAIL + 1)); printf '  [FAIL] %s\n' "$1"; fi; printf '         EXPECT %s\n         GOT    %s\n' "$2" "$3"; }
W() { printf '%s %s:%s  ' "$1" "$DOC" "$(grep -nF -- "$2" "$T/$DOC" | head -1 | cut -d: -f1)"; }   # 「[类] 路径:行号  」，行号取夹具里头一个带 $2 的行
hl() { if printf '%s\n' "$OUT" | grep -qxF -- "$1"; then printf y; else printf n; fi; }   # 文字输出里有没有恰好这一整行
no() { case "$OUT" in *'缺口 '*) x=$(printf '%s\n' "$OUT" | grep -F -- "$1" || true); printf '%s' "${x:-无}" ;; *) printf '没跑完 rc=%s' "$RC" ;; esac; }   # 提到 $1 的输出行，没有写「无」
r() { printf '| %s | %s | 一份 | DM-AA-01 | 库 | %s |\n' "$@"; }   # 数据结构表的一行：<名称> <字段> <代码位置>
pf() { node -e 'const fs=require("fs"),p=require("path"),[d,s,c]=process.argv.slice(1);console.log(fs.readdirSync(d).filter((n)=>n.startsWith(s)).sort().map((n)=>[...p.parse(n).name].map((x)=>x.codePointAt(0).toString(16)).join(" ")+(fs.existsSync(p.join(d,c+p.extname(n)))?"+":"-")).join("|"))' "$T/src" "$@"; }   # 夹具自证 pf <前缀> <另一种写法>：盘上以前缀起头的名字的码位，换成另一种写法的路径 existsSync 为真写 +
mkdir -p "$T/docs/design" "$T/src" "$T/tests"; printf '# rule: DM-AA-01\ndef test_cap():\n    pass\n' >"$T/tests/test_m.py"
printf '%s\n' 'export type Status = "open" | "closed";' >"$T/src/model.ts"; printf 'pub struct Point;\n' >"$T/src/geo.rs"; printf 'pub struct Foo;\n' >"$T/src/a.rs"
printf '%s\n' 'CAP = 100' 'LIM = 5' 'SEP = "a|b"' >"$T/src/limits.py"
printf '%s\n' '# demo 设计详述' '' '> 代码范围：`src/**`, `tests/**`' '' '## 1. 概述' '' '### 1.1 数据结构' '' '| 名称 | 字段 | 含义 | 从哪来 | 到哪去 | 代码位置 |' '|---|---|---|---|---|---|' \
  "$(r Status 'open \| closed' '`src/model.ts:Status`'; r Kind 'a \| b' src/model.ts:Kind; r Point x src/Geo.rs; r Grid x SRC/geo.rs; r Foo x 'src/a.rs：Foo'; r Bar x 'src/a.rs：Baz'; r Pending x '{{代码位置}}'; r '{{名称}}' x src/gone.rs; [ "$OS" != Darwin ] || { r Cafe x "src/$NFC.rs:Cafe"; r Ole x "src/$OD.rs:Ole"; })" \
  '' '## 2. 规则（按执行顺序）' '' '#### DM-AA-01 超过上限的值截断到上限' '' '- **规则**：值大于 100 时取 100' '- **测试**：`tests/test_m.py::test_cap`' '' '## 3. 常量表' '' '| 常量名 | 值 | 代码位置 | 含义 | 用于 |' '|---|---|---|---|---|' \
  '| SEP | "a\|b" | src/limits.py | 分隔符 | DM-AA-01 |' '| GLUE | "x\|y" | src/a.rs | 连接符 | DM-AA-01 |' '| CAP | 100 | src/Limits.py | 上限 | DM-AA-01 |' '| LIM | 5 | SRC/limits.py | 下限 | DM-AA-01 |' >"$T/$DOC"
[ "$OS" != Darwin ] || { printf 'pub struct Cafe;\n' >"$T/src/$NFD.rs"; printf 'K = 1\n' >"$T/src/$NFD.py"; printf 'pub struct Ole;\n' >"$T/src/$OC.rs"; printf 'J = 2\n' >"$T/src/$OC.py"   # Mac：café 盘名按 NFD 建、olé 按 NFC 建
  printf '| K | 1 | src/%s.py | 常 | DM-AA-01 |\n| J | 2 | src/%s.py | 常 | DM-AA-01 |\n' "$NFC" "$OD" >>"$T/$DOC"; }   # 文档反过来写：café 写 NFC、olé 写 NFD
RC=0; OUT=$(node "$REPO/.claude/scripts/design-trace.mjs" --root "$T" 2>&1) || RC=$?
echo "  design-trace 退出码 ${RC}，实得缺口行（红了好对）："; printf '%s\n' "$OUT" | grep -F -e '[结构]' -e '[常量不一致]' | sed 's/^/         | /'
eq "1 字段格写 open \| closed、代码位置对的 Status 不报（红：竖线拆错格，假报不存在）；同样写 \| 的 Kind 取对格照核，报找不到" "无|y" "$(no Status)|$(hl "$(W '[结构]' Kind)数据结构 Kind 的代码位置 src/model.ts 里找不到 Kind")"
eq "2 常量值格写 \"a\|b\"、代码位置与值都对的 SEP 不报（红）；同样写 \| 的 GLUE 取对格照核，报找不到定义" "无|y" "$(no SEP)|$(hl "$(W '[常量不一致]' GLUE)常量 GLUE：在 src/a.rs 里找不到定义")"
eq "3 数据结构代码位置大小写写错（文件名 src/Geo.rs、目录 SRC/geo.rs）各报不存在（Mac 红、Linux 绿）" "yy" "$(hl "$(W '[结构]' Geo.rs)数据结构 Point 的代码位置 src/Geo.rs 不存在")$(hl "$(W '[结构]' SRC/geo)数据结构 Grid 的代码位置 SRC/geo.rs 不存在")"
eq "4 常量代码位置大小写写错（文件名 src/Limits.py、目录 SRC/limits.py）各报不存在（Mac 红、Linux 绿）" "yy" "$(hl "$(W '[常量不一致]' Limits.py)常量 CAP：代码位置 src/Limits.py 不存在")$(hl "$(W '[常量不一致]' SRC/limits)常量 LIM：代码位置 SRC/limits.py 不存在")"
eq "5 src/a.rs：Foo 在全角冒号处分开、文件里有 Foo，不报（红：整串当文件）；src/a.rs：Baz 照分开核，报找不到 Baz" "无|y" "$(no Foo)|$(hl "$(W '[结构]' Baz)数据结构 Bar 的代码位置 src/a.rs 里找不到 Baz")"
eq "6 名称是真的、代码位置是 {{代码位置}}，报没写代码位置（红：整行不核）" "y" "$(hl "$(W '[结构]' Pending)数据结构 Pending 没写代码位置")"
eq "7 名称是 {{名称}} 的行，代码位置写着不存在的 src/gone.rs，照旧不报（守）" "无" "$(no "$(W '' gone.rs)")"
if [ "$OS" = Darwin ]; then eq "8 盘名与文档的规范化写法不同、代码位置都指对了：盘上 NFD 文档 NFC（src/café.rs、.py）与盘上 NFC 文档 NFD（src/olé.rs、.py），夹具自证（盘名码位、换另一种写法的路径 existsSync 为真）之后，四句都不报（两边先规范成 NFC 再比）" \
  "63 61 66 65 301+|63 61 66 65 301+|6f 6c e9+|6f 6c e9+|无|无|无|无" "$(pf caf "$NFC")|$(pf ol "$OD")|$(no '数据结构 Cafe ')|$(no '常量 K：')|$(no '数据结构 Ole ')|$(no '常量 J：')"
else SKIP=$((SKIP + 1)); echo "  [SKIPPED] 8 盘名与文档的规范化写法不同的代码位置（${OS}）：造不出 Mac 盘不分规范化的查名，未执行 != 通过"; fi
echo "===== test-design-trace-locations: PASS=$PASS FAIL=$FAIL SKIPPED=$SKIP ====="
[ "$FAIL" -eq 0 ]
