#!/usr/bin/env bash
# risk: high
# test-hook-relay.sh — 钩子放行时说过的话要送到 AI 与人手里（docs/hook-relay-contract-2026-12.md，#162；做法照 docs/readable-spec/phase5-design-contract.md I 节）。
# 夹具合成（mktemp 里的项目根，profile.json 抄本仓那份再改档），事件用管道喂；标准输出与标准错误分开接、JSON 用 node 读；期望只从契约推，「原先」那段话写死字面量。
set -eu
REPO_ROOT=$(cd "$(dirname "$0")/../.." && pwd); H=$(cd "${1:-$REPO_ROOT/.claude/hooks}" && pwd)  # 换了被测钩子目录（$1）时，profile.json 仍抄本仓那份
echo "===== test-hook-relay ====="; PASS=0; FAIL=0; SKIP=0
if ! command -v node >/dev/null 2>&1 || ! command -v git >/dev/null 2>&1; then echo "SKIPPED: 无 node 或 git，未执行 != 通过。"; echo "===== test-hook-relay: PASS=0 FAIL=0 SKIPPED=20 ====="; exit 0; fi
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT; echo "  夹具目录（跑完即删）：$TMP"; export GIT_CEILING_DIRECTORIES="$TMP"  # 夹具不许认到外层的仓
chk() { if [ "$1" = "$2" ]; then PASS=$((PASS + 1)); printf '  [PASS] %s\n' "$3"; else FAIL=$((FAIL + 1)); printf '  [FAIL] %s\n' "$3"; fi; printf '         EXPECT %s\n         GOT    %s\n' "$1" "$2"; }
G() { git -C "$1" -c user.name=t -c user.email=t@example.com "${@:2}"; }
# mk <根> [档] [删掉哪道的登记]：非 git 的项目根，profile.json 的 default 改成 <档>（缺省 standard）；mkg 再起成提交好的干净仓（progress.md 在）
mk() { mkdir -p "$1/.claude/harness"; node -e 'const fs=require("fs"),[,a,b,t,d]=process.argv,p=JSON.parse(fs.readFileSync(a,"utf8"));p.default=t;if(d)delete p.hooks[d];fs.writeFileSync(b,JSON.stringify(p))' "$REPO_ROOT/.claude/harness/profile.json" "$1/.claude/harness/profile.json" "${2:-standard}" "${3:-}"; }
mkg() { mk "$1"; echo x >"$1/progress.md"; G "$1" init -q; G "$1" add -A; G "$1" commit -qm i; }
# hook <根> <钩子名> <事件 JSON> [环境变量赋值]：RC，标准输出进 <根>.o、标准错误进 <根>.e（分开接），P 记住是哪一次
hook() { P="$1"; RC=0; printf '%s' "$3" | ( cd "$1" && env CLAUDE_PROJECT_DIR="$1" ${4:-} node "$H/$2.mjs" ) >"$P.o" 2>"$P.e" || RC=$?; }
# q <JS 表达式>：对 P 那一次求值。o/S 两路原文、T 是 S 去掉末尾一个换行、J 是标准输出恰好一行时解析出的 JSON、K 它的键、h/C/M 取字段；R(w) 动手前与改完文件后的转交，Z(w) Stop 另带给 AI，O(w) Stop 只给人
q() { node -e 'const fs=require("fs"),[,p,x]=process.argv,o=fs.readFileSync(p+".o","utf8"),S=fs.readFileSync(p+".e","utf8"),T=S.replace(/\n$/,""),L=o.replace(/\n$/,"").split("\n"),n=s=>Array.from(String(s)).length,Y=b=>b?"y":"n",{W,V}=process.env;let J=null;try{J=L.length===1?JSON.parse(L[0]):null}catch(e){}const ok=!!J&&typeof J=="object",h=(ok&&J.hookSpecificOutput)||{},C=h.additionalContext,M=ok?J.systemMessage:undefined,K=ok?Object.keys(J).sort().join(","):"",R=w=>[Y(T.includes(w)),Y(ok),h.hookEventName,Y(C===T||C===S),Y(typeof C=="string"&&n(T)<=600&&M===C),Y(String(C).includes(w)),Y(!/"(permissionDecision\w*|decision|continue|updatedInput)"\s*:/.test(o))].join("|"),Z=w=>[Y(ok),Y(M===w),h.hookEventName,Y(typeof C=="string"&&C===M),Y(!(ok&&"decision" in J))].join("|"),O=w=>K+"|"+Y(M===w);process.stdout.write(String(eval(x)))' "$P" "$1"; }
# 1～8 动手前（PreToolUse）、改完文件后（PostToolUse）放行且说过话：标准输出一行 JSON（照 I 节）。R 的头一项是夹具自证——这句话真在标准错误上
mk "$TMP/t1"; hook "$TMP/t1" tdd-gate '{"tool_input":{"subagent_type":"implementer","prompt":"修复解析器 bug"}}'
chk "0|y|y|PreToolUse|y|y|y|y" "$RC|$(q 'R("TDD 闸门")')" "1 tdd-gate standard 档没验红就派 implementer：退出码 0｜标准错误有「TDD 闸门」（夹具自证）｜标准输出恰好一行 JSON｜hookEventName｜additionalContext 与标准错误一字不差｜systemMessage 是同一段话｜里面有「TDD 闸门」｜没有任何决定字段"
mk "$TMP/n1" fast; hook "$TMP/n1" no-direct-code-guard '{"tool_input":{"file_path":"src/app.ts"}}'
chk "0|y|y|PreToolUse|y|y|y|y" "$RC|$(q 'R("不应直接写业务源码")')" "2 no-direct-code-guard 提醒档（fast），主 Agent 写 src/app.ts：同第 1 条七项，JSON 里有「不应直接写业务源码」"
mk "$TMP/n2"; hook "$TMP/n2" no-direct-code-guard '{"tool_input":{"file_path":"src/app.ts"}}'
chk "2|0|y" "$RC|$(wc -c <"$P.o" | tr -d ' ')|$(q 'Y(T.includes("不应直接写业务源码"))')" "3 守·no-direct-code-guard 拦截档（standard）：退出码 2｜标准输出 0 字节｜标准错误照旧是拦的理由"
mk "$TMP/k1"; hook "$TMP/k1" kill-dev-ports '{"tool_input":{"command":"pnpm dev"}}' CC_DEV_PORTS=abc,0
chk "0|y|y|PreToolUse|y|y|y|y" "$RC|$(q 'R("无合法端口")')" "4 kill-dev-ports 的 CC_DEV_PORTS 全是非法值（abc,0）、命令 pnpm dev：同第 1 条七项，JSON 里有「无合法端口」"
mk "$TMP/m1"; hook "$TMP/m1" mark-review-needed '{"tool_input":{"file_path":"src/../../out.ts"}}'
chk "0|y|y|PostToolUse|y|y|y|y" "$RC|$(q 'R("未登记")')" "5 mark-review-needed 登记 src/../../out.ts（折完落在项目根外）：同第 1 条七项，hookEventName 为 PostToolUse，JSON 里有「未登记」"
mk "$TMP/r1"; echo '{}' >"$TMP/r1/.claude/harness/module-catalog.json"; hook "$TMP/r1" record-authorship '{"tool_input":{"file_path":"src/a.ts"}}'
chk "0|y|y|PostToolUse|y|y|y|y" "$RC|$(q 'R("作者台账未记上")')" "6 record-authorship 台账写不上（catalog 在、夹具里没有引擎 harness.mjs）：同第 1 条七项，JSON 里有「作者台账未记上」"
mk "$TMP/a1"; echo '{}' >"$TMP/a1/.claude/harness/module-catalog.json"; hook "$TMP/a1" harness-async-verify '{"session_id":"s","tool_input":{"file_path":"src/a.ts"}}'
chk "0|y|y|PostToolUse|y|y|y|y" "$RC|$(q 'R("引擎包未装")')" "7 harness-async-verify 退出码 0 那句（catalog 在、引擎包 harness/ext 没装）：同第 1 条七项，JSON 里有「引擎包未装」"
mk "$TMP/g1" standard mark-review-needed; hook "$TMP/g1" mark-review-needed '{"tool_input":{"file_path":"src/a.ts"}}'
chk "0|y|y|PostToolUse|y|y|y|y" "$RC|$(q 'R("不在 profile.hooks 表里")')" "8 档位层：profile.hooks 里删掉 mark-review-needed 那行、登记一个普通文件——「闸没登记」那句进了 additionalContext（同第 1 条七项）"
# 9～15 每轮回答结束时（Stop）：W / V 是「原先」那段 systemMessage（契约：一字不改）
export W='[advise] 代码已修改但未 code review（1 个待审文件：src/a.ts）。请派发 code-reviewer sub-agent 审一轮（Stage 0 → 1 → 2）；通过后执行 echo clean > .claude/.needs-review 放行。' V='[advise] 三文件同步铁律：检测到未提交的代码/家底改动（如 a.mjs）但 progress.md 未同步。把本轮的决策、完成、新任务各记一行进 progress.md（一条一行，证据写提交号或文件路径，过程不抄；doc 类主 Agent 直接写），然后重试停止。'
sg() { mk "$1" "${3:-standard}"; echo src/a.ts >"$1/.claude/.needs-review"; hook "$1" stop-gate "$2"; }
tf() { mkg "$1"; echo x >"$1/a.mjs"; hook "$1" three-file-sync-gate "$2"; }
sg "$TMP/s1" '{"stop_hook_active":false}'
chk "0|y|y|Stop|y|y" "$RC|$(q 'Z(W)')" "9 stop-gate standard 档有待审、stop_hook_active 为 false：退出码 0｜标准输出恰好一行 JSON｜systemMessage 与原先一字不差｜hookSpecificOutput.hookEventName 为 Stop｜additionalContext 是同一段话｜没有 decision"
hook "$TMP/s1" stop-gate '{"stop_hook_active":false}'
chk "0|0" "$RC|$(wc -c <"$P.o" | tr -d ' ')" "10 守·同一份清单一小时内第二次停：退出码 0｜标准输出 0 字节"
sg "$TMP/s2" '{"stop_hook_active":true}'
chk "0|systemMessage|y" "$RC|$(q 'O(W)')" "11 守·stop_hook_active 为 true：只有 systemMessage（与原先一字不差），不带 hookSpecificOutput"
U=""; i=0; for ev in '' '{"stop_hook_active":fal' 'not json'; do i=$((i + 1)); sg "$TMP/u$i" "$ev"; U="$U$RC|$(q 'O(W)') "; done
chk "0|systemMessage|y 0|systemMessage|y 0|systemMessage|y " "$U" "12 守·输入读不懂（空 / 截断 / 不是 JSON，各一个新夹具）：每次都只有 systemMessage（与原先一字不差）"
sg "$TMP/s3" '{"stop_hook_active":false}' strict
chk "0|y" "$RC|$(q 'Y(o===JSON.stringify({decision:"block",reason:W.slice(9)})+"\n")')" "13 守·strict 档拦下：退出码 0｜标准输出与原先逐字节相同（decision JSON，理由原样）"
tf "$TMP/f1" '{"stop_hook_active":false}'
chk "0|y|y|Stop|y|y" "$RC|$(q 'Z(V)')" "14 three-file-sync-gate 有未提交的 a.mjs、progress.md 没动，stop_hook_active 为 false：期望同第 9 条"
tf "$TMP/f2" '{"stop_hook_active":true}'
chk "0|systemMessage|y" "$RC|$(q 'O(V)')" "15 守·three-file-sync-gate stop_hook_active 为 true：只有 systemMessage（与原先一字不差）"
# 16 守·没话说：每道各一个提交好的干净小仓、喂一条不该出声的事件；标准错误也要 0 字节，自证这次真没说话
E=""; Q=""; for c in 'tdd-gate|{"tool_input":{"subagent_type":"tester","prompt":"修复 bug"}}' 'no-direct-code-guard|{"tool_input":{"file_path":"README.md"}}' 'kill-dev-ports|{"tool_input":{"command":"ls"}}' 'mark-review-needed|{"tool_input":{"file_path":"src/a.ts"}}' 'record-authorship|{"tool_input":{"file_path":"src/a.ts"}}' 'harness-async-verify|{"tool_input":{"file_path":"src/a.ts"}}' 'stop-gate|{"stop_hook_active":false}' 'three-file-sync-gate|{"stop_hook_active":false}'; do
  k="${c%%|*}"; mkg "$TMP/q-$k"; hook "$TMP/q-$k" "$k" "${c#*|}"; E="$E$k:0/0/0 "; Q="$Q$k:$RC/$(wc -c <"$P.o" | tr -d ' ')/$(wc -c <"$P.e" | tr -d ' ') "; done
chk "$E" "$Q" "16 守·没话说（八道各一条）：钩子:退出码/标准输出字节/标准错误字节"
# 17～20 审查后补的（契约做法 2 末尾「照旧只给人」、做法 3、做法 5）：X 是「原先」那句连拦满次数后放行的话（一字不改）
export X='stop-gate：同一待审清单连续拦截已达 3 次上限，本次放行——但待审清单未清空（1 个欠账仍在：src/a.ts），条件允许时务必尽快派 code-reviewer 审查。'
U=""; i=3; for ev in '{}' '{"stop_hook_active":"false"}'; do i=$((i + 1)); sg "$TMP/u$i" "$ev"; U="$U$RC|$(q 'O(W)') "; done
chk "0|systemMessage|y 0|systemMessage|y " "$U" "17 守·stop_hook_active 不写、或不是布尔（字符串 \"false\"），各一个新夹具：只有 systemMessage（与原先一字不差）"
mk "$TMP/s4" strict; echo src/a.ts >"$TMP/s4/.claude/.needs-review"; printf 'sig=%s\ncount=3\n' "$(node -e 'process.stdout.write(require("crypto").createHash("sha256").update("src/a.ts").digest("hex"))')" >"$TMP/s4/.claude/.stop-gate-strikes"; hook "$TMP/s4" stop-gate '{"stop_hook_active":false}'
chk "0|systemMessage|y" "$RC|$(q 'K+"|"+Y(M===process.env.X)')" "18 stop-gate strict 档同一清单已连拦 3 次（预置 .stop-gate-strikes，签名对上清单），这次放行、stop_hook_active 为 false：只有 systemMessage（与原先一字不差），不交给 AI"
mk "$TMP/s5"; echo clean >"$TMP/s5/.claude/.needs-review"; echo '{}' >"$TMP/s5/.claude/harness/module-catalog.json"; hook "$TMP/s5" stop-gate '{"stop_hook_active":false}'
chk "0|systemMessage|y" "$RC|$(q 'K+"|"+Y(String(M).includes("引擎包未装"))')" "19 stop-gate「引擎包未装」（清单已清、catalog 在、harness/ext 不在），stop_hook_active 为 false：只有 systemMessage，不交给 AI"
echo x >"$TMP/x"; P="$TMP/x"; RC=0; printf '%s' '{"tool_input":{"file_path":"src/a.ts"}}' | ( cd "$TMP" && env CLAUDE_PROJECT_DIR="$P" node "$H/mark-review-needed.mjs" ) >"$P.o" 2>"$P.e" || RC=$?
chk "0|0|y" "$RC|$(wc -c <"$P.o" | tr -d ' ')|$(q 'Y(T.includes("内部异常"))')" "20 守·钩子自身崩了（mark-review-needed 的项目根是个普通文件，ENOTDIR）：退出码 0｜标准输出 0 字节｜标准错误有「内部异常」（夹具自证）"
echo "===== test-hook-relay: PASS=$PASS FAIL=$FAIL SKIPPED=$SKIP ====="
[ "$FAIL" -eq 0 ]
