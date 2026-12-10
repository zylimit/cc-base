#!/usr/bin/env bash
# risk: medium
# test-hook-form.sh — hook-form.mjs 形态互转回归（exec form <-> string form，无依赖 claude CLI）。
# 契约：只转指向 .claude/hooks/<name>.mjs 的两种逐字模板，其余条目原样不动；往返无损（本仓 settings.json
#   --to string 再 --to exec 逐字节回到原样）；幂等；--check 四态 exec / string / mixed / none，mixed 退 1。
#   exec form 的当前写法是 -e、引导代码、钩子路径三项（#167），string 转 exec 写它；旧写法（args 只有路径）与别的版本的
#   引导代码（以 /*cc-base-boot*/ 开头）也认作 exec form，--to exec 不动它们（换成当前写法归安装器按模板同步，HF-T7 / HF-T8）；
#   不带这个标记的 -e 条目是用户自己写的，两向都原样不动（HF-T10，#167 第二轮第 12 条）。期望值里的引导代码
#   一律从 hook-form.mjs 现转出来取（BOOT），不在测试里另抄一份。
# 分级取舍：形态转坏的代价是 Cursor 侧闸全哑或 Claude Code 侧报 hook error，但只在显式 --hook-form string
#   时才走到，所以标 medium，不进 high。往返无损那条是硬约束，拿本仓真 settings 判，不另造。
# 依赖：node（目标机器只保证 node + git + coreutils）。对本仓只读，夹具都在临时目录。
set -u

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
HF="$ROOT/.claude/scripts/hook-form.mjs"
[ -f "$HF" ] || { echo "test-hook-form: 缺 hook-form.mjs" >&2; exit 1; }
command -v node >/dev/null 2>&1 || { echo "SKIPPED: 无 node——hook-form.mjs 跑不了，未执行 != 通过。" >&2; exit 1; }

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

echo "===== test-hook-form ====="

PASS=0
FAIL=0
chk() {
    if [ "$1" -eq 0 ]; then
        PASS=$((PASS + 1)); echo "  [PASS] $2"
    else
        FAIL=$((FAIL + 1)); echo "  [FAIL] $2"
    fi
    echo "         EXPECT $3"
    echo "         GOT    $4"
}

# check <文件> —— 打印「输出/退出码」
check() {
    local out rc=0
    out=$(node "$HF" --check --file "$1" 2>&1) || rc=$?
    printf '%s/%s' "$out" "$rc"
}

# BOOT：hook-form.mjs 写出的引导代码原文，从一份 string form 夹具转出来取；ex <名> 打当前写法的 args 紧凑 JSON，拼期望值用
printf '{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"node .claude/hooks/x.mjs"}]}]}}\n' >"$TMP/boot.json"
node "$HF" --to exec --file "$TMP/boot.json" >/dev/null 2>&1 || true
BOOT=$(node -e 'process.stdout.write(String(JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).hooks.Stop[0].hooks[0].args[1]))' "$TMP/boot.json" 2>/dev/null || true)
[ "${#BOOT}" -gt 100 ] || { echo "test-hook-form: 取不到 hook-form.mjs 写出的引导代码（${#BOOT} 字符）" >&2; exit 1; }
# shellcheck disable=SC2016  # 格式串里的 ${CLAUDE_PROJECT_DIR} 是字面量
ex() { printf '["-e","%s","${CLAUDE_PROJECT_DIR}/.claude/hooks/%s.mjs"]' "$BOOT" "$1"; }

# ---- HF-1 往返无损 ----
cp "$ROOT/.claude/settings.json" "$TMP/rt.json"
node "$HF" --to string --file "$TMP/rt.json" >/dev/null 2>&1
mid=$(check "$TMP/rt.json")
args_left=$(grep -c '"args"' "$TMP/rt.json" || true)
node "$HF" --to exec --file "$TMP/rt.json" >/dev/null 2>&1
chk "$([ "$mid" = "string/0" ] && [ "$args_left" = "0" ] && cmp -s "$TMP/rt.json" "$ROOT/.claude/settings.json" && echo 0 || echo 1)" \
    "HF-1 往返无损：本仓 settings --to string（全 string、零 args）再 --to exec 逐字节回原样" \
    "中途 string/0、args 0 处、回转后 cmp 一致" \
    "中途 $mid、args ${args_left} 处、cmp=$(cmp -s "$TMP/rt.json" "$ROOT/.claude/settings.json" && echo 一致 || echo 不一致)"

# ---- HF-2 --check 四态 ----
cat >"$TMP/mixed.json" <<'EOF'
{
  "statusLine": { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/.claude/scripts/statusline.mjs\"" },
  "hooks": {
    "Stop": [
      {
        "hooks": [
          { "type": "command", "command": "node", "args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/stop-gate.mjs"], "timeout": 5 },
          { "type": "command", "command": "node .claude/hooks/notify.mjs", "asyncRewake": true, "timeout": 10 },
          { "type": "command", "command": "echo user-own" },
          { "type": "command", "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/old-gate.sh", "timeout": 3 },
          { "type": "command", "command": "node", "args": ["/abs/path/.claude/hooks/abs.mjs"] }
        ]
      }
    ]
  }
}
EOF
printf '{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"echo hi"}]}]}}\n' >"$TMP/none.json"
cp "$TMP/mixed.json" "$TMP/to-exec.json"
node "$HF" --to exec --file "$TMP/to-exec.json" >/dev/null 2>&1
cp "$TMP/mixed.json" "$TMP/to-string.json"
node "$HF" --to string --file "$TMP/to-string.json" >/dev/null 2>&1
got="$(check "$TMP/to-exec.json") $(check "$TMP/to-string.json") $(check "$TMP/mixed.json") $(check "$TMP/none.json")"
chk "$([ "$got" = "exec/0 string/0 mixed/1 none/0" ] && echo 0 || echo 1)" \
    "HF-2 --check 四态：exec / string / mixed（退 1）/ none（只有用户条目）" \
    "exec/0 string/0 mixed/1 none/0" "$got"

# ---- HF-3 非框架条目不动 + 其余键与键序 ----
# shellcheck disable=SC2016  # 单引号内是 JS 源码
pick='const s = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8"));
const hs = s.hooks.Stop[0].hooks;
process.stdout.write([JSON.stringify(s.statusLine), ...hs.map((h) => JSON.stringify(h))].join("\n"));'
before=$(node -e "$pick" "$TMP/mixed.json")
after=$(node -e "$pick" "$TMP/to-string.json")
keep_before=$(printf '%s\n' "$before" | sed -n '1p;4p;5p;6p')
keep_after=$(printf '%s\n' "$after" | sed -n '1p;4p;5p;6p')
conv=$(printf '%s\n' "$after" | sed -n '2p')
chk "$([ "$keep_before" = "$keep_after" ] && [ "$conv" = '{"type":"command","command":"node .claude/hooks/stop-gate.mjs","timeout":5}' ] && echo 0 || echo 1)" \
    "HF-3 只转框架两种模板：statusLine / 用户命令 / 历史 .sh / 绝对路径 args 原样不动，转过的键序 type, command, 其余" \
    "四条原样；stop-gate 成 {\"type\":\"command\",\"command\":\"node .claude/hooks/stop-gate.mjs\",\"timeout\":5}" \
    "原样=$([ "$keep_before" = "$keep_after" ] && echo Y || echo N)；stop-gate=$conv"
back=$(node -e "$pick" "$TMP/to-exec.json" | sed -n '3p')
# shellcheck disable=SC2016  # 单引号内是期望值原文：exec form 的 ${CLAUDE_PROJECT_DIR} 本来就是字面量，不该展开
exp_back='{"type":"command","command":"node","args":'"$(ex notify)"',"asyncRewake":true,"timeout":10}'
chk "$([ "$back" = "$exp_back" ] && echo 0 || echo 1)" \
    "HF-3b string 转 exec：写成当前写法（-e、引导代码、路径），args 插在 command 后，其余键按原序（asyncRewake 在 timeout 前）" \
    '{"type":"command","command":"node","args":["-e","<BOOT>","${CLAUDE_PROJECT_DIR}/.claude/hooks/notify.mjs"],"asyncRewake":true,"timeout":10}' "$([ "$back" = "$exp_back" ] && echo 同上 || echo "$back")"

# ---- HF-4 幂等 ----
cp "$TMP/to-string.json" "$TMP/idem.json"
out=$(node "$HF" --to string --file "$TMP/idem.json" 2>&1)
chk "$(cmp -s "$TMP/idem.json" "$TMP/to-string.json" && printf '%s' "$out" | grep -q 'converted=0' && echo 0 || echo 1)" \
    "HF-4 幂等：已是 string 再 --to string，converted=0 且文件逐字节不变" \
    "converted=0、cmp 一致" "$out；cmp=$(cmp -s "$TMP/idem.json" "$TMP/to-string.json" && echo 一致 || echo 不一致)"

# ---- HF-5 --file 与默认路径 ----
mkdir -p "$TMP/proj/.claude"
cp "$TMP/to-exec.json" "$TMP/proj/.claude/settings.json"
r_env=$(CLAUDE_PROJECT_DIR="$TMP/proj" node "$HF" --check 2>&1)
r_cwd=$(cd "$TMP/proj" && env -u CLAUDE_PROJECT_DIR node "$HF" --check 2>&1)
r_file=$(cd "$TMP" && env -u CLAUDE_PROJECT_DIR node "$HF" --check --file "$TMP/to-string.json" 2>&1)
rc_miss=0
node "$HF" --check --file "$TMP/nope.json" >/dev/null 2>&1 || rc_miss=$?
rc_bad=0
node "$HF" --to shell --file "$TMP/idem.json" >/dev/null 2>&1 || rc_bad=$?
chk "$([ "$r_env" = "exec" ] && [ "$r_cwd" = "exec" ] && [ "$r_file" = "string" ] && [ "$rc_miss" -eq 2 ] && [ "$rc_bad" -eq 2 ] && echo 0 || echo 1)" \
    "HF-5 --file 指定路径优先；不给时取 CLAUDE_PROJECT_DIR、再取 cwd；文件不在 / --to 值不对退 2" \
    "env=exec cwd=exec file=string 缺文件 rc=2 坏参数 rc=2" \
    "env=$r_env cwd=$r_cwd file=$r_file 缺文件 rc=$rc_miss 坏参数 rc=$rc_bad"

# ---- HF-T 独立补测（tester，不是作者写的）----
# 以下 fixture 一律由 node JSON.stringify(…, null, 2) 生成，保证是规范格式（往返逐字节无损的前提）。
# shellcheck disable=SC2016  # 单引号内是 JS 源码 / JSON 字面量，${CLAUDE_PROJECT_DIR} 本来就是字面量，不该展开
{
# mkset <文件> <hook JSON>... —— 一个 Stop 组，按序放入给定 hook 条目
mkset() {
    local f="$1"; shift
    node -e 'const hs = process.argv.slice(2).map((s) => JSON.parse(s));
require("node:fs").writeFileSync(process.argv[1], JSON.stringify({ hooks: { Stop: [{ hooks: hs }] } }, null, 2) + "\n");' "$f" "$@"
}
# first_hook <文件> —— 打印第一条 hook 的紧凑 JSON
first_hook() {
    node -e 'process.stdout.write(JSON.stringify(JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).hooks.Stop[0].hooks[0]));' "$1"
}

# ---- HF-T1 边界输入：两个方向都逐字不动 ----
n=0
while IFS='|' read -r label hook; do
    [ -n "$label" ] || continue
    n=$((n + 1)); f="$TMP/b$n.json"
    mkset "$f" "$hook"; cp "$f" "$f.orig"
    o1=$(node "$HF" --to string --file "$f" 2>&1); same1=$(cmp -s "$f" "$f.orig" && echo Y || echo N)
    o2=$(node "$HF" --to exec --file "$f" 2>&1); same2=$(cmp -s "$f" "$f.orig" && echo Y || echo N)
    ok=1
    [ "$same1" = Y ] && [ "$same2" = Y ] && printf '%s' "$o1" | grep -q 'converted=0' && printf '%s' "$o2" | grep -q 'converted=0' && ok=0
    chk "$ok" "HF-T1.$n 边界不动：$label（--to string / --to exec 都不改、converted=0）" \
        "两个方向 cmp 一致、converted=0" "string 后一致=$same1、exec 后一致=$same2；$(printf '%s' "$o1" | grep -o 'converted=[0-9]*')/$(printf '%s' "$o2" | grep -o 'converted=[0-9]*')"
done <<'LIST'
args 两个元素|{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/notify.mjs","--quiet"]}
string 形带参数|{"type":"command","command":"node .claude/hooks/x.mjs --flag"}
Windows 反斜杠路径|{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}\\.claude\\hooks\\x.mjs"]}
绝对路径 args|{"type":"command","command":"node","args":["/opt/proj/.claude/hooks/x.mjs"]}
绝对路径 string 形|{"type":"command","command":"node /opt/proj/.claude/hooks/x.mjs"}
command=node 但 args 空数组|{"type":"command","command":"node","args":[]}
历史 .sh 条目|{"type":"command","command":"\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/x.sh"}
.sh 的 exec 形|{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/x.sh"]}
string 形带尾随空格|{"type":"command","command":"node .claude/hooks/x.mjs "}
-e 但 args 四项|{"type":"command","command":"node","args":["-e","x","${CLAUDE_PROJECT_DIR}/.claude/hooks/x.mjs","--y"]}
--eval 而不是 -e|{"type":"command","command":"node","args":["--eval","x","${CLAUDE_PROJECT_DIR}/.claude/hooks/x.mjs"]}
-e 后面不是字符串|{"type":"command","command":"node","args":["-e",1,"${CLAUDE_PROJECT_DIR}/.claude/hooks/x.mjs"]}
-e 只两项|{"type":"command","command":"node","args":["-e","${CLAUDE_PROJECT_DIR}/.claude/hooks/x.mjs"]}
LIST

# ---- HF-T2 混合文件 ----
mkset "$TMP/m.json" \
    '{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/a.mjs"]}' \
    '{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/b.mjs"],"timeout":5}' \
    '{"type":"command","command":"node .claude/hooks/c.mjs"}' \
    '{"type":"command","command":"echo user"}'
g0=$(check "$TMP/m.json")
o_s=$(node "$HF" --to string --file "$TMP/m.json" 2>&1); g1=$(check "$TMP/m.json")
o_e=$(node "$HF" --to exec --file "$TMP/m.json" 2>&1); g2=$(check "$TMP/m.json")
c_s=$(printf '%s' "$o_s" | grep -o 'converted=[0-9]*'); c_e=$(printf '%s' "$o_e" | grep -o 'converted=[0-9]*')
chk "$([ "$g0" = "mixed/1" ] && [ "$g1" = "string/0" ] && [ "$g2" = "exec/0" ] && [ "$c_s" = "converted=2" ] && [ "$c_e" = "converted=3" ] && echo 0 || echo 1)" \
    "HF-T2 混合文件：mixed/1 → --to string 后 string（converted=2，只数真转的）→ --to exec 后 exec（converted=3，用户条目不计）" \
    "mixed/1 converted=2 string/0 converted=3 exec/0" "$g0 $c_s $g1 $c_e $g2"

# ---- HF-T3 --check 的空输入 ----
printf '{}\n' >"$TMP/e1.json"
printf '{"hooks":{}}\n' >"$TMP/e2.json"
printf '{"statusLine":{"type":"command","command":"node .claude/hooks/x.mjs"}}\n' >"$TMP/e3.json"
printf '{"hooks":{"Stop":{},"Pre":"x","Post":null,"Mid":[{"hooks":"x"},null,{"hooks":[null,1,"s"]}]}}\n' >"$TMP/e4.json"
i=0
for desc in '{}' '{"hooks":{}}' '只有 statusLine（其 command 恰好长得像 string form，也不计）' 'hooks 值不是数组 / 组不合规 / 条目不是对象'; do
    i=$((i + 1)); got=$(check "$TMP/e$i.json")
    chk "$([ "$got" = "none/0" ] && echo 0 || echo 1)" "HF-T3.$i --check：$desc → none、退 0、不崩" "none/0" "$got"
done
mkset "$TMP/e5.json" '{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/a.mjs"]}'
node -e 'const f=process.argv[1],fs=require("node:fs");const d=JSON.parse(fs.readFileSync(f,"utf8"));d.hooks.Stop2={};fs.writeFileSync(f,JSON.stringify(d,null,2)+"\n");' "$TMP/e5.json"
got=$(check "$TMP/e5.json")
chk "$([ "$got" = "exec/0" ] && echo 0 || echo 1)" "HF-T3.5 非数组事件（Stop2: {}）不拖垮同文件里正常的 exec 条目" "exec/0" "$got"

# ---- HF-T4 参数错误：退 2 且不写文件 ----
cp "$TMP/m.json" "$TMP/pe.json"; node "$HF" --to string --file "$TMP/pe.json" >/dev/null 2>&1
mkset "$TMP/pe2.json" '{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/a.mjs"]}' '{"type":"command","command":"node .claude/hooks/c.mjs"}'
for pf in "$TMP/pe.json" "$TMP/pe2.json"; do cp "$pf" "$pf.orig"; done
sleep 1
j=0
for argset in "--to shell" "--file F --to" "--check --to exec" "--check --to string" "--file /nonexistent/x.json --to string" "--bogus" "--to exec --bogus" "--check --file"; do
    j=$((j + 1)); rc=0; err=""
    for pf in "$TMP/pe.json" "$TMP/pe2.json"; do
        # shellcheck disable=SC2086  # 有意按词拆分
        a=$(echo "$argset" | sed "s#F#$pf#"); [ "${argset#*--file F}" != "$argset" ] || a="$a --file $pf"
        [ "${argset#--file /nonexistent}" != "$argset" ] && a="$argset"
        # shellcheck disable=SC2086
        node "$HF" $a >/dev/null 2>"$TMP/err.txt"; r=$?
        [ "$r" -eq 2 ] || rc=$r
        [ -s "$TMP/err.txt" ] || err="无stderr"
        cmp -s "$pf" "$pf.orig" || err="$err 文件被改($pf)"
    done
    chk "$([ "$rc" -eq 0 ] && [ -z "$err" ] && echo 0 || echo 1)" "HF-T4.$j 参数错误「$argset」→ 退 2、stderr 有说明、两份夹具逐字节不变" "rc=2、有 stderr、cmp 一致" "非2的rc=$rc 问题=${err:-无}"
done

# ---- HF-T5 其余键保真 ----
mkset "$TMP/k.json" \
    '{"type":"command","command":"node","args":'"$(ex a)"',"note":"x","meta":{"a":[1,2]},"timeout":0,"asyncRewake":false,"matcher":"Bash"}' \
    '{"type":"command","command":"node","args":'"$(ex b)"',"timeout":0,"zeta":null,"alpha":{"b":{"c":[]}}}'
cp "$TMP/k.json" "$TMP/k.orig"
node "$HF" --to string --file "$TMP/k.json" >/dev/null 2>&1
mid_first=$(first_hook "$TMP/k.json")
node "$HF" --to exec --file "$TMP/k.json" >/dev/null 2>&1
chk "$(cmp -s "$TMP/k.json" "$TMP/k.orig" && [ "$mid_first" = '{"type":"command","command":"node .claude/hooks/a.mjs","note":"x","meta":{"a":[1,2]},"timeout":0,"asyncRewake":false,"matcher":"Bash"}' ] && echo 0 || echo 1)" \
    "HF-T5 其余键保真：note / 嵌套 meta / timeout:0 / asyncRewake:false / null / 空数组 往返逐字节不变，中间态键序 type, command, 其余按原序" \
    '中间态 {"type":"command","command":"node .claude/hooks/a.mjs","note":"x","meta":{"a":[1,2]},"timeout":0,"asyncRewake":false,"matcher":"Bash"}；往返 cmp 一致' \
    "中间态 $mid_first；cmp=$(cmp -s "$TMP/k.json" "$TMP/k.orig" && echo 一致 || echo 不一致)"

# type 缺失：rebuild 有意补成 "command" 并放首位（这是有意补齐，不是原样保留）
mkset "$TMP/nt1.json" '{"command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/a.mjs"],"timeout":7}'
mkset "$TMP/nt2.json" '{"timeout":7,"command":"node .claude/hooks/a.mjs"}'
node "$HF" --to string --file "$TMP/nt1.json" >/dev/null 2>&1; r1=$(first_hook "$TMP/nt1.json")
node "$HF" --to exec --file "$TMP/nt2.json" >/dev/null 2>&1; r2=$(first_hook "$TMP/nt2.json")
chk "$([ "$r1" = '{"type":"command","command":"node .claude/hooks/a.mjs","timeout":7}' ] && echo 0 || echo 1)" \
    "HF-T5b type 缺失的 exec 条目 --to string：type 补成 command 且在首位（有意补齐）" \
    '{"type":"command","command":"node .claude/hooks/a.mjs","timeout":7}' "$r1"
exp_r2='{"type":"command","command":"node","args":'"$(ex a)"',"timeout":7}'
chk "$([ "$r2" = "$exp_r2" ] && echo 0 || echo 1)" \
    "HF-T5c type 缺失且 timeout 在 command 前的 string 条目 --to exec：type 补齐置首，command / args（当前写法）紧随，timeout 殿后" \
    '{"type":"command","command":"node","args":["-e","<BOOT>","${CLAUDE_PROJECT_DIR}/.claude/hooks/a.mjs"],"timeout":7}' "$([ "$r2" = "$exp_r2" ] && echo 同上 || echo "$r2")"

# ---- HF-T6 无改动不写文件 ----
mkset "$TMP/w-s.json" '{"type":"command","command":"node .claude/hooks/a.mjs"}' '{"type":"command","command":"echo u"}'
mkset "$TMP/w-e.json" '{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/a.mjs"]}'
mt_s=$(stat -c %y "$TMP/w-s.json"); mt_e=$(stat -c %y "$TMP/w-e.json")
sleep 1.1
o_ws=$(node "$HF" --to string --file "$TMP/w-s.json" 2>&1); o_we=$(node "$HF" --to exec --file "$TMP/w-e.json" 2>&1)
mt_s2=$(stat -c %y "$TMP/w-s.json"); mt_e2=$(stat -c %y "$TMP/w-e.json")
chk "$([ "$mt_s" = "$mt_s2" ] && [ "$mt_e" = "$mt_e2" ] && printf '%s\n%s\n' "$o_ws" "$o_we" | grep -c 'converted=0' | grep -q '^2$' && echo 0 || echo 1)" \
    "HF-T6 已是目标形态：--to 同形态 converted=0 且 mtime（纳秒）前后相同，即没有写文件" \
    "两个文件 mtime 不变、各 converted=0" "string 文件 mtime 变=$([ "$mt_s" = "$mt_s2" ] && echo 否 || echo 是)；exec 文件 mtime 变=$([ "$mt_e" = "$mt_e2" ] && echo 否 || echo 是)；$(printf '%s' "$o_ws" | grep -o 'converted=[0-9]*') $(printf '%s' "$o_we" | grep -o 'converted=[0-9]*')"

# ---- HF-T7 旧写法（args 只有路径）：认作 exec，--to exec 不动；--to string 照转，转回来是当前写法、其余键按原序 ----
mkset "$TMP/old.json" '{"type":"command","command":"node","args":["${CLAUDE_PROJECT_DIR}/.claude/hooks/a.mjs"],"asyncRewake":true,"timeout":3}'
cp "$TMP/old.json" "$TMP/old.orig"
g7=$(check "$TMP/old.json"); o7=$(node "$HF" --to exec --file "$TMP/old.json" 2>&1); s7=$(cmp -s "$TMP/old.json" "$TMP/old.orig" && echo Y || echo N)
node "$HF" --to string --file "$TMP/old.json" >/dev/null 2>&1; m7=$(first_hook "$TMP/old.json")
node "$HF" --to exec --file "$TMP/old.json" >/dev/null 2>&1; f7=$(first_hook "$TMP/old.json")
e7='{"type":"command","command":"node","args":'"$(ex a)"',"asyncRewake":true,"timeout":3}'
chk "$([ "$g7" = exec/0 ] && [ "$s7" = Y ] && printf '%s' "$o7" | grep -q 'converted=0' && [ "$m7" = '{"type":"command","command":"node .claude/hooks/a.mjs","asyncRewake":true,"timeout":3}' ] && [ "$f7" = "$e7" ] && echo 0 || echo 1)" \
    "HF-T7 旧写法认作 exec：--check 报 exec、--to exec 不动（converted=0、逐字节不变）；--to string 照转，再 --to exec 是当前写法" \
    "exec/0｜不动=Y converted=0｜中间 string form｜转回当前写法" \
    "${g7}｜不动=$s7 $(printf '%s' "$o7" | grep -o 'converted=[0-9]*')｜中间 ${m7}｜转回$([ "$f7" = "$e7" ] && echo 当前写法 || echo "：$f7")"

# ---- HF-T8 别的版本的引导代码（-e、以 /*cc-base-boot*/ 开头的另一段代码、框架路径）：认作 exec，--to exec 不动；--to string 照转 ----
mkset "$TMP/ov.json" '{"type":"command","command":"node","args":["-e","/*cc-base-boot*/import(process.argv[1])","${CLAUDE_PROJECT_DIR}/.claude/hooks/a.mjs"],"timeout":5}'
cp "$TMP/ov.json" "$TMP/ov.orig"
g8=$(check "$TMP/ov.json"); o8=$(node "$HF" --to exec --file "$TMP/ov.json" 2>&1); s8=$(cmp -s "$TMP/ov.json" "$TMP/ov.orig" && echo Y || echo N)
node "$HF" --to string --file "$TMP/ov.json" >/dev/null 2>&1; m8=$(first_hook "$TMP/ov.json")
chk "$([ "$g8" = exec/0 ] && [ "$s8" = Y ] && printf '%s' "$o8" | grep -q 'converted=0' && [ "$m8" = '{"type":"command","command":"node .claude/hooks/a.mjs","timeout":5}' ] && echo 0 || echo 1)" \
    "HF-T8 别的版本的引导代码（带标记）认作 exec：--check 报 exec、--to exec 不动；--to string 转成 string form" \
    'exec/0｜不动=Y converted=0｜{"type":"command","command":"node .claude/hooks/a.mjs","timeout":5}' \
    "${g8}｜不动=$s8 $(printf '%s' "$o8" | grep -o 'converted=[0-9]*')｜$m8"

# ---- HF-T9 当前写法另一向往返：string → exec → string 逐字节回原样（exec → string → exec 由 HF-1 拿本仓 settings 判）----
mkset "$TMP/rt2.json" '{"type":"command","command":"node .claude/hooks/a.mjs","note":"x","timeout":0}' '{"type":"command","command":"echo u"}'
cp "$TMP/rt2.json" "$TMP/rt2.orig"
node "$HF" --to exec --file "$TMP/rt2.json" >/dev/null 2>&1; m9=$(first_hook "$TMP/rt2.json")
node "$HF" --to string --file "$TMP/rt2.json" >/dev/null 2>&1
e9='{"type":"command","command":"node","args":'"$(ex a)"',"note":"x","timeout":0}'
chk "$(cmp -s "$TMP/rt2.json" "$TMP/rt2.orig" && [ "$m9" = "$e9" ] && echo 0 || echo 1)" \
    "HF-T9 string → exec → string 逐字节回原样，中间态是当前写法" \
    "中间态当前写法、cmp 一致" "中间态$([ "$m9" = "$e9" ] && echo 当前写法 || echo "：$m9")、cmp=$(cmp -s "$TMP/rt2.json" "$TMP/rt2.orig" && echo 一致 || echo 不一致)"

# ---- HF-T10 用户自己写的 -e 包装（不带 /*cc-base-boot*/ 标记、最后一项是框架路径，#167 第二轮第 12 条）：不是框架条目——--check 不数它，
#      --to string 再 --to exec 都逐字留着；同文件里 string form 的框架条目照转 ----
U10='{"type":"command","command":"node","args":["-e","import(process.argv[1])","${CLAUDE_PROJECT_DIR}/.claude/hooks/a.mjs"],"timeout":7}'
mkset "$TMP/uw.json" "$U10" '{"type":"command","command":"node .claude/hooks/b.mjs"}'
g10=$(check "$TMP/uw.json"); node "$HF" --to string --file "$TMP/uw.json" >/dev/null 2>&1; m10=$(first_hook "$TMP/uw.json")
node "$HF" --to exec --file "$TMP/uw.json" >/dev/null 2>&1; f10=$(first_hook "$TMP/uw.json"); c10=$(check "$TMP/uw.json")
chk "$([ "$g10" = string/0 ] && [ "$m10" = "$U10" ] && [ "$f10" = "$U10" ] && [ "$c10" = exec/0 ] && echo 0 || echo 1)" \
    "HF-T10 用户自己写的 -e 包装不是框架条目：--check 不数它；--to string、再 --to exec 后它都逐字不变；同文件的 b 照转成 exec" \
    "string/0｜--to string 后原样｜--to exec 后原样｜exec/0" \
    "${g10}｜$([ "$m10" = "$U10" ] && echo 原样 || echo "$m10")｜$([ "$f10" = "$U10" ] && echo 原样 || echo "$f10")｜${c10}"
}

echo ""
echo "==== test-hook-form：PASS=$PASS FAIL=$FAIL ===="
[ "$FAIL" -eq 0 ] || { echo "test-hook-form: failed" >&2; exit 1; }
echo "test-hook-form: passed"
