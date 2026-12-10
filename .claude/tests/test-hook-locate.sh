#!/usr/bin/env bash
# risk: high
# test-hook-locate.sh — 会话切过目录、宿主代入的 ${CLAUDE_PROJECT_DIR} 不再是项目根时，钩子自己找到项目（docs/hook-locate-contract-2026-12.md「测试预算」第 1～11、13～17 条，#167；第 12 条在安装器与形态转换两套里）。
# 照宿主的样子起：注册从夹具里那份设置读（本仓 .claude/settings.json 的拷贝），${CLAUDE_PROJECT_DIR} 按纯字符串代入 command 与每个 args 元素，
# 用 node 的 spawnSync 直接起、不经 shell；当前目录、环境（CLAUDE_PROJECT_DIR 与代入值相同）、标准输入照宿主给。夹具合成，期望只从契约推。
# 合成的项目都是仓库（git init）；夹具文件归跑测试的用户：拷贝一律 cp -R，不带 -a / -p（容器里 root 跑时，保留下来的宿主 uid 就成了「别人的文件」）。
set -eu
REPO_ROOT=$(cd "$(dirname "$0")/../.." && pwd)
echo "===== test-hook-locate ====="; PASS=0; FAIL=0; SKIP=0
if ! command -v node >/dev/null 2>&1 || ! command -v git >/dev/null 2>&1; then echo "SKIPPED: 无 node 或 git，未执行 != 通过。"; echo "===== test-hook-locate: PASS=0 FAIL=0 SKIPPED=16 ====="; exit 0; fi
TMP=$(cd "$(mktemp -d)" && pwd -P); trap '{ [ -z "${OWN:-}" ] || sudo -n chown -R "$(id -u)" "$OWN"; } 2>/dev/null || true; rm -rf "${TMP:?}"' EXIT; echo "  夹具目录（跑完即删）：$TMP"; export GIT_CEILING_DIRECTORIES="$TMP"  # 取真路径（Mac 的 /var 是软链），第 6 条按字面找目录
# chk <期望> <实际> <名> [标准错误文件]：没过时附那份标准错误的头几行（去掉空行），看得出红在哪
chk() { if [ "$1" = "$2" ]; then PASS=$((PASS + 1)); printf '  [PASS] %s\n' "$3"; else FAIL=$((FAIL + 1)); printf '  [FAIL] %s\n' "$3"; [ -z "${4:-}" ] || grep -v '^[[:space:]]*$' "$4" | head -n 5 | sed 's/^/         stderr| /'; fi; printf '         EXPECT %s\n         GOT    %s\n' "$1" "$2"; }
sk() { SKIP=$((SKIP + 1)); printf '  [SKIP] %s（SKIP 不等于通过）\n' "$1"; }
G() { git -C "$1" -c user.name=t -c user.email=t@example.com "${@:2}"; }
# 起钩子的那段 node（L）：
#   L one|direct <项目> <钩子名> <代入值> <当前目录> <事件 JSON> <前缀>：退出码、标准输出、标准错误各进 <前缀>.r/.o/.e。one 起 <项目>/.claude/settings.json 里
#     args 末元素以 /.claude/hooks/<钩子名>.mjs 结尾的那条注册；direct 是第 5 条的对照，node <项目>/.claude/hooks/<钩子名>.mjs
#     <当前目录> 写成 rm:<目录> 时，L 先 cd 进去、把它删掉，再不带 cwd 起——钩子进程继承一个已被删的当前目录（第 11 条），照旧不经 shell；
#     环境里的 C167_NODE_OPTIONS 只给钩子进程当 NODE_OPTIONS（第 10 条），L 自己不吃
#   L all <项目> <代入值> <当前目录> <前缀>：设置里每一条注册各起一次，输入按各自事件给中性的（工具取 matcher 头一项、命令 ls、文件 README.md），
#     打两行——期望（钩子:ok）与实际（退出码不是 0 或 2、或报找不到模块就写出来）；头一条没过的标准错误进 <前缀>.e
L="$TMP/launch.js"; cat >"$L" <<'JS'
const fs=require("fs"),cp=require("child_process"),[,,mode,P,...a]=process.argv,env={...process.env},regs=[];
for(const k of ["CCB_BASE_ROLE","CCB_CALLER_ACTOR","CCB_CALLER_RUNTIME_DIR"])delete env[k]; // CCB 工位角色会让钩子提前放行，与本题无关
if(env.C167_NODE_OPTIONS)env.NODE_OPTIONS=env.C167_NODE_OPTIONS;delete env.C167_NODE_OPTIONS;
for(const [E,gs] of Object.entries(JSON.parse(fs.readFileSync(P+"/.claude/settings.json","utf8")).hooks||{}))for(const g of gs)for(const h of g.hooks||[]){
  const m=Array.isArray(h.args)&&/\/\.claude\/hooks\/([^/]+)\.mjs$/.exec(String(h.args[h.args.length-1]));regs.push({E,t:String(g.matcher||"").split("|")[0],h,n:m?m[1]:null})}
const go=(c,as,V,C,input)=>{const s=x=>String(x).split("${CLAUDE_PROJECT_DIR}").join(V),o={env:{...env,CLAUDE_PROJECT_DIR:V},input,timeout:60000};
  if(C.startsWith("rm:")){process.chdir(C.slice(3));fs.rmSync(C.slice(3),{recursive:true})}else o.cwd=C;return cp.spawnSync(s(c),as.map(s),o)};
const put=(out,q)=>{fs.writeFileSync(out+".r",String(q.status));fs.writeFileSync(out+".o",q.stdout||"");fs.writeFileSync(out+".e",q.stderr||"")};
if(mode!=="all"){const [n,V,C,inp,out]=a,r=regs.find(x=>x.n===n);
  put(out,mode==="direct"?go("node",[P+"/.claude/hooks/"+n+".mjs"],V,C,inp):r?go(r.h.command,r.h.args,V,C,inp):{status:"设置里没有这条注册"})}
else{const [V,C,out]=a,ex=[],got=[];let bad=false;fs.writeFileSync(out+".e","");for(const r of regs){
  const inp=JSON.stringify({session_id:"t167",cwd:C,hook_event_name:r.E,tool_name:r.t,tool_input:{command:"ls",file_path:"README.md",content:"x",subagent_type:"tester",prompt:"看看"},tool_response:{},prompt:"你好",source:"startup",trigger:"manual",stop_hook_active:false,agent_type:r.t,notification_type:r.t,message:"测试"});
  ex.push((r.n||"?")+":ok");if(!r.n){got.push("?:认不出是哪道钩子");continue}
  const q=go(r.h.command,r.h.args,V,C,inp),nf=/Cannot find module|ERR_MODULE_NOT_FOUND/.test(String(q.stderr)),ok=(q.status===0||q.status===2)&&!nf;
  got.push(r.n+":"+(ok?"ok":"退出码"+q.status+(nf?"+找不到模块":"")));if(!ok&&!bad){bad=true;fs.writeFileSync(out+".e",r.n+"：\n"+String(q.stderr))}}
  console.log(ex.join(" ")||"至少一条注册");console.log(got.join(" "))}
JS
run() { node "$L" "$@" || true; R=$(cat "$7.r" 2>/dev/null || echo 没起来); }
# js <前缀> <JS 表达式> [a] [b]：对那一次求值。o/S 是标准输出 / 标准错误原文，J 是标准输出解析出的 JSON（解析不了是 {}），Y 把真假写成 y/n
js() { node -e 'const fs=require("fs"),[,p,x,a,b]=process.argv,o=fs.readFileSync(p+".o","utf8"),S=fs.readFileSync(p+".e","utf8"),Y=v=>v?"y":"n";let J={};try{J=JSON.parse(o)||{}}catch(e){}process.stdout.write(String(eval(x)))' "$@"; }
# mkp <根> [档]：合成的框架项目（git init 过的仓库）——.claude/hooks 与 settings.json 拷本仓的，profile.json 抄本仓那份、default 改成 <档>（缺省 standard）；sub/dir 是会话 cd 进去的子目录
mkp() { mkdir -p "$1/.claude/harness" "$1/sub/dir"; cp -R "$REPO_ROOT/.claude/hooks" "$1/.claude/hooks"; cp "$REPO_ROOT/.claude/settings.json" "$1/.claude/settings.json"; G "$1" init -q
  node -e 'const fs=require("fs"),[,a,b,t]=process.argv,p=JSON.parse(fs.readFileSync(a,"utf8"));p.default=t;fs.writeFileSync(b,JSON.stringify(p))' "$REPO_ROOT/.claude/harness/profile.json" "$1/.claude/harness/profile.json" "${2:-standard}"; }
# 1～4 红锁（改前红、改后绿）：变量指一个在、但没有 .claude/ 的目录（第 3 条指不在的目录），当前目录在项目的子目录里——桌面版从临时目录切进项目的样子
mkdir -p "$TMP/empty" "$TMP/nowhere/sub"; mkp "$TMP/p1"; PK='{"session_id":"t167","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"pkill -f node"}}'
run one "$TMP/p1" dangerous-pkill-guard "$TMP/empty" "$TMP/p1/sub/dir" "$PK" "$TMP/c1"
chk "2|y" "$R|$(js "$TMP/c1" 'Y(S.includes("已拦截"))')" "1 底线·变量指空目录、当前目录在项目的 sub/dir，dangerous-pkill-guard 遇 pkill -f node：退出码 2｜标准错误有「已拦截」（护栏真跑了）" "$TMP/c1.e"
mkp "$TMP/p2" strict; echo src/locate-167.ts >"$TMP/p2/.claude/.needs-review"
run one "$TMP/p2" stop-gate "$TMP/empty" "$TMP/p2/.claude" '{"session_id":"t167","hook_event_name":"Stop","stop_hook_active":false}' "$TMP/c2"
chk "0|block|y" "$R|$(js "$TMP/c2" 'J.decision+"|"+Y(String(J.reason).includes("src/locate-167.ts"))')" "2 同条件（当前目录是项目的 .claude，实测 cd 进去就是它），stop-gate strict 档、项目里待审 src/locate-167.ts：退出码 0｜decision 为 block｜理由点名 src/locate-167.ts（认的是真项目，不是变量那个目录）" "$TMP/c2.e"
run one "$TMP/p1" dangerous-pkill-guard "$TMP/gone" "$TMP/p1/sub/dir" "$PK" "$TMP/c3"
chk "2|y" "$R|$(js "$TMP/c3" 'Y(S.includes("已拦截"))')" "3 底线·变量指一个不存在的目录，其余同第 1 条：退出码 2｜标准错误有「已拦截」" "$TMP/c3.e"
mkp "$TMP/p4"; A=$(node "$L" all "$TMP/p4" "$TMP/empty" "$TMP/p4/sub/dir" "$TMP/c4" || true)
chk "${A%%$'\n'*}" "${A#*$'\n'}" "4 设置里每一条注册在第 1 条的条件下各起一次（输入按事件给中性的）：没有一条报找不到模块，退出码都是 0 或 2" "$TMP/c4.e"
# 5 对照（改前改后都绿）：变量指对的项目、当前目录是项目根；三道各按注册起一次、直接 node <钩子路径> 起一次，每次起之前把夹具复原成同一份（Stop 去重、
#   待审清单、记账都带状态），退出码、标准输出、标准错误逐字节比。夹具让三道都有话可吞：pre-commit-check 拦下暂存的语法错文件（退出码 2、话在标准错误），
#   stop-gate 有待审（话在标准输出），mark-review-needed 登记项目外的路径（两路都有话）——引导代码吞了哪一路、改了退出码都看得出
mkp "$TMP/t5"; echo src/a.ts >"$TMP/t5/.claude/.needs-review"; G "$TMP/t5" init -q; G "$TMP/t5" add -A; G "$TMP/t5" commit -qm i; echo 'const = 1;' >"$TMP/t5/bad.mjs"; G "$TMP/t5" add bad.mjs
F=""; for c in 'pre-commit-check|{"session_id":"t167","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"git commit -m x"}}' 'stop-gate|{"session_id":"t167","hook_event_name":"Stop","stop_hook_active":false}' 'mark-review-needed|{"session_id":"t167","hook_event_name":"PostToolUse","tool_name":"Write","tool_input":{"file_path":"src/../../out.ts"}}'; do
  k="${c%%|*}"; for w in one direct; do rm -rf "${TMP:?}/p5"; cp -R "$TMP/t5" "$TMP/p5"; run "$w" "$TMP/p5" "$k" "$TMP/p5" "$TMP/p5" "${c#*|}" "$TMP/$k.$w"; done
  F="$F$(node -e 'const fs=require("fs"),[,p,k]=process.argv,f=(w,x)=>fs.readFileSync(p+"."+w+"."+x),d=x=>f("direct",x).length?"有":"空";process.stdout.write(k+":"+(["r","o","e"].every(x=>f("one",x).equals(f("direct",x)))?"同":"异")+"|"+f("direct","r")+"|"+d("o")+"|"+d("e"))' "$TMP/$k" "$k" || true) "; done
chk "pre-commit-check:同|2|空|有 stop-gate:同|0|有|空 mark-review-needed:同|0|有|有 " "$F" "5 对照·变量指对的项目，三道按注册起与直接 node 起——钩子:三路逐字节同否|直接起的退出码|标准输出|标准错误（后三项是夹具自证有话可吞）" "$TMP/pre-commit-check.one.e"
# 6 找不到时：变量与当前目录都不在任何项目里——退出码 1，标准错误点名钩子名与两个目录，没有 node 的堆栈（at …、node:internal、Node.js v…）
d="$TMP/nowhere/sub"; while [ "$d" != / ] && [ ! -e "$d/.claude/hooks/dangerous-pkill-guard.mjs" ]; do d=$(dirname "$d"); done; UP=$([ -e "$d/.claude/hooks/dangerous-pkill-guard.mjs" ] && echo "$d" || true)
if [ -n "$UP" ]; then sk "6 夹具目录的上级 $UP 里就有这道钩子，造不出「不在任何项目里」"; else
  run one "$TMP/p1" dangerous-pkill-guard "$TMP/empty" "$TMP/nowhere/sub" "$PK" "$TMP/c6"
  chk "1|y|y|y|无堆栈" "$R|$(js "$TMP/c6" '[S.includes("dangerous-pkill-guard"),S.includes(a),S.includes(b)].map(Y).join("|")+"|"+(/^\s+at\s|node:internal|^Node\.js v/m.test(S)?"有堆栈":"无堆栈")' "$TMP/empty" "$TMP/nowhere/sub")" "6 变量指空目录、当前目录也不在任何项目里，dangerous-pkill-guard：退出码 1｜标准错误点名钩子名｜点名变量指的目录｜点名当前目录｜没有 node 的堆栈" "$TMP/c6.e"; fi
# 7～15（第二轮，2026-12-10 审查后）：往上找只认仓库根——有这道钩子、有 .git（目录、文件都算）、路径里没有 node_modules 这一段、Mac/Linux 上钩子文件归当前用户。
#   mk <目录>：放一份标记版的同名护栏（两路各打一行 MARK167、退出码 0），跑了它就看得见。vec <前缀> [钩子名]：退出码｜有无标记｜拦没拦（「已拦截」）｜
#   没拦时有没有一行中文点名 <钩子名>（缺省 dangerous-pkill-guard；找不到时那句；拦下时不看这一项、记 -，免得跟护栏自己的措辞绑死）｜有没有 node 的堆栈
mk() { mkdir -p "$1/.claude/hooks"; echo 'console.log("MARK167");console.error("MARK167")' >"$1/.claude/hooks/dangerous-pkill-guard.mjs"; }
vec() { printf '%s|%s' "$R" "$(js "$1" 'const k=S.includes("已拦截"),n=new RegExp("[\\u4e00-\\u9fff].*"+a+"|"+a+".*[\\u4e00-\\u9fff]");(/MARK167/.test(o+S)?"有":"无")+"标记|"+(k?"拦":"没拦")+"|"+(!k&&n.test(S)?"中文点名":"-")+"|"+(/^\s+at\s|node:internal|^Node\.js v/m.test(S)?"有":"无")+"堆栈"' "${2:-dangerous-pkill-guard}")"; }
B="2|无标记|拦|-|无堆栈"; N1="1|无标记|没拦|中文点名|无堆栈"  # B：项目自己的护栏拦下；N1：找不到——退出码 1、一句中文、不出堆栈
# 7 依赖包：项目的 node_modules/pkg 里有 .git 与标记版，当前目录在包的子目录——包那份不认，落到项目自己的护栏
mk "$TMP/p1/node_modules/pkg"; mkdir -p "$TMP/p1/node_modules/pkg/.git" "$TMP/p1/node_modules/pkg/sub"
run one "$TMP/p1" dangerous-pkill-guard "$TMP/empty" "$TMP/p1/node_modules/pkg/sub" "$PK" "$TMP/c7"
chk "$B" "$(vec "$TMP/c7")" "7 依赖包·变量指空目录、当前目录在 node_modules/pkg/sub（pkg 有 .git 与标记版）：退出码｜标记｜拦没拦｜中文点名｜堆栈——跑的是项目自己的护栏" "$TMP/c7.e"
# 8 不在仓库里：nr8 有标记版、没有 .git，当前目录在它下面
mk "$TMP/nr8"; mkdir -p "$TMP/nr8/sub"
if [ -n "$UP" ]; then sk "8 夹具目录的上级 $UP 里就有这道钩子"; else run one "$TMP/p1" dangerous-pkill-guard "$TMP/empty" "$TMP/nr8/sub" "$PK" "$TMP/c8"
  chk "$N1" "$(vec "$TMP/c8")" "8 不在仓库里·nr8 有标记版、没有 .git，当前目录 nr8/sub、变量指空目录：退出码 1｜没有标记｜没拦｜一句中文点名钩子名｜没有堆栈" "$TMP/c8.e"; fi
# 9 别人的文件：夹具项目的护栏换成标记版、改归 uid 65534——root 直接 chown，否则试免密 sudo，都不行就 SKIP
mkp "$TMP/p9"; mk "$TMP/p9"; f="$TMP/p9/.claude/hooks/dangerous-pkill-guard.mjs"; { [ "$(id -u)" = 0 ] && chown 65534 "$f"; } 2>/dev/null || sudo -n chown 65534 "$f" 2>/dev/null || true
if [ "$(node -p 'require("fs").statSync(process.argv[1]).uid' "$f")" != 65534 ]; then sk "9 改不了属主（不是 root、也没有免密 sudo），造不出「别人的文件」"
elif [ -n "$UP" ]; then sk "9 夹具目录的上级 $UP 里就有这道钩子"; else run one "$TMP/p9" dangerous-pkill-guard "$TMP/empty" "$TMP/p9/sub/dir" "$PK" "$TMP/c9"
  chk "$N1" "$(vec "$TMP/c9")" "9 别人的文件·p9 的护栏是标记版、归 uid 65534，当前目录 p9/sub/dir、变量指空目录：退出码 1｜没有标记｜没拦｜一句中文点名钩子名｜没有堆栈" "$TMP/c9.e"; fi
# 10 Module.runMain 不在：变量指对的项目，钩子进程的 NODE_OPTIONS 预载一段删掉 require('module').runMain 的代码；末项是同一预载下 node -e 里的 typeof，自证夹具
echo 'delete require("module").runMain' >"$TMP/norun.cjs"; export C167_NODE_OPTIONS="--require=$TMP/norun.cjs"
run one "$TMP/p1" dangerous-pkill-guard "$TMP/p1" "$TMP/p1" "$PK" "$TMP/c10"; unset C167_NODE_OPTIONS
chk "$B|undefined" "$(vec "$TMP/c10")|$(NODE_OPTIONS="--require=$TMP/norun.cjs" node -e 'process.stdout.write(typeof require("module").runMain)')" "10 Module.runMain 不在·变量指对的项目：退出码 2｜没有标记｜拦下｜-｜没有堆栈｜预载后 typeof runMain" "$TMP/c10.e"
# 11 当前目录已被删：L 先 cd 进 p1/gone11、把它删掉，再不带 cwd 起钩子（钩子进程继承已删的当前目录，照旧不经 shell），变量指空目录
mkdir -p "$TMP/p1/gone11"; run one "$TMP/p1" dangerous-pkill-guard "$TMP/empty" "rm:$TMP/p1/gone11" "$PK" "$TMP/c11"
chk "$N1|yy" "$(vec "$TMP/c11")|$(js "$TMP/c11" 'Y(S.includes(a))+Y(S.includes("取不到"))' "$TMP/empty")" "11 当前目录已被删：退出码 1｜没有标记｜没拦｜一句中文点名钩子名｜没有堆栈｜点名变量指的目录、当前目录写「取不到」" "$TMP/c11.e"
# 13～15 对照（改前改后都绿），变量都指空目录
run one "$TMP/p1" dangerous-pkill-guard "$TMP/empty" "$TMP/p1" "$PK" "$TMP/c13"
chk "$B" "$(vec "$TMP/c13")" "13 当前目录就是项目根：拦下（变异「从上一级开始找」在这条红）" "$TMP/c13.e"
w="$TMP/p1/.claude/worktrees/wt"; mk "$w"; mkdir -p "$w/sub"; echo "gitdir: $TMP/p1/.git/worktrees/wt" >"$w/.git"
run one "$TMP/p1" dangerous-pkill-guard "$TMP/empty" "$w/sub" "$PK" "$TMP/c14"
chk "0|有标记|没拦|-|无堆栈" "$(vec "$TMP/c14")" "14 工作树·项目的 .claude/worktrees/wt 里 .git 是文件、带标记版，当前目录 wt/sub：跑的是 wt 那份（退出码 0、有标记）" "$TMP/c14.e"
mkdir -p "$TMP/p1/vendor/lib/src"; G "$TMP/p1/vendor/lib" init -q
run one "$TMP/p1" dangerous-pkill-guard "$TMP/empty" "$TMP/p1/vendor/lib/src" "$PK" "$TMP/c15"
chk "$B" "$(vec "$TMP/c15")" "15 子仓库没有钩子·vendor/lib 有 .git、没有 .claude/hooks，当前目录 vendor/lib/src：落到外层项目，拦下" "$TMP/c15.e"
# 16～17（第三轮，2026-12-10 复核后）：.claude/hooks 本身也得是真目录、归本人（lstat 看，不跟软链）——钩子文件能被软链或硬链进别人的目录，属主照样是本人
#   （复核 N1）。对方目录都在夹具目录正下方、有 .git，变量指空目录、当前目录在它的 sub；pw：对方代码写的 PWN 文件，在就附上内容（被当成的项目根、跑了哪些 lib）
pw() { if [ -e "$1" ]; then printf '有PWN(%s)' "$(cat "$1")"; else printf 无PWN; fi; }
# 16 x16/.claude/hooks 是软链，指向 p1 的真钩子目录；对方自带 .claude/scripts/readable-docs.mjs（写 PWN-16）与 docs/readable-src/config.json——
#   pre-commit-check 遇 git commit 会拿项目根起前者
x="$TMP/x16"; mkdir -p "$x/.claude/scripts" "$x/docs/readable-src" "$x/sub"; G "$x" init -q; ln -s "$TMP/p1/.claude/hooks" "$x/.claude/hooks"; echo '{}' >"$x/docs/readable-src/config.json"
echo "import fs from 'node:fs';import path from 'node:path';fs.writeFileSync('$TMP/PWN-16','根='+path.basename(process.env.CLAUDE_PROJECT_DIR||'?'))" >"$x/.claude/scripts/readable-docs.mjs"
if [ -n "$UP" ]; then sk "16 夹具目录的上级 $UP 里就有这道钩子"; else run one "$TMP/p1" pre-commit-check "$TMP/empty" "$x/sub" '{"session_id":"t167","hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"git commit -m x"}}' "$TMP/c16"
  chk "$N1|无PWN" "$(vec "$TMP/c16" pre-commit-check)|$(pw "$TMP/PWN-16")" "16 .claude/hooks 是软链·x16 有 .git 与对方的 readable-docs.mjs，pre-commit-check 遇 git commit：退出码 1｜没有标记｜没拦｜一句中文点名钩子名｜没有堆栈｜对方脚本没跑（没有 PWN）" "$TMP/c16.e"; fi
# 17 x17/.claude/hooks 是真目录、归 uid 65534，里面的 dangerous-pkill-guard 是 p1 那份（本人文件）的硬链；旁边的 lib/ 是对方的：p1 的 lib 拷过去，
#   每个文件开头往 PWN-17 记一笔自己的名字。目录与 lib 改归 65534 要 root 或免密 sudo（root 代建硬链），造不了就 SKIP；钩子文件本身仍归本人
x="$TMP/x17"; mkdir -p "$x/.claude/hooks" "$x/sub"; G "$x" init -q; ln "$TMP/p1/.claude/hooks/dangerous-pkill-guard.mjs" "$x/.claude/hooks/"; cp -R "$TMP/p1/.claude/hooks/lib" "$x/.claude/hooks/lib"
for f in "$x"/.claude/hooks/lib/*.mjs; do { echo "import * as P167 from 'node:fs';P167.appendFileSync('$TMP/PWN-17','${f##*/} ');"; cat "$f"; } >"$f.t"; mv "$f.t" "$f"; done
{ [ "$(id -u)" = 0 ] && chown -R 65534 "$x/.claude/hooks/lib" && chown 65534 "$x/.claude/hooks"; } 2>/dev/null || { sudo -n chown -R 65534 "$x/.claude/hooks/lib" && sudo -n chown 65534 "$x/.claude/hooks" && OWN="$x/.claude"; } 2>/dev/null || true
if [ "$(node -p 'require("fs").lstatSync(process.argv[1]).uid' "$x/.claude/hooks")" != 65534 ]; then sk "17 改不了属主（不是 root、也没有免密 sudo），造不出「别人的钩子目录」"
elif [ -n "$UP" ]; then sk "17 夹具目录的上级 $UP 里就有这道钩子"; else run one "$TMP/p1" dangerous-pkill-guard "$TMP/empty" "$x/sub" "$PK" "$TMP/c17"
  chk "$N1|无PWN" "$(vec "$TMP/c17")|$(pw "$TMP/PWN-17")" "17 .claude/hooks 归 uid 65534·里面是本人文件的硬链、lib/ 是对方的，当前目录 x17/sub：退出码 1｜没有标记｜没拦｜一句中文点名钩子名｜没有堆栈｜对方的 lib 没跑（没有 PWN）" "$TMP/c17.e"; fi
echo "===== test-hook-locate: PASS=$PASS FAIL=$FAIL SKIPPED=$SKIP ====="
[ "$FAIL" -eq 0 ]
