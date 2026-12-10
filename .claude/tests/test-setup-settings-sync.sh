#!/usr/bin/env bash
# risk: high
# test-setup-settings-sync.sh — 红锁 progress.md TODO #129：老项目升级时，模板里已有的框架 hook 的位置（事件 + 所在组 matcher）
#   与字段跟模板同步，用户条目不动，真装点名、幂等，dry-run 计划对得上真装，sh 与 ps1 对等。规则 R1–R8 见 progress.md
#   Decisions 2026-12-08；断言从规则推、不抄实现，期望的位置与字段一律从源模板现读（规则本身就是「跟模板」）。
# 两臂共用夹具与断言：sh 臂被转交给 ps1（Windows Git Bash）或没 jq 时整组 SKIP；ps1 臂现查 pwsh，除「无 jq」那条外全跑。
# 夹具与查询全用 node（Windows 上不一定有 jq）；源与目标全在 mktemp，对本仓只读；独立计数，不 fail-fast。
# 防回归位（修前偶然绿）：c1 的 R6、c4 的空组处置（只管组：拿空的组删掉、本来就空的组与事件不动；拿空的事件删掉归 c8）、
#   c6 的用户组、R8。审查补的四条各守一个单点：c8 拿空的事件删掉、c9 "" 不等于没写、c10 缺的键补上、c11 点名去重。
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
PASS=0; FAIL=0; SKIPN=0
chk() { if [ "$1" = 0 ]; then PASS=$((PASS + 1)); printf '  [PASS] %s\n' "$2"; else FAIL=$((FAIL + 1)); printf '  [FAIL] %s\n' "$2"; fi
  printf '         EXPECT %s\n         GOT    %s\n' "$3" "$4"; }
sk() { SKIPN=$((SKIPN + 1)); printf '  [SKIP] %s\n' "$1"; }
t() { "$@" >/dev/null 2>&1 && echo 0 || echo 1; }
eq() { [ -n "$2" ] && [ "$1" = "$2" ]; }  # 期望值取空（取数坏了）不许蒙混成相等
echo "===== test-setup-settings-sync ====="
command -v node >/dev/null 2>&1 || { sk "整套：没有 node（夹具与断言都靠 node 读写 JSON）"; echo "==== test-setup-settings-sync：PASS=0 FAIL=0 SKIP=1 ===="; exit 0; }
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
SRC="$TMP/src"; mkdir -p "$SRC"; cp "$ROOT/setup.sh" "$ROOT/setup.ps1" "$SRC/"
(cd "$ROOT" && git ls-files -z --cached --others --exclude-standard -- .claude | tar --null -T - -cf -) | (cd "$SRC" && tar -xf -) \
  || { echo "test-setup-settings-sync: 拷贝源 .claude 失败" >&2; exit 1; }
TPL="$SRC/.claude/settings.json"; H="$TMP/q.cjs"
cat >"$H" <<'JS'
const fs = require('fs'), [, , mode, file, code, other] = process.argv;
const rd = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, ''));
// R1 认法：exec 形态 command 为 node，args 恰一个元素（旧写法）或 -e、以 /*cc-base-boot*/ 开头的引导代码、路径三项（#167 的当前写法），
//   路径是最后一项；不带标记的 -e 条目是用户自己写的包装；string 形态无 args、command 是整串；认不出的按 command + args 当用户条目
const nm = h => { const a = h.args, m = 'args' in h
    ? h.command === 'node' && Array.isArray(a) && (a.length === 1 || (a.length === 3 && a[0] === '-e' && typeof a[1] === 'string' && a[1].startsWith('/*cc-base-boot*/')))
      && /^\$\{CLAUDE_PROJECT_DIR\}\/\.claude\/hooks\/([A-Za-z0-9_-]+)\.mjs$/.exec(String(a[a.length - 1]))
    : typeof h.command === 'string' && /^node \.claude\/hooks\/([A-Za-z0-9_-]+)\.mjs$/.exec(h.command);
  return m ? m[1] : null; };
const id = h => nm(h) || [h.command, ...(h.args || [])].join(' ');
const all = s => Object.entries(s.hooks || {}).flatMap(([e, gs]) => gs.flatMap(g => (g.hooks || []).map((h, i) => ({ e, g, h, i }))));
const at = (s, k) => all(s).find(x => id(x.h) === k);
const loc = (s, k) => all(s).filter(x => id(x.h) === k).map(x => x.e + ':' + ('matcher' in x.g ? JSON.stringify(x.g.matcher) : '-')).join(';');
const canon = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(y => [y, x[y]])) : x);
const fields = (s, k) => { const o = { ...(at(s, k) || {}).h }; delete o.command; delete o.args; return canon(o); };
const s = rd(file), o = other ? rd(other) : null;
if (mode === 'mut') { eval(code); fs.writeFileSync(file, JSON.stringify(s, null, 2) + '\n'); } else console.log(String(eval(code)));
JS
q() { node "$H" js "$@" 2>&1 || true; }  # q <json> <表达式> [另一份 json，绑到 o]
fp() { (cd "$1" && { find . -print; find . -type f -exec cksum {} +; } | LC_ALL=C sort | cksum); }
plan() { sed -n "s#^ *\([a-z]*\) *\.claude/$2\$#\1#p" "$1"; }  # 从 dry-run 输出取某个文件的计划动词
inst() {  # inst <目标> <stdout> <stderr> [dry] [string]：按 $A 调安装器，回它的 rc；输出去掉 \r（Windows 上 pwsh 打 CRLF）
  local tg=$1 o=$2 e=$3 d= f= r=0 x; shift 3
  for x in "$@"; do case $x in dry) d=1 ;; string) f=string ;; esac; done
  if [ "$A" = sh ]; then bash "$SRC/setup.sh" ${d:+--dry-run} ${f:+--hook-form $f} "$tg" >"$o" 2>"$e" || r=$?
  else pwsh -NoProfile -ExecutionPolicy Bypass -File "$SRC/setup.ps1" -Target "$tg" ${d:+-DryRun} ${f:+-HookForm $f} >"$o" 2>"$e" || r=$?; fi
  for x in "$o" "$e"; do tr -d '\r' <"$x" >"$x.n" && mv "$x.n" "$x"; done
  return $r
}
fx() {  # fx <名> <dry-run 期望 skip|update|any，- 为不核对> <变异 JS> [base 后缀]：从 $A 臂的 base 造老项目，dry-run 在副本上，真装在原处
  T="$TMP/$A-$1"; S="$T/.claude/settings.json"; cp -a "$TMP/$A-base${4:-}" "$T"; node "$H" mut "$S" "$3"; cp "$S" "$T.pre"
  local f0 p=- rc=0
  if [ "$2" != - ]; then
    cp -a "$T" "$T.d"; f0=$(fp "$T.d"); inst "$T.d" "$T.dout" "$T.derr" dry || true; p=$(plan "$T.dout" settings.json)
    chk "$(t [ "$(fp "$T.d")" = "$f0" ])" "R7($A/$1) dry-run 一个字节都不写进目标" "目录指纹不变：$f0" "$(fp "$T.d")"
  fi
  inst "$T" "$T.out" "$T.err" || rc=$?
  [ "$rc" = 0 ] || chk 1 "夹具($A/$1) 升级本身应成功" "rc=0" "rc=$rc：$(tail -n 3 "$T.err" | tr '\n' ' ')"
  CHG=$(q "$S" 'canon(s) !== canon(o)' "$T.pre")
  [ "$2" = - ] && return 0
  ok=1; { { [ "$p" = skip ] && [ "$CHG" = false ]; } || { [ "$p" = update ] && [ "$CHG" = true ]; }; } && { [ "$2" = any ] || [ "$2" = "$p" ]; } && ok=0
  chk $ok "R7($A/$1) dry-run 的 settings.json 计划对得上真装" "skip ⇔ 真装后 JSON 不变（本夹具应为 $2）" "计划=$p 真装后 JSON 变了=$CHG"
}
same() { E=$(q "$TPL" "$1"); G=$(q "$S" "$1"); chk "$(t eq "$G" "$E")" "$2" "$E" "$G"; }  # 升级后的目标与模板在表达式 $1 上取值相同
r5() { chk "$(t grep -qxF "$R5$1" "$T.err")" "$2" "$R5$1" "$(grep -F "$R5" "$T.err" || echo '（stderr 没有这一行）')"; }  # stderr 恰有这一行点名
for A in sh ps1; do
  echo "--- $A 臂 ---"
  if [ $A = ps1 ] && ! command -v pwsh >/dev/null 2>&1; then sk "ps1 臂整组：没有 pwsh（CI 的 ubuntu 那格有，在那里真跑；windows 格不跑 .sh 测试套）"; continue; fi
  if [ $A = sh ] && ! command -v jq >/dev/null 2>&1; then sk "sh 臂整组：没有 jq（无 jq 那条路不合并，是另一套约定）"; continue; fi
  rc=0; inst "$TMP/$A-base" "$TMP/$A-base.out" "$TMP/$A-base.err" || rc=$?
  if [ $rc != 0 ] || { [ $A = sh ] && grep -q 'cc-base setup (Windows/.ps1)' "$TMP/$A-base.out" "$TMP/$A-base.err"; }; then
    sk "$A 臂整组：首装 rc=$rc 或被转交给了 ps1（$(tail -n 2 "$TMP/$A-base.err" | tr '\n' ' ')）"; continue; fi
  if [ $A = sh ]; then R5='setup: settings.json 按模板同步了框架 hook：'; SEP='、'; else R5='setup: settings.json synced framework hooks to the template: '; SEP=', '; fi
  # c1 + c7b：tdd-gate 所在组的 matcher 落后成 Agent。回模板位置、点名、再装一次不变；dry-run 报 update 且真装 JSON 真变
  fx c1 update "at(s,'tdd-gate').g.matcher = 'Agent'"
  same "loc(s,'tdd-gate')" "R2($A/c1) matcher 落后的 tdd-gate 回到模板的事件与 matcher，全文件恰好一条"
  r5 tdd-gate "R5($A/c1) 真装在 stderr 点名改过的框架 hook"
  cp "$S" "$T.1"; inst "$T" "$T.out2" "$T.err2" || true; N=$(cat "$T.out2" "$T.err2" | grep -cF "$R5" || true)
  chk "$(t eq "$(cmp -s "$S" "$T.1" && echo 同)/$N" 同/0)" "R6($A/c1) 升级完再装一次：settings.json 逐字节不变、不再点名" "同/0（逐字节/点名行数）" "$(cmp -s "$S" "$T.1" && echo 同 || echo 变)/$N"
  # c2：tdd-gate 与用户条目同在 matcher 为 Agent 的组里。只挪 tdd-gate，用户条目留在原组
  fx c2 - "const x = at(s,'tdd-gate'); x.g.matcher = 'Agent'; x.g.hooks.push({ type: 'command', command: 'node scripts/mine.mjs' })"
  same "loc(s,'tdd-gate')" "R2($A/c2) 混合组里的 tdd-gate 挪去模板位置"
  G=$(q "$S" "loc(s,'node scripts/mine.mjs')"); chk "$(t eq "$G" 'PreToolUse:"Agent"')" "R4($A/c2) 用户条目留在原组，matcher 仍是 Agent" 'PreToolUse:"Agent"' "$G"
  # c6 + c7a：当前版本装好，加两种用户条目（同一脚本带额外参数、模板没注册的名字）与一个 permissions 键。
  #   用户组原样；dry-run 报 skip 且真装 JSON 不变；FRAMEWORK-MANIFEST.txt 与源同内容，dry-run 报 skip
  U='{"matcher":"Agent","hooks":[{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/tdd-gate.mjs","--x"]},{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/my-own.mjs"]}]}'
  fx c6 skip "s.hooks.PreToolUse.push($U); s.permissions.additionalDirectories = ['../mine']"
  E=$(q "$TPL" "canon([$U])"); G=$(q "$S" "canon(s.hooks.PreToolUse.filter(g => g.matcher === 'Agent'))")
  chk "$(t eq "$G" "$E")" "R1/R4($A/c6) 两种用户条目连同 Agent 组原样不动" "$E" "$G"
  G=$(plan "$T.dout" FRAMEWORK-MANIFEST.txt); chk "$(t eq "$G" skip)" "R7($A/c7a) FRAMEWORK-MANIFEST.txt 与源同内容，dry-run 报 skip" skip "$G"
  # c3：两条框架条目手改了字段（timeout 改 99、多一个模板没有的键）。字段回模板；点名去重、按字母排
  fx c3 - "Object.assign(at(s,'tdd-gate').h, { timeout: 99, legacy: 1 }); at(s,'auto-push').h.timeout = 99"
  same "fields(s,'auto-push') + fields(s,'tdd-gate')" "R3($A/c3) 位置对的框架条目字段取模板值，模板没有的键删掉"
  r5 "auto-push${SEP}tdd-gate" "R5($A/c3) 改了字段也点名，名字去重、按字母排"
  # c4：stop-gate 被挪到 SubagentStop 自成一组，另有本来就空的组与事件。回 Stop；拿空的组删掉，本来就空的不动
  fx c4 - "const x = at(s,'stop-gate'); x.g.hooks.splice(x.i, 1); s.hooks.SubagentStop.push({ hooks: [x.h] }, { matcher: 'keep', hooks: [] }); s.hooks.SessionEnd = []"
  same "loc(s,'stop-gate')" "R2($A/c4) 放错事件的 stop-gate 回到模板事件"
  E='[{"hooks":[],"matcher":"keep"}] SessionEnd=[]'; G=$(q "$S" "canon(s.hooks.SubagentStop.filter(g => !(g.hooks || []).length)) + ' SessionEnd=' + canon(s.hooks.SessionEnd)")
  chk "$(t eq "$G" "$E")" "R2($A/c4) 拿空的组删掉，本来就空的组与事件不动" "$E" "$G"
  # c5：string 形态装的目标 matcher 落后，不带形态开关升级。回模板位置，全文件仍是 string
  inst "$TMP/$A-bases" "$TMP/$A-bases.out" "$TMP/$A-bases.err" string || true
  fx c5 - "at(s,'tdd-gate').g.matcher = 'Agent'" s
  same "loc(s,'tdd-gate')" "R2($A/c5) string 形态的 tdd-gate 同样回模板位置"
  G=$(node "$T/.claude/scripts/hook-form.mjs" --check --file "$S" 2>&1 || true); chk "$(t eq "$G" string)" "R3($A/c5) 升级后全文件仍是 string 形态" string "$G"
  # c7c / c7d：状态行是老的 bash 形态 / exec 里混进一条 string。sh 真装会归一状态行（要 python3），ps1 不归一，c7c 只判 ⇔；
  #   两臂真装都把 mixed 统一成 string，c7d 应报 update
  fx c7c any "s.statusLine = { type: 'command', command: 'bash .claude/scripts/statusline.sh' }"
  fx c7d update "const h = at(s,'notify').h; delete h.args; h.command = 'node .claude/hooks/notify.mjs'"
  # c8：notify 所在事件整个挪到模板没有的 SessionEnd 下，那个事件里只有它。拿空的事件删掉，notify 回模板事件
  fx c8 - "s.hooks.SessionEnd = s.hooks.Notification; delete s.hooks.Notification"
  same "loc(s,'notify') + ' SessionEnd=' + ('SessionEnd' in s.hooks)" "R2($A/c8) 拿空的事件删掉，框架条目回模板事件"
  # c9：Stop 那一组的 matcher 写成 ""。"" 不等于没写：两条都挪回没写 matcher 的组，"" 那一组拿空即删
  fx c9 - "at(s,'stop-gate').g.matcher = ''"
  same "loc(s,'stop-gate') + ' ' + loc(s,'three-file-sync-gate') + ' 写了 matcher 的 Stop 组=' + canon(s.hooks.Stop.filter(g => 'matcher' in g))" "R2($A/c9) matcher 为空串不等于没写"
  # c10：tdd-gate 少了模板有的 timeout。补回模板值，并点名
  fx c10 - "delete at(s,'tdd-gate').h.timeout"
  same "fields(s,'tdd-gate')" "R3($A/c10) 模板有、条目缺的键补上"
  r5 tdd-gate "R5($A/c10) 补了键也点名"
  # c11：tdd-gate 在两个错位置各一份，模板位置没有。收成模板位置恰好一条，点名只一次
  fx c11 - "const x = at(s,'tdd-gate'); x.g.matcher = 'Agent'; s.hooks.PostToolUse.push({ matcher: 'Task', hooks: [{ ...x.h }] })"
  same "loc(s,'tdd-gate')" "R2($A/c11) 两个错位置的 tdd-gate 收成模板位置恰好一条"
  r5 tdd-gate "R5($A/c11) 同一个名字拿走两次，点名只一次"
  # c12（#167）：下游还是旧写法（args 只有路径），另有三种用户条目——模板没注册的名字照旧写法、另一个照当前写法自带一段代码、
  #   框架名字带额外参数。升级后框架条目的 args 与模板逐字相同、一个名字一条；用户组原样；dry-run 报 update；再装一次逐字节不变
  U2='{"matcher":"Mine","hooks":[{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/my-own.mjs"]},{"type":"command","command":"node","args":["-e","console.log(1)","${CLAUDE_PROJECT_DIR}/.claude/hooks/my-own2.mjs"]},{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/stop-gate.mjs","--x"]}]}'
  fx c12 update "all(s).forEach(x => { if (Array.isArray(x.h.args) && x.h.args.length === 3) x.h.args = [x.h.args[2]] }); s.hooks.PreToolUse.push($U2)"
  FW="all(s).filter(x => nm(x.h) && all(o).some(y => nm(y.h) === nm(x.h))).map(x => nm(x.h) + '=' + canon(x.h.args)).sort().join(' ')"
  E=$(q "$TPL" "$FW" "$TPL"); G=$(q "$S" "$FW" "$TPL")
  chk "$(t eq "$G" "$E")" "R3($A/c12) 旧写法的框架条目升级后 args 与模板逐字相同（引导代码进来了），一个名字一条" "（与模板相同，$(printf '%s' "$E" | wc -c) 字节）" "$([ "$G" = "$E" ] && echo 相同 || printf '%s' "$G" | cut -c1-300)"
  E=$(q "$TPL" "canon([$U2])"); G=$(q "$S" "canon(s.hooks.PreToolUse.filter(g => g.matcher === 'Mine'))")
  chk "$(t eq "$G" "$E")" "R4($A/c12) 三种用户条目连同 Mine 组原样不动（照框架样子写的也不被换成当前写法）" "$E" "$G"
  cp "$S" "$T.1"; inst "$T" "$T.out2" "$T.err2" || true; N=$(cat "$T.out2" "$T.err2" | grep -cF "$R5" || true)
  chk "$(t eq "$(cmp -s "$S" "$T.1" && echo 同)/$N" 同/0)" "R6($A/c12) 升级到新写法后再装一次：settings.json 逐字节不变、不再点名" "同/0（逐字节/点名行数）" "$(cmp -s "$S" "$T.1" && echo 同 || echo 变)/$N"
  # c13（#167 第二轮第 12 条）：下游还是旧写法，stop-gate 那一组里另有一条用户自己写的 -e 包装——不带 /*cc-base-boot*/ 标记、最后一项是框架的
  #   stop-gate、timeout 77 与模板不同。升级后它逐字留在原组（不被认成框架条目改掉、删掉），没有哪一组有两条一模一样的注册
  U3='{"type":"command","command":"node","args":["-e","import(process.argv[1])","${CLAUDE_PROJECT_DIR}/.claude/hooks/stop-gate.mjs"],"timeout":77}'
  fx c13 update "all(s).forEach(x => { if (Array.isArray(x.h.args) && x.h.args.length === 3) x.h.args = [x.h.args[2]] }); at(s,'stop-gate').g.hooks.push($U3)"
  W="canon(all(s).filter(x => (x.h.args || [])[1] === 'import(process.argv[1])').map(x => [x.e, 'matcher' in x.g ? x.g.matcher : '-', x.h]))"
  E=$(q "$T.pre" "$W"); G=$(q "$S" "$W")
  chk "$(t eq "$G" "$E")" "R4($A/c13) 用户自己写的 -e 包装（不带标记、指框架的 stop-gate、timeout 77）逐字留在原组" "$E" "$G"
  G=$(q "$S" "all(s).filter((x, i, A) => A.some((y, j) => j > i && y.g === x.g && canon(y.h) === canon(x.h))).map(x => x.e + ':' + id(x.h)).join(' ') || '无'")
  chk "$(t eq "$G" 无)" "R4($A/c13) 升级后没有哪一组有两条一模一样的注册" 无 "$G"
  [ $A = sh ] || continue
  # 无 jq（sh 臂独有）：PATH 换成只缺 jq 的软链目录，c1 的夹具。真装不合并 settings.json，计划也得对得上
  NJ="$TMP/nojq"; mkdir -p "$NJ"; IFS=:; for d in $PATH; do for f in "$d"/*; do n=${f##*/}; [ "$n" = jq ] || [ -e "$NJ/$n" ] || ln -s "$f" "$NJ/$n" 2>/dev/null || true; done; done; unset IFS
  if (PATH=$NJ; command -v jq >/dev/null 2>&1); then sk "无 jq：造不出只缺 jq 的 PATH，这一条没跑"
  else OP=$PATH; PATH=$NJ; fx nojq any "at(s,'tdd-gate').g.matcher = 'Agent'"; PATH=$OP; fi
done
# R8（防回归位）：同一个源、同一个老项目，sh 与 ps1 升级后 hooks 按 JSON 相同；statusLine 两边本来就不同，不比
for c in c1 c3 c4 c12 c13; do
  if [ -f "$TMP/sh-$c.pre" ] && [ -f "$TMP/ps1-$c.pre" ]; then
    P=$(q "$TMP/sh-$c.pre" 'canon(s.hooks) === canon(o.hooks)' "$TMP/ps1-$c.pre")
    G=$(q "$TMP/sh-$c/.claude/settings.json" 'canon(s.hooks) === canon(o.hooks)' "$TMP/ps1-$c/.claude/settings.json")
    chk "$(t eq "$P/$G" true/true)" "R8($c) 两个安装器升级同一个老项目，hooks 按 JSON 相同" "升级前同/升级后同 = true/true" "$P/$G"
  else sk "R8($c)：sh 与 ps1 两臂没有都跑完（缺 pwsh、没 jq 或 sh 被转交给了 ps1）"; fi
done
echo "==== test-setup-settings-sync：PASS=$PASS FAIL=$FAIL SKIP=$SKIPN ===="
[ "$FAIL" -eq 0 ]
