#!/usr/bin/env bash
# risk: high
# test-commit-hook-relay.sh — pre-commit-check 放行时说过的话要送到 AI 与人手里（docs/readable-spec/phase5-design-contract.md I 节，#155）。
# 夹具照 test-readable-commit-hook.sh 的 mk / sql / hook；标准输出与标准错误分开接、JSON 用 node 读；期望只从契约推，对照的原文是同一次的标准错误。
set -eu
REPO_ROOT=$(cd "$(dirname "$0")/../.." && pwd)
HOOK="${1:-$REPO_ROOT/.claude/hooks/pre-commit-check.mjs}"; SCRIPTS="$(cd "$(dirname "$HOOK")/../scripts" && pwd)"  # 换了被测钩子（$1）时，生成器取它同一棵 .claude 下的
echo "===== test-commit-hook-relay ====="; PASS=0; FAIL=0; SKIP=0
if ! command -v node >/dev/null 2>&1 || ! command -v git >/dev/null 2>&1; then echo "SKIPPED: 无 node 或 git，未执行 != 通过。"; echo "===== test-commit-hook-relay: PASS=0 FAIL=0 SKIPPED=6 ====="; exit 0; fi
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT; echo "  夹具目录（跑完即删）：$TMP"
chk() { if [ "$1" = "$2" ]; then PASS=$((PASS + 1)); printf '  [PASS] %s\n' "$3"; else FAIL=$((FAIL + 1)); printf '  [FAIL] %s\n' "$3"; fi; printf '         EXPECT %s\n         GOT    %s\n' "$1" "$2"; }
G() { git -C "$1" -c user.name=t -c user.email=t@example.com "${@:2}"; }
# hook <root>：喂一次 git commit；RC，标准输出进 <root>.o、标准错误进 <root>.e（分开接），P 记住是哪一次
hook() { P="$1"; RC=0; printf '%s' '{"tool_input":{"command":"git commit -m x"}}' | ( cd "$1" && CLAUDE_PROJECT_DIR="$1" node "$HOOK" ) >"$P.o" 2>"$P.e" || RC=$?; }
# q <JS 表达式>：对 P 那一次求值。o 标准输出原文、S 标准错误原文、T 是 S 去掉末尾一个换行、J 是标准输出恰好一行时解析出的 JSON（否则 null）、h/C/M 取字段、n 按字符数、Y 真假转 y/n
q() { node -e 'const fs=require("fs"),[,p,x]=process.argv,o=fs.readFileSync(p+".o","utf8"),S=fs.readFileSync(p+".e","utf8"),T=S.replace(/\n$/,""),L=o.replace(/\n$/,"").split("\n"),n=s=>Array.from(String(s)).length,Y=b=>b?"y":"n";let J=null;try{J=L.length===1?JSON.parse(L[0]):null}catch(e){}const h=(J&&J.hookSpecificOutput)||{},C=h.additionalContext,M=J&&J.systemMessage;process.stdout.write(String(eval(x)))' "$P" "$1"; }
sql() { { echo "CREATE TABLE orders (id int PRIMARY KEY, status text${2:+, $2 text});"; echo "CREATE TABLE order_items (id int PRIMARY KEY, order_id int REFERENCES orders(id));"; } >"$1/sql/s.sql"; }
mk() {  # mk <root> [fast]：提交好的 git 仓，配置齐、页面已重出并入库
  local r="$1"; mkdir -p "$r/sql" "$r/.claude/scripts" "$r/.claude/harness" "$r/docs/readable-src"; git -C "$r" init -q; : >"$r/Product-Spec.md"
  cp "$SCRIPTS/readable-docs.mjs" "$r/.claude/scripts/"; cp -r "$SCRIPTS/readable" "$SCRIPTS/lib" "$r/.claude/scripts/"; cp "$REPO_ROOT/.claude/harness/profile.json" "$r/.claude/harness/"
  [ "${2:-}" = fast ] && node -e 'const fs=require("fs"),f=process.argv[1],p=JSON.parse(fs.readFileSync(f,"utf8"));p.default="fast";fs.writeFileSync(f,JSON.stringify(p))' "$r/.claude/harness/profile.json"
  sql "$r"; printf '{"version":1,"title":"t","spec":"Product-Spec.md","ddl":["sql/s.sql"],"codeRoots":[],"ignore":[]}\n' >"$r/docs/readable-src/config.json"
  env -u CLAUDE_PROJECT_DIR node "$SCRIPTS/readable-docs.mjs" build --root "$r" >/dev/null 2>&1; G "$r" add -A; G "$r" commit -qm init
}
# 1 生成器起不来：页面入库后拿掉夹具的 .claude/scripts/lib/，只暂存一个无关文件
mk "$TMP/c1"; rm -rf "$TMP/c1/.claude/scripts/lib"; echo x >"$TMP/c1/n.txt"; G "$TMP/c1" add n.txt; hook "$TMP/c1"
chk "0|y|y|PreToolUse|y|y|y|n" "$RC|$(q '[Y(/人读文档重出失败/.test(T)&&/不同步/.test(T)),Y(!!J&&typeof J=="object"),h.hookEventName,Y(C===T||C===S),Y(/人读文档重出失败/.test(C)&&/不同步/.test(C)),Y(/人读文档重出失败/.test(M)&&/不同步/.test(M)),Y(/"(permissionDecision\w*|decision|continue|updatedInput)"\s*:/.test(o))].join("|")')" "1 生成器起不来（拿掉 scripts/lib/，这次标准输出 $(wc -c <"$P.o" | tr -d ' ') 字节）：退出码 0｜标准错误有「人读文档重出失败」「不同步」（夹具自证）｜标准输出恰好一行 JSON｜hookEventName｜additionalContext 与标准错误一字不差｜它里面有这两句｜systemMessage 里也有这两句（末句落在尾 300 字里）｜没有 permissionDecision 等决定字段"
mk "$TMP/c2"; printf 'CREATE TABLE audit_log (id int PRIMARY KEY);\n' >"$TMP/c2/sql/audit_log.sql"; G "$TMP/c2" add -A; hook "$TMP/c2"
chk "0|y|y|y" "$RC|$(q '[Y(T.includes("配置没跟上项目")),Y(!!J&&JSON.stringify(J).includes("配置没跟上项目")),Y(n(T)<=600&&M===C&&(C===T||C===S))].join("|")')" "2 配置漏项（多一个没列进 config 的建表文件，这次标准输出 $(wc -c <"$P.o" | tr -d ' ') 字节）：退出码 0｜标准错误有「配置没跟上项目」（夹具自证）｜JSON 里有它｜不到 600 字的话 systemMessage 与 additionalContext 都是标准错误全文"
mk "$TMP/c3" fast; sql "$TMP/c3" memo_x; G "$TMP/c3" add sql; hook "$TMP/c3"
chk "0|y|y|y" "$RC|$(q '[Y(T.includes("[fast]")),Y(!!J&&JSON.stringify(J).includes("[fast]")),Y(n(T)<=600&&M===C&&(C===T||C===S))].join("|")')" "3 fast 档来源变了、页面重出后没暂存（这次标准输出 $(wc -c <"$P.o" | tr -d ' ') 字节）：退出码 0｜标准错误有「[fast]」（夹具自证）｜JSON 里有它｜不到 600 字的话 systemMessage 与 additionalContext 都是标准错误全文"
P="$TMP/c1"  # 4 截断：拿第 1 条那一次的那段话，先要它超过 600 字
chk "y|y|y" "$(q '[Y(n(T)>600),Y((A=>M===A.slice(0,300).join("")+"…（中间略去 "+(A.length-600)+" 字，共 "+A.length+" 字）…"+A.slice(-300).join(""))(Array.from(C===S?S:T))),Y(C===T||C===S)].join("|")')" "4 截断（这段话共 $(q 'n(T)') 字、「不同步」在第 $(q 'n(T.slice(0,T.indexOf("不同步")))+1') 字）：先要超过 600 字｜systemMessage 恰是头 300 字＋「…（中间略去 K 字，共 N 字）…」＋尾 300 字（K=N-600，按码点）｜additionalContext 是全文"
mk "$TMP/c5"; sql "$TMP/c5" memo_x; G "$TMP/c5" add sql; hook "$TMP/c5"
chk "2|0|y" "$RC|$(wc -c <"$P.o" | tr -d ' ')|$(q 'Y(T.includes("commit 被阻止"))')" "5 守·拦下（标准档来源变了、页面没暂存）：退出码 2｜标准输出 0 字节｜标准错误照旧是拦的理由"
mk "$TMP/c6"; echo x >"$TMP/c6/n.txt"; G "$TMP/c6" add n.txt; hook "$TMP/c6"
chk "0|0|0" "$RC|$(wc -c <"$P.o" | tr -d ' ')|$(wc -c <"$P.e" | tr -d ' ')" "6 守·没话说（只暂存一个无关文件）：退出码 0｜标准输出 0 字节｜标准错误 0 字节"
echo "===== test-commit-hook-relay: PASS=$PASS FAIL=$FAIL SKIPPED=$SKIP ====="
[ "$FAIL" -eq 0 ]
