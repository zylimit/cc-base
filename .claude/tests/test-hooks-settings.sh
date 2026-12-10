#!/usr/bin/env bash
# risk: high
# test-hooks-settings.sh — 注册面回归：settings.json 的 hook 必须是两种合法形态之一、全文件同一形态，
#   且指到的文件真实存在。exec form = command "node"，args 最后一项 `${CLAUDE_PROJECT_DIR}/.claude/hooks/<name>.mjs`，
#   前面是 -e 与引导代码（框架默认，#167 的当前写法；旧写法 args 只有路径一项，也认）；string form = command `node .claude/hooks/<name>.mjs`、没有 args 键（Cursor 不认 args，
#   setup --hook-form string 才生成）。两种混着挂说明转换半路断了，一样判红。
#
# 分级取舍（2026-09-10 测试预算表）：注册面判错的代价是「每次事件报一次 hook error」，
#   吵但不致命，所以只留两条主判据——形态（两种之一且全文件统一）与落地（文件在）。
#   timeout/matcher 逐条对拍、statusLine、零 .sh/.ps1 残留、node --check 那批穷举不再养；
#   两侧集合对拍归 test-hook-parity.sh。唯一留下的 matcher 断言是 tdd-gate 挂在哪个事件组：
#   它挂错组不是吵一声，是闸整条失效——挂 Bash 那版只能靠猜命令文本，猜不到派 Sub-Agent 这件事。
#   2026-12-10 由 low 改 high（#167 审查 F6）：HS-5、HS-6 锁的是「正常会话里钩子行为不变」，引导代码一坏就是全部闸无声失效，日常要跑。
#
# #167 加两条：HS-5 exec form 的每一条都是当前写法、引导代码逐字相同且就是 hook-form.mjs 写出的那一份（日后改一处漏一处
#   在这里红）；HS-6 探针——引导代码跑钩子之前把进程整理成直接 node <钩子> 时的样子（argv、CLAUDE_PROJECT_DIR，
#   以及 -e 留下的 execArgv、process._eval 与五个全局名），变量指对时与直接起逐字节相同。test-hook-locate.sh 的红套测不出
#   这几样：注册的钩子没有一道读它们。
# 依赖：node（解析 JSON，故意不用 jq——目标机器只保证 node + git + coreutils）。
# 纪律：对本仓只读；每条断言打印 EXPECT / GOT，判定不依赖措辞。
set -eu

ROOT=$(cd "$(dirname "$0")/../.." && pwd)
SETTINGS="$ROOT/.claude/settings.json"

echo "===== test-hooks-settings ====="

if ! command -v node >/dev/null 2>&1; then
    echo "SKIPPED: 无 node——settings.json 解析不了，未执行 != 通过。" >&2
    exit 1
fi

PASS=0
FAIL=0
TMP=$(cd "$(mktemp -d)" && pwd -P)  # 真路径：探针在当前目录往上找到的项目根是 process.cwd() 给的真路径（Mac 的 /var 是软链）
trap 'rm -rf "${TMP:?}"' EXIT

# chk <判定 0=过/1=不过> <标题> <EXPECT 描述> <GOT 描述>
chk() {
    if [ "$1" -eq 0 ]; then
        PASS=$((PASS + 1)); echo "  [PASS] $2"
    else
        FAIL=$((FAIL + 1)); echo "  [FAIL] $2"
    fi
    echo "         EXPECT $3"
    echo "         GOT    $4"
}

# sq <js 表达式> —— 在 settings.json 上求值，打印结果。作用域里可用：s（整份 settings）、
# entries（[{ev, matcher, h}] 展平的 hook 条目）、ROOT、fs / path、nameOf、formOf、hookPath。
sq() {
    # shellcheck disable=SC2016  # 单引号内是要喂给 node -e 的 JS 源码，故意不让 shell 展开其中的 $ 记号
    node -e '
const fs = require("node:fs");
const path = require("node:path");
const ROOT = process.argv[1];
const s = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const entries = [];
for (const ev of Object.keys(s.hooks || {})) {
  for (const g of (s.hooks[ev] || [])) {
    for (const h of (g.hooks || [])) entries.push({ ev: ev, matcher: g.matcher || "", h: h });
  }
}
// argsPath：exec form 的钩子路径在 args 最后一项（旧写法只有它一项，当前写法前面是 -e 与引导代码）
const argsPath = (h) => Array.isArray(h.args) && h.args.length ? String(h.args[h.args.length - 1]) : "";
const nameOf = (h) => {
  const a = argsPath(h) || String(h.command || "");
  const m = a.match(/hooks[\/\\]([A-Za-z0-9_-]+)\.(mjs|sh|ps1)$/);
  return m ? m[1] : "?";
};
// formOf：exec / string / bad。与 hook-form.mjs 同口径，只认逐字模板：exec form 的 args 是路径一项（旧写法）或
//   -e、以 /*cc-base-boot*/ 开头的引导代码、路径三项（当前写法；不带标记的 -e 条目是用户自己写的包装，不算框架形态）。
const formOf = (h) => {
  const a = Array.isArray(h.args) ? h.args : [];
  if (h.command === "node" && (a.length === 1 || (a.length === 3 && a[0] === "-e" && typeof a[1] === "string" && a[1].startsWith("/*cc-base-boot*/"))) &&
      /^\$\{CLAUDE_PROJECT_DIR\}\/\.claude\/hooks\/[A-Za-z0-9_-]+\.mjs$/.test(argsPath(h))) return "exec";
  if (!("args" in h) && /^node \.claude\/hooks\/[A-Za-z0-9_-]+\.mjs$/.test(String(h.command || ""))) return "string";
  return "bad";
};
// hookPath：exec form 取 args 最后一项换掉占位符，string form 取 node 后面那段按项目根拼。
const hookPath = (h) => formOf(h) === "string"
  ? path.join(ROOT, String(h.command).slice(5))
  : argsPath(h).split("${CLAUDE_PROJECT_DIR}").join(ROOT);
process.stdout.write(String(eval(process.argv[3])));
' "$ROOT" "$SETTINGS" "$1"
}

# ---------------------------------------------------------------------------
echo ""

N=$(sq 'entries.length')
chk "$([ "${N:-0}" -gt 0 ] && echo 0 || echo 1)" \
    "HS-1 settings.json 是合法 JSON 且能展平出 hook 条目（展不出 = 下面两条空转全绿）" \
    "至少 1 条 hook 条目" "$N 条"

BAD_CMD=$(sq 'entries.filter(e => formOf(e.h) === "bad").map(e => e.ev + ":" + nameOf(e.h)).join(" ") || "无"')
FORMS=$(sq '[...new Set(entries.map(e => formOf(e.h)).filter(f => f !== "bad"))].sort().join("+") || "无"')
chk "$([ "$BAD_CMD" = "无" ] && { [ "$FORMS" = "exec" ] || [ "$FORMS" = "string" ]; } && echo 0 || echo 1)" \
    "HS-2 每条 hook 都是 exec form 或 string form、全文件同一形态，零条 .sh/.ps1（混挂 = 转换半路断了）" \
    "零条不合法形态，形态恰好一种（exec 或 string）" "形态：$FORMS；违规：$BAD_CMD"

BAD_ARG=$(sq 'entries.filter(e => formOf(e.h) !== "bad" && !fs.existsSync(hookPath(e.h))).map(e => nameOf(e.h) + "<-" + hookPath(e.h)).join(" ") || "无"')
chk "$([ "$BAD_ARG" = "无" ] && echo 0 || echo 1)" \
    "HS-3 每条 hook 指向的文件真实存在（exec form 看 args 最后一项，string form 看 command；注册了但没装 = 每次事件都报 hook error）" \
    "零个指空的 hook 路径" "指空：$BAD_ARG"

TD_WIRE=$(sq 'entries.filter(e => nameOf(e.h) === "tdd-gate").map(e => e.ev + "/" + (e.matcher || "<空>")).sort().join(" ") || "没注册"')
chk "$([ "$TD_WIRE" = "PreToolUse/Agent|Task" ] && echo 0 || echo 1)" \
    "HS-4 tdd-gate 恰好挂在 PreToolUse 的 Agent|Task 组、不在 Bash 组（派 implementer 走子代理工具，Claude Code 叫 Agent、Cursor 叫 Task，永远不经过命令行）" \
    "恰好一条 PreToolUse/Agent|Task" "实际：$TD_WIRE"

# HS-5（#167）：引导代码一处说了算。BOOT 从 hook-form.mjs 现转一条 string form 取，不在测试里另抄
printf '{"hooks":{"Stop":[{"hooks":[{"type":"command","command":"node .claude/hooks/x.mjs"}]}]}}\n' >"$TMP/boot.json"
node "$ROOT/.claude/scripts/hook-form.mjs" --to exec --file "$TMP/boot.json" >/dev/null 2>&1 || true
BOOT=$(node -e 'process.stdout.write(String(JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).hooks.Stop[0].hooks[0].args[1]))' "$TMP/boot.json" 2>/dev/null || true)
export BOOT
EX=$(sq 'entries.filter(e => formOf(e.h) === "exec").length')
CUR=$(sq 'entries.filter(e => formOf(e.h) === "exec" && e.h.args.length === 3 && e.h.args[1] === process.env.BOOT).length')
chk "$([ "${#BOOT}" -gt 100 ] && [ "$EX" = "$CUR" ] && echo 0 || echo 1)" \
    "HS-5 exec form 的每一条都是当前写法：-e、引导代码、钩子路径三项，引导代码逐字相同且就是 hook-form.mjs 写出的那一份" \
    "exec form $EX 条全是当前写法（引导代码取自 hook-form.mjs，长 100 字符以上）" "当前写法 $CUR 条 / exec form $EX 条；引导代码 ${#BOOT} 字符"

# HS-6（#167 做法 3）探针：夹具 probe 里放一道探针钩子，用本仓第一条 exec form 注册的前几项起它（最后一项换成探针的路径），
#   照宿主的样子：${CLAUDE_PROJECT_DIR} 按纯字符串代入 command 与每个 args 元素，不经 shell，环境里同名变量与代入值相同。
#   探针打出 argv、CLAUDE_PROJECT_DIR、execArgv、process._eval 在不在、import.meta.url、import.meta.main 与 globalThis 上的全部名字。
#   一律拿直接 node <钩子路径> 起的那一次当标准逐字节比（退出码｜标准输出｜标准错误），不在测试里写死哪个 node 版本有哪些全局：
#   a 变量指空目录、当前目录在 probe/sub/dir（引导代码往上找到项目）比「变量指对、直接起」；b 变量指对；c 变量指对但末尾带 /。
if [ "$FORMS" = exec ]; then
    # probe 有 .git：往上找只认仓库根（#167 第二轮，做法 2.2），探针文件归跑测试的用户
    PD="$TMP/probe"; mkdir -p "$PD/.claude/hooks" "$PD/.git" "$PD/sub/dir" "$TMP/empty"
    cat >"$PD/.claude/hooks/probe-167.mjs" <<'JS'
process.stdout.write(JSON.stringify({ n: process.argv.length, argv1: process.argv[1], root: process.env.CLAUDE_PROJECT_DIR,
  execArgv: process.execArgv, evalLeft: '_eval' in process, url: import.meta.url, main: import.meta.main,
  globals: Object.getOwnPropertyNames(globalThis).sort().join(' ') }));
JS
    # probe <代入值> <当前目录> [direct]：打「退出码|标准输出|标准错误」
    probe() {
        # shellcheck disable=SC2016  # 单引号内是 JS 源码，${CLAUDE_PROJECT_DIR} 是要按纯字符串代入的占位符字面量
        node -e '
const fs = require("node:fs"), cp = require("node:child_process"), [, set, V, C, mode] = process.argv, ph = "${CLAUDE_PROJECT_DIR}";
const h = Object.values(JSON.parse(fs.readFileSync(set, "utf8")).hooks).flat().flatMap((g) => g.hooks || []).find((x) => Array.isArray(x.args));
const sub = (x) => String(x).split(ph).join(V), target = ph + "/.claude/hooks/probe-167.mjs";
const [cmd, args] = mode === "direct" ? ["node", [sub(target)]] : [sub(h.command), [...h.args.slice(0, -1), target].map(sub)];
const r = cp.spawnSync(cmd, args, { cwd: C, env: { ...process.env, CLAUDE_PROJECT_DIR: V }, input: "" });
process.stdout.write(r.status + "|" + r.stdout + "|" + r.stderr);
' "$SETTINGS" "$@" 2>&1 || true
    }
    # pdiff <这次> <标准>：相同打「同」，不同打不同的那几项（全局名字只列多出与缺的）
    pdiff() {
        node -e '
const [, a, b] = process.argv;
if (a === b) { process.stdout.write("同"); process.exit(0); }
const pa = (s) => { const [st, ...rest] = s.split("|"); const body = rest.join("|"); const i = body.lastIndexOf("}");
  try { return { st, o: JSON.parse(body.slice(0, i + 1)), e: body.slice(i + 1) }; } catch (e) { return { st, o: {}, e: body }; } };
const A = pa(a), B = pa(b), out = [];
if (A.st !== B.st) out.push("退出码 " + A.st + "≠" + B.st);
if (A.e !== B.e) out.push("标准错误 [" + A.e.slice(0, 200) + "]≠[" + B.e.slice(0, 200) + "]");
for (const k of new Set([...Object.keys(A.o), ...Object.keys(B.o)])) {
  if (JSON.stringify(A.o[k]) === JSON.stringify(B.o[k])) continue;
  if (k === "globals") { const x = String(A.o[k]).split(" "), y = String(B.o[k]).split(" ");
    out.push("全局多出[" + x.filter((n) => !y.includes(n)).join(" ") + "] 缺[" + y.filter((n) => !x.includes(n)).join(" ") + "]"); }
  else out.push(k + " " + JSON.stringify(A.o[k]) + "≠" + JSON.stringify(B.o[k]));
}
process.stdout.write(out.join("；") || "异（逐字节不同，字段看不出）");
' "$1" "$2" 2>&1 || true
    }
    HP="$PD/.claude/hooks/probe-167.mjs"
    DB=$(probe "$PD" "$PD" direct)
    REF=$(node -e 'const s = process.argv[1].split("|"), o = JSON.parse(s.slice(1, -1).join("|")); process.stdout.write([s[0], o.n, o.argv1, o.root, o.execArgv.length, o.evalLeft].join("|"))' "$DB" 2>&1 || true)
    chk "$([ "$REF" = "0|2|$HP|$PD|0|false" ] && echo 0 || echo 1)" \
        "HS-6 标准本身：直接 node 起探针，退出码 0、argv 两项且第二项是钩子路径、CLAUDE_PROJECT_DIR 是项目根、execArgv 空、没有 process._eval" \
        "0|2|$HP|$PD|0|false" "$REF"
    GA=$(probe "$TMP/empty" "$PD/sub/dir"); RA=$(pdiff "$GA" "$DB")
    chk "$([ "$RA" = 同 ] && echo 0 || echo 1)" \
        "HS-6a 变量指空目录、当前目录在项目子目录：与变量指对时直接起逐字节相同——argv 恰两项且第二项是钩子绝对路径、CLAUDE_PROJECT_DIR 是找到的项目根、execArgv 空、-e 留下的全局名与 process._eval 都不在" \
        "同" "$RA"
    GB=$(probe "$PD" "$PD"); RB=$(pdiff "$GB" "$DB")
    GC=$(probe "$PD/" "$PD/sub"); RC=$(pdiff "$GC" "$(probe "$PD/" "$PD/sub" direct)")
    chk "$([ "$RB" = 同 ] && [ "$RC" = 同 ] && echo 0 || echo 1)" \
        "HS-6b/c 变量指对（c 末尾带 /）：按注册起与直接 node 起逐字节相同（argv 照 node 的规矩规整，CLAUDE_PROJECT_DIR 原样）" \
        "b 同；c 同" "b ${RB}；c $RC"
else
    echo "  [SKIP] HS-6 探针：全文件是 $FORMS form，没有引导代码可探（未执行 != 通过）"
fi

# ---------------------------------------------------------------------------
echo ""
echo "==== test-hooks-settings：PASS=$PASS FAIL=$FAIL ===="
if [ "$FAIL" -gt 0 ]; then
    echo "test-hooks-settings: failed（settings 的 hook 注册形态或落地文件对不上）" >&2
    exit 1
fi
echo "test-hooks-settings: passed（$N 条 hook 全 $FORMS form 且指向的文件都装着）"
