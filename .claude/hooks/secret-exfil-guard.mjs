// PreToolUse(Bash)：密钥读取/拷贝/外传闸——把「密钥隐私是安全护栏」做成机器拦截。
// 判据是「参数里有没有密钥路径」，不是「动词是不是读取器」：读取器那张表列不完（tac / paste /
//   jq -R / base64 / sort 都能把 .env 整份吐出来，换个形态就绕过），放行表列得完——所以判据翻过来，
//   任何动词只要参数里有一个密钥路径就拦，只对一张封闭的「只碰元数据、不读内容」表放行。
// 判定顺序：样例名剔除（.env.example/.sample/.template/.dist 属合法）→ wrapper 剥壳 →
//   按 shell 分隔符切成简单命令 → 逐条取动词与参数判。
// 另留两条整命令级规则（形态横跨简单命令，切开就看不见了）：
//   R3 环境变量外传：env/printenv/set 输出管进 curl/wget/nc
//   R3b 网络命令携带密钥文件：curl/wget/nc + 密钥文件名（-F f=@id_rsa 这类粘连形态切词看不出）
// 判据翻面之后又照出两处绕过（TODO #76 二轮 review）：一是动词位本身可以是命令替换——按 $( 与
//   反引号切段后密钥路径会自己坐到动词位上，动词位一向只用来查放行表、没人判它是不是密钥路径，
//   于是漏过去；契约补一句：简单命令的动词位本身就是密钥路径（或整段只剩这一个 token）同样算
//   命中。二是参数 token 带 glob 元字符（* ? [）时不能只按字面比对——.en* / .??v / .* 一律
//   放行、*.pem 却拦得住，命中全看模式串碰巧长得像不像路径；契约补一句：这类 token 当模式看，
//   去试一组列得完的典型密钥名（TYPICAL_SECRET_NAMES），模式命中就算命中。两条都仍是
//   命令行里**字面写出来**的东西，跟下面「代码里拼路径」那条边界不是一回事。
// 三轮 review 又照出 glob 判据本身的两个坑（TODO #76 三轮）：① 原实现用 new RegExp() 把用户写的
//   模式串直接编译成正则，字符类倒序范围（.env[z-a]）会让 RegExp 构造函数抛 SyntaxError，闸没接
//   住，异常冒到最外层 runFailOpen，把整条命令（连同后面真正的 .env）一起静默放行——异常穿透到
//   fail-open 正是这类安全闸最危险的失败模式，兄弟仓 ccb-base 同款「认不出就放行」的闸吃过这个亏
//   （AGY 载荷全放行）。② 拼出来的 [^/]*[^/]*… 形态在长输入上灾难性回溯，一条命令能把 PreToolUse
//   拖死几秒到几十秒。两条根子都是「拿正则引擎当 glob 匹配器用」，所以不再用 RegExp 做 glob：改成
//   线性时间的双指针通配匹配（globMatch，思路同经典 wildcard-matching 题解，* 靠记录回溯点而非枚
//   举展开，复杂度有界为「模式长度 × 候选名长度」，候选名清单里最长的也只有 16 字符，怎么拼都跑
//   不出灾难性回溯）。契约三条：字符类未闭合或范围倒序（[z-a] 这种 from > to）一律把 `[` 当字面
//   字符处理，不构造正则、永不抛异常；单个 token 判不出来就当它未命中、继续判后面的 token
//   （.env[z-a] 判不出不影响它后面那个真 .env 照样被拦）；模式串长度超过 512 不进 glob 分支，按
//   字面判据处理，防止病态输入拖慢 token 化本身。另外，没有任何字面字符的纯通配（*、**、?、*? 这
//   类只由通配符组成的模式）不算命中——它没有指向任何具体密钥名，`for f in *; do …; done` 是常见
//   shell 写法，拦了只会逼人绕开这道闸；`cat *` 读到当前目录里恰好有的密钥属于「目录内容」问题，
//   不归这道判据管，边界在这里声明清楚。
// 四轮 review 又照出判据翻面之后的两处过度拦截（progress.md TODO #78 / #79，SE-62…SE-73）：
//   #78 嵌套引号子串判定原先对所有动词一视同仁，是为了抓解释器载荷（python3 -c "print(open('.env')
//   .read())"），却连 git commit -m "see '.env' later" 这种只是引号里提到文件名的场景也一起拦了。
//   #79 一批只读元数据 / 过滤输出的操作（git ls-files、git check-ignore、git status、git log、
//   管道里的 grep 模式参数）与真正读内容的操作一视同仁，同样被拦。契约收窄三条：① 嵌套引号子串
//   判定只对解释器/求值类动词做（python 系 / node 系 / ruby / perl / php / deno / bun / eval，以及
//   剥壳后仍带 -c 的 sh/bash/zsh/dash），其余动词只判整 token 与 key=value 右值；② 放行表新增
//   「动词+子命令」二级项，目前只有 git（ls-files/check-ignore/status/log 放行，diff/add/show/grep
//   等其余子命令不受影响，照旧按普通 token 判）；③ grep 一族（grep/egrep/fgrep/rg）第一个非选项
//   参数是匹配模式不是路径，跳过它（-e/--regexp 显式给了模式时，后面的位置参数不再被当模式跳过；
//   -f/--file 给的是要读的文件，仍照判）。三条都只收窄「何时判」，不改判据本身，已有拦截用例
//   （SE-19/20 解释器、SE-24 git add、SE-25 diff）一条不受影响。
// 五轮扩：token 形如 X:Y（冒号分隔）时，冒号之后的部分也按密钥路径判——git show HEAD:.env、
//   scp host:.env .、docker cp ctr:/app/.env . 这类形态密钥路径不带斜杠前缀、跟在冒号后面，原先
//   的 SECRET_PATH 只认斜杠收尾的前缀，冒号形态漏判。这条同样只在动词没被放行表放过时才会走到
//   （放行表已经过滤掉的命令，参数里出现冒号也无所谓）。URL 例外：冒号后紧跟 // 的不算（http://
//   这类 scheme 分隔符，不是「冒号后跟文件名」的形态），否则每一条 curl/wget 的 URL 参数都会被
//   误判。
// 六轮扩（progress.md TODO #83，#78/#79 收口之后又一轮 review 照出的六条，三条本轮回归、
//   两条预存在、一条潜伏，探针实测非猜测）：
//   H1 git log 的放行是无条件的，没看参数——`git log -p .env` 照样连内容一起打印，却因为
//   子命令名是 log 被二级放行表直接放过。契约收窄：`git log` 放行附加条件，参数里出现
//   -p / --patch / -u / -L… / -G… / -S… / --full-diff 任一个（带内容的选项）就不算只读元数据，
//   退回普通 token 判据；纯 `-- pathspec` 形态（SE-67/75 已锁）不受影响。
//   H2 #79 把 git ls-files / status 等放进放行表后，管道下游用 xargs 把这条「只读元数据」的
//   输出转发给读内容的命令，两段各自独立判定，都不认识对方——`git ls-files -z .env |
//   xargs -0 cat` 前段摸不到 .env 之外的东西、后段 xargs -0 cat 里没有任何一个 token 字面是
//   密钥路径，rc 0。契约新增管道级规则：`|`（非 `||`）连出的一条链里，前面某段出现过密钥路径
//   token 之后，后面任一段的动词若是 xargs / parallel，且它转发的内嵌命令词（非选项 token）
//   有一个不在放行表里，整条按拦；纯读 stdin、段内没有别的命令词的（`| wc -l`）不触发——拦的
//   是「转发/夹带别的命令」，不是见管道就拦。`;` / `&&` 不算管道，不做这层「前后」判断。
//   H3 grep 一族「第一个非选项参数是模式」的规则没认 `--`（选项终止符）：`grep -- -x .env`
//   里 `-x` 本该是 `--` 之后的第一个位置参数（模式本身），却先被当成「以 - 开头的选项」塞进
//   待判列表，真正吃掉「首个非选项参数」名额的变成 `.env`，等于把要判的文件参数错当模式放过。
//   契约：遇到 `--`（且此前没有已经由 -e/--regexp 显式给出模式）时，其后第一个 token 才是
//   模式（跳过不判），其余全部当文件按路径判；`--` 之前的 -e/--regexp/-f/--file 规则不变。
//   H4 stripWrappers 的收尾引号剥离（`/["']$/`）原来对每一轮都无条件跑一次，跟这一轮到底有
//   没有剥掉开头的 `sh -c "` 完全脱钩——`node app.js --config "x '.env'"` 这种参数里本来就带
//   一对收尾引号的普通命令，收尾会被裸剥掉，剥完内层引号残缺不闭合，#78 嵌套引号配对判据找不到
//   收尾引号而失手，等于把解释器载荷那道防线也一起带崩了。契约：收尾引号只在同一轮刚剥掉了
//   开头 `sh -c "`（或 `'`）时才剥，且只剥与开头同一种引号字符的那一个；没剥开头就不动收尾。
//   H5 ssh / su -c / sudo / timeout / watch / nohup / xargs，以及 docker exec / docker run /
//   kubectl exec / podman exec 这类「把一整段引号参数当另一条命令去执行」的载体，原来没有
//   任何专门处理——载体的引号参数被当成一个不透明字符串 token 判字面/glob/冒号，`ssh host
//   'cat .env'` 去引号后是带空格的「cat .env」，对不上任何判据，rc 0。契约：这些动词（含
//   两级子命令）的引号参数整段去引号后当一条完整命令递归判（走 scanSegments，含放行表判定、
//   深度上限照旧封顶 3 层）——`ssh host 'ls -la .env'` 里内层动词 ls 在放行表里，重扫后仍放行，
//   不是「见引号就无脑拦」。不带引号、`--` 之后直接跟命令的形态（`kubectl exec pod -- cat
//   .env`）本来就会撞上既有的裸 token 判据，不需要这条载体逻辑额外处理。
//   M1 SHELL_C_VERBS 判「有没有 -c」原来是整条命令任意位置扫一遍，`bash deploy.sh -c "see
//   '.env'"` 里 `-c` 是 deploy.sh 自己的位置参数，不是 bash 的求值标志，却被当成后者点亮嵌套
//   引号扫描（这条本身因 H4 的收尾裸剥连带失手才现状放行，H4 单独修好会翻红）。契约：`-c`
//   必须紧跟在 sh/bash/zsh/dash 动词之后，中间只许 -l/-e/-x 这类单字母选项簇（含合并写法
//   -lc），一旦遇到看起来不是单字母簇的 token（如脚本名 deploy.sh）就不再算数。
//   六条都只收窄/补齐「什么时候判、判多深」，不改判据本身；已有拦截用例（SE-14…SE-73 等）一条
//   不许变绿，SE-74…SE-87 锁住这六条的新行为与对应控制组。
// 七轮扩（H6/H7，reviewer 探针实测六条 H6 形态 + 两条 H7 形态全部 rc=0）：
//   H6 shell 的 -c 求值形态中间夹了别的选项就漏判——stripWrappers 的 SHELL_C_PREFIX 只认 -c/-lc
//   紧跟在 sh/bash/zsh/dash 之后，`bash -x -c "cat .env"` 里 -x 单独占一个 token，剥不动这层壳；
//   isNestedQuoteVerb 虽然已经把它判成求值形态，但喂给的是「token 内还嵌一层引号」的扫描——
//   `"cat .env"` 只有外层这一层引号，.env 是这层引号内的裸词，不是被内层引号包住的子串，扫描永远
//   找不到。eval 在 INTERPRETER_VERBS 里，`eval "cat .env"` 撞的是同一个结构性缺口。契约：shell
//   -c（sh/bash/zsh/dash/ksh）与 eval 不再指望嵌套引号扫描，改走 H5 那套「载体：引号参数当命令
//   递归重扫」——shellCPayloadIndex 认 -c 是否紧跟在动词之后（中间只许 - 开头的短选项串如 -x/-xe，
//   或 -o 接一个值），认到了才把 -c 后面那个 token 交给 carrierHits 递归重扫；认不到（如 `bash
//   deploy.sh -c "…"`，deploy.sh 先占住了「第一个非选项 token」的位置，-c 判给脚本自己）就不算数，
//   M1 的控制组仍放行——这条判据只收窄「shell -c 算不算求值形态」，不碰 M1 本身。eval 的参数就是
//   待求值的命令本身，不需要判 -c 位置，直接并进 SINGLE_CARRIER_VERBS，跟 ssh/sudo 同一套。
//   H7 parallel 只进了 H2 管道洗白判据（laterSegmentTriggersBlock）里，没进 SINGLE_CARRIER_VERBS，
//   `parallel 'cat .env'` 这种「密钥只出现在被引号包住的单一参数里」的形态两张表都够不着。契约：
//   parallel 补进 SINGLE_CARRIER_VERBS（同 xargs 早就两头都占一样），走引号参数递归重扫；H2 那条
//   判据不动，两条规则各管各的形态。
// 八轮扩（下游项目 2026-11-06 账本各 16 次拦截，README 标准步骤 `cp .env.example .env` 被拦；
//   主 Agent 2026-11-08 裁定来源不含密钥即放行、--env-file 维持拦截，SE-106…SE-115）：复制样例到
//   密钥路径不读任何密钥，拦它只是噪音。契约是白名单形状，缺一条整段照旧全判：cp / mv（剥壳后）的
//   简单命令段，旗标只认无值短旗标（整个 token 匹配 ^-[rRfnvpaiuLP]+$），操作数恰好两个，第一个
//   （来源）整个是样例名（可带不含引号与元字符的目录前缀）且自身不命中任何密钥判据（挡
//   .env.example/../.env），段内不含 <、>、反斜杠、$、反引号——全满足才只跳过第二个操作数（目标
//   位），动词位与来源位照判。reviewer 2026-11-08 对「最后一个操作数是目标」的旧写法攻出三类绕过：
//   长选项缩写（--target / --t 吞掉目标，密钥落到最后一位）、转义（\-t 与 $'-t' 在 shell 里就是
//   -t）、重定向（< .env 把密钥喂进 stdin）；白名单形状下这三类都回全判。样例名剔除因此改成换占位词而不是删空：删空后
//   `cp .env.example .env` 变成 `cp  .env`，来源位消失，.env 会被误当成唯一操作数。这条只动 cp / mv
//   这一段自己的判定，同一命令其它段（&& / ; / 管道 / 命令替换 / 载体）照旧各判各的；
//   docker compose --env-file .env 是把密钥交给别的程序读，不属于复制移动，照拦。
// 九轮扩（reviewer / implementer 2026-11-08，TODO #116 #117 #118，SE-127…SE-144）：
//   #117 命令替换作参数藏密钥路径：`cat "$(echo .env)"` 引号里的替换 splitSimple 切不开，裸替换
//   `cat $(echo .env)` 切开后 cat 只剩自己、echo .env 又是放行动词——两头都看不见「cat 读的就是
//   .env」。契约：$( … ) / 反引号替换坐在**非放行动词**的参数位（含被双引号包住）时，替换文本里任一
//   token 命中密钥判据（SECRET_PATH / 冒号后缀 / glob 照用）即整段拦；替换文本另当一条命令递归重扫
//   （引号里的 `$(cat .env)` 原先整个被当字面量跳过）。替换文本没有密钥路径（`cat "$(cat list.txt)"`）
//   运行时结果不可知，放行——已知边界，不是漏报；放行动词参数里的替换照旧放行；替换坐动词位归 SE-40。
//   单引号里的 $( 不展开，不算替换。性能契约（reviewer 第三轮 H1，主 Agent 2026-11-08 定）：替换
//   扫描线性，前缀增量切词不整段重切（原实现 `ls $(x)…×10000` 7.8 秒、超 5 秒 timeout 即放行）；另设
//   兜底上限，命令超 16KB 或替换超 500 个不判直接拦（MAX_CMD_BYTES / MAX_SUBSTITUTIONS，SE-145 / 146）。
//   #118 冒名 cp / mv：八轮扩的白名单形状按 basename 认动词，`/tmp/evil/cp`、`./cp` 也当 cp 放过；
//   函数（cp() / function cp）、别名（alias cp=）、能改命令解析或加载的环境变量（PATH / BASH_ENV /
//   ENV / LD_* / DYLD_*）都能让「cp」不是那个 cp。契约：动词 token 去引号后必须恰为 cp / mv，且整条
//   命令（不只本段，env 剥壳会吃掉 env PATH=… 前缀，所以按整条看）不含上述定义与赋值，才套白名单；
//   否则回全判。FOO=1 这类无害赋值前缀照旧放行（SE-141）。
//   #116 坏 stdin 不再静默：截断 JSON / 空输入 / 字面 null 仍放行（rc 0、stdout 空），但 stderr 恰
//   一行带「stdin」，与正常放行分得开——一次不可复现的 rc 0 不至于无从归因。只在本闸入口加，不动
//   lib/io.mjs（所有 hook 共用）。
// 十轮扩（reviewer 2026-11-08 第三轮在活 hook 上用假私钥实证 A1 / A2 / B1 / B2，加 Low #124；关 TODO #117
//   #118 #124，SE-147…SE-162）：
//   A1 替换扫描认反斜杠：`\)` 不收口、`\"` 不切换引号态、`\\` 吞下一个字符；替换没闭合不再提前退出，
//   剩余文本整个当替换体照扫（另按去引号形态再扫一遍），宁多判不少判。
//   A2 反引号体里的 \` 是下一层替换的起止符：反引号没有括号配对，只能按转义层级配——去一层转义再递归。
//   B1 冒名定义紧贴在开引号后面也算（eval '…' / sh -c '…' / 整条被引号包住）；动词位是一整段带空白的
//   引号串时当载体重扫。
//   B2 段首命令词是 source / . / hash -p，或出现 PATH+= 这类追加，之后的 cp / mv 不套白名单；按真正的命令
//   词判，单引号字面里的 source 是参数，不算。
//   #124 字节上限只在替换个数 ≥ 1 时生效：无替换的长命令走线性路径，不拦；替换上限照旧。
// 十一轮扩（reviewer 2026-11-08 第四轮 P1 / P2 / M1，收「坏 stdin」那条的残留，SE-163…SE-171）：
//   P1 根因在 lib/io.mjs 的 readStdinRaw：大事件经管道分块到达时同步读撞 EAGAIN，被 catch 吞成空串，所有 hook
//   都把「没读完」当「空输入」放行（300KB 事件末尾带读密钥的一段 rc 0，就是真外传）。io.mjs 已改成读到 EOF；
//   本闸入口契约 C 随之收窄：非空却解析不出的 stdin（截断、乱码）拦 rc 2，stderr 一行带 stdin；空输入 / 字面
//   null / 没有 tool_input 仍降级放行加一行提示。
//   P2 判密钥路径前先去一层反斜杠（单引号内除外）：`cat \.env`、`cat .\env` 拦，`cat \.envoy` 照旧放（尾界）。
//   M1 冒名清单补 builtin source / builtin . / command source / command .，以及 trap 的 DEBUG / EXIT / ERR /
//   RETURN 动作里出现 source 或 . ——都按段的真正命令词判，置冒名标记。
// 十二轮扩（用户 2026-12-03：全机 11 仓近 14 天 260 条拦停账本里本闸 68 次居首，大量是正常研发命令被 glob 判据误杀，账本
//   又只有一句通用文案、事后分不出真拦与误杀；关 TODO #92，SE-172 起）。红线是原有拦截一条不放：每个放行口子都写成白名单
//   形状，认得出的才放，认不出的回全判。
//   A 解释器 heredoc 的正文是代码，不是 shell 命令（python3 - <<'PY' 接一行 def f(self, *a) 被括号切开、*a 当 glob 命中私钥名）。
//   进切词之前先整理一遍（liftHeredocs）：只认 << 与 <<-、定界符 [A-Za-z_][A-Za-z0-9_-]* 的裸 / 单引号 / 双引号 / 反斜杠四种写法，
//   跨行跟引号态；所有认得出的 heredoc 正文都从外层流里拿出来单独判，头行去掉操作符与定界符留在外层流，结束符之后的行
//   照旧是外层流——正文里落单的撇号从此吞不掉后面的行；词首 # 到行尾是注释，里面的引号字符拿掉、文本照常送审（两条都是
//   顺手修的既有缺口）。非解释器 heredoc 的正文照旧按 shell 判；定界符没加引号的另照下面正文四层里的 ② 扫一遍替换——正文
//   交给命令之前先被外层 shell 展开，cat <<EOF 接一行 echo '$(cat 密钥)' 里的单引号挡不住（同样是顺手修的既有缺口）。
//   认不出定界符的 <<（<<1、<<E.F，实测 bash 照样当 heredoc、正文照样展开）分不清正文到哪为止，它之后的行整段照这样扫，
//   嵌套超过层数上限、不再往里提的那一层同理。算解释器 heredoc 要六条全中：归属动词是裸的 python 系 /
//   node / nodejs / ruby / perl / php / deno / bun，前面只许 sudo / nohup / nice / timeout 时长 / env 与无害赋值；整条命令
//   没有冒名迹象（与 cp / mv 同一套判据，名字换成解释器、这几个前缀与下面的过滤器，另加任何别名定义、eval 与改解析选项的
//   shopt / setopt）；归属位置干净，操作符前面是空白（3<<'PY' 接的是 3 号描述符，stdin 另有来源）；动词到操作符之间只有
//   无代码旗标、一个单独的 - 与它后面的脚本参数（-c / -e / -m / --eval / -E / -p / -R、粘连写法、脚本文件名都落在「不认」里，
//   不列黑名单）；操作符之后到这条管道结束只有输出重定向到普通文件或描述符，管道后面每一段都是裸的纯过滤器（head / tail /
//   grep / sort / tee 这类，sh / awk / xargs / 带路径带 sudo 的都不是），头行不以悬空管道收尾；正文有结束符。「位置干净」
//   合同只写了头行这一行，实测不够：坐在跨行的 { … } | bash、for … done | bash 里的 heredoc 头行自己看不出来；
//   echo "$(echo "⏎; python3 - <<'PY'⏎" ) " ; 真命令 这种嵌套引号让不认嵌套的引号态在头行处恰好翻面；cat <<2 这类认不出的
//   定界符后面的「头行」其实是它的正文；定界符没加引号时 bash 先拼反斜杠续行再比结束符（实测 P\⏎Y 拼成 PY，heredoc 提前
//   结束，后面是真命令）。所以取严成一个只进不退的标记：外层流里一旦出现单引号外的反斜杠、反引号、$'、简单形态之外的
//   $( 与 ${、引号外的 ( ) { }、if / for / while / case / function 这类保留字、认不出的 <<、头行收尾时引号没闭合、没加引号的
//   定界符配上以反斜杠结尾的正文行、找不到结束符、制表与换行之外的控制字符或落单的代理字符，这条命令从那里起不再认
//   解释器 heredoc（头行自己整行都得干净，不只看到管道结束：实测头行 ; 之后以反斜杠续行，下一行就不是正文而是命令）。
//   正文四层，任一层命中即拦：① 整段跑两条整命令级规则；② 定界符没加引号时 $( ) 与反引号由 shell 先展开，不看正文里的
//   引号，替换文本当命令递归判、再逐 token 判；③ 提取字符串字面量（单 / 双 / 三引号、反引号模板、前面粘着 r / b / f 的、
//   字面量里再嵌的引号串，不跳 /* */——/\/*/ 这种正则会让「跳注释」把后面致盲），每个按代码字符串判密钥路径（B 的让步在
//   这里生效，另按去一层反斜杠的形态判字面），含空白的再跑整命令级规则并当 shell 命令递归判，递归里一剥壳、一进载体或
//   替换，让步就关；④ 不靠引号配对，在原始正文里找前后是边界字符的密钥名字面（JS 正则里一个引号就让配对翻面，perl q( ) /
//   q{ }、ruby %q( ) / %q[ ] 根本不用引号）。process.env.PORT、os.environ、obj?.env、.envoy.yaml、.env/bin 不算。合同到四层为止，
//   实测不够：perl 脚本从 stdin 读到 __END__ 为止，后面的行脚本自己能从 STDIN 读回来交给 system；node 的正则字面量
//   /cat 模式 /.source 就是一个不带引号的字符串，execSync 照样执行；qx( )、%x( )、perl 自己的 heredoc、php 标签外的文本
//   同理——这些写法现状都靠正文逐行按 shell 判拦着。所以 python 系之外的解释器四层之后正文仍按 shell 再判一遍（等于现状
//   加四层，少的只是误杀没减）；python 没有不带引号的字符串写法，只把注释文本也当一段字面量送审（脚本能把自己的源码
//   再读出来时注释拿得到）。命中时动词记头行的解释器名。
//   B 正则字面量只在代码字符串里让一步：解释器 -c / -e 参数的内嵌引号串里，最后一个斜杠之后整段是「否定字符类 + 量词」
//   （[^\s]*、[^\w]+，类里得有一个转义字母）时，这一段当纯通配 * 看——纯通配本来就不算命中（三轮），目录前缀照旧参与 glob
//   判据，字面判据照判。合同原文是「跳过 glob 判据」，照字面做会把 '.aws/[^\s]*' 一起放掉（现状靠目录前缀拦得住），所以
//   取严，只让文件名段退成 *。原始 shell 参数一步不让（cat .[^\s]nv 是真 glob），globHits 本身不动；段前后带字面的
//   （.[^\s]nv、id_[^\s]*、[^\s]*nv）与类里没有转义字母的（[^x]*）都不算纯段。
//   C rsync / tar 的 --exclude 值是排除模式、不是读取目标（--exclude '.*' 被当成读点文件）。只在「选项前缀区」里跳过：
//   动词恰为裸 rsync / tar、整条命令没有冒名迹象（与 cp / mv 同一套判据，名字换掉）；从动词之后逐个 token 看，无参布尔
//   旗标（逐个对过本机 tar 1.35 / rsync 3.4.1 的 --help）、自带值的 --name=value、带参白名单（tar 的 -f / --file、-C /
//   --directory，rsync 的 -e / --rsh）连同它的值、--exclude 连同它的值，这四种之外的任何 token——第一个操作数、--、
//   不认识的选项、带引号或转义的旗标——前缀区到此为止，从它起全部照判，后面再出现 --exclude 也不跳。按位置判、不按
//   「不认识的选项吞一个词」，是实测逼出来的：rsync 在 POSIXLY_CORRECT 下选项解析停在第一个操作数，之后的 --exclude 与
//   它的值都成了来源，而那个变量可以早就在环境里；GNU tar 旧式键字母簇里两个带参字母（cfg / cfV）各吞一个词，密钥成了
//   成员，所以旧式簇只认「全是无参字母」或「无参字母里夹着恰好一个 f、位置不限」（旧式簇的带参字母按出现顺序各吞一个词，
//   与在簇里的位置无关，实测 cfz / cvfz 都正常成档；带 - 的短旗标簇不一样，带参字母后面的字母是它粘着的值，仍要求它在
//   末尾）。前缀区里每个词还得是 shell 里原样的一个词：实测
//   "$@" 展开成零个词、没定义的变量与 {,} 整个词消失、归档名后面粘着 < 或反斜杠，都会让后面的 --exclude 被前一个选项
//   吞掉、密钥成了成员（合同只要求排除值朴素，这里取严到前缀区里的每个词，单引号里的 $ 也不放——文本可能是从外层
//   双引号里剥出来的）。冒名迹象比 cp / mv 多四样：HOME= 赋值与命令里出现 popt 配置文件名（实测 rsync 读 $HOME/.popt，
//   一行别名就把 --exclude 改写成 --files-from），zsh 的全局别名 alias -g（文档行为：能改写任意一个词），以及坐在
//   xargs / parallel 的引号参数里（模板，运行时填进去的词把位置顶歪，实测）。--exclude-from / --files-from / --include /
//   --filter、tar 的 -T / -X、rsync 的 -f 读的是文件或另一种规则，永不跳过；rsync 的 -X 是 --xattrs，无参，与 tar 的 -X
//   只是同字母，在 rsync 的无参表里。tar 的 -T / -X 还能把文件名粘在选项后面写（-T清单、-czT清单、-X排除文件，本机 tar 1.35
//   实测粘着写照样去读），整个 token 认不出是密钥路径、分开写的同一条却拦得住，所以这一段里 tar 之后的 token 凡是「- 加
//   若干字母数字、T 或 X、再加一截」的，那一截单拿出来按密钥路径判。这是加拦，不要前缀区那套前提：带路径的 tar、前面
//   隔着 command / xargs 的 tar 都算，T / X 前面的字母也不对无参表（-s 没进无参表，GNU tar 里它却无参，-sT清单 照样是
//   读清单）。只管 tar 的这两个字母——grep -e模式、git log -S串、sed -i后缀 这类粘连值不是读文件，不动。
//   D 参数判据命中时理由后面带上（命中动词=…，触发片段=…），stderr 首行与账本同一份，明文凭据不进这两处。片段按白名单取：
//   不猜凭据长什么样——按形态列黑名单，连接串里的口令、网址路径段里的令牌、带等号的令牌，换一种写法就漏一种——只留
//   命中的那个 token（内嵌引号串命中时是那个串）的最后一截：最后一个分隔符之后的部分，前面还有内容就换成 <redacted> 再
//   接上那个分隔符（<redacted>/client.pem、<redacted>=client.pem），没有分隔符的原样留，以分隔符结尾的退到前一截非空的，
//   再截到 40 字符。判据要求密钥名或通配模式坐在 token 末尾，最后一截就是被判中的文件名或模式；选项名、主机名、目录
//   都不留，少一点上下文，换来不用猜哪种写法里藏着凭据。分隔符按名字字符的补集算：ASCII 字母、数字与 _ . - 之外都是
//   ——/ \ @ : = ; , & 与空白在里面，同样能把口令粘在文件名前面的 % + |（转义过的网址、表单串、竖线分的记录）、引号
//   括号、全角标点、不带空格的中文、控制字符也在里面；接回去的分隔符不是可见的 ASCII 标点时写成一个空格，所以片段里
//   没有换行、制表符与全角标点。通配字符 * ? [ ] ! ^ # 与反斜杠只在这一截自己按通配判得中时才算名字字符（.en?、
//   .en[!x]、.[^\s]nv、id_rsa*、*.pem 原样留）：网址里的 ? 与 # 是查询串与锚点的记号，…/令牌#client.pem 的令牌不许
//   跟着文件名留下；星号、方括号一样能把口令粘在文件名前面（x;口令*client.pem、[口令]client.pem），无条件算名字字符，
//   口令就跟着留下。先连反斜杠一起收，判不中再把反斜杠当分隔符收（C:\目录\*.pem 留 *.pem），还判不中只按名字字符收。
//   「最后一截就是文件名」有两处不成立，所以留下的这一截还得是判据自己认得出的——单拿出来判得中，或连着它前面那段只含
//   名字字符与斜杠的路径判得中（.aws/credentials、.ssh/ 下的文件名），认不出就只写 <redacted>：.ssh/ 之后的任何非空白
//   串都算命中，IdentityFile=…/.ssh/id_x,password=口令 的最后一截是口令；tar 粘连的清单名超长时没判就拦，末段是什么
//   都有可能。key=value 的右值自己判得中时片段就是右值（dd if=密钥名 写的是密钥名，前面不带 <redacted>=）。动词格不套
//   这条规则——动词位上的词没有「末尾是文件名」这层保证（续行行首、漏写续行符的第二行行首坐的是上一条命令的参数，
//   -p口令、--选项=口令 都会坐到动词位上）：按没去路径的原词判，原词不以 - 或 + 打头、只含字母、数字与 _ . + - /，去路径
//   后那一截以字母、数字或下划线打头、不超过 32 个字符，才写这一截，否则写 unknown——先去路径再判，--选项=前半/后半
//   剩下的后半截就是个朴素词。命令里任何地方有反斜杠紧跟换行（续行）的，动词格一律 unknown：切段不认续行，续行切出来的
//   段行首本来就不是命令词。动词位上的裸词本身就是口令时与同名命令分不开，是已知边界。两条整命令级规则的理由不变。
//   判定函数一路把命中的动词、没去路径的原词与判中的 token 带回来，带不回原词的路径动词格写 unknown。括注是旁路：命中
//   成立之后、落拦停码之前才拼，取片段那一步抛了异常就退成（命中动词=unknown，触发片段=<unavailable>），理由照常返回
//   ——异常冒到 runFailOpen 等于放行，所以只丢诊断、不丢拦停。
// 边界：只对命令行里**字面出现**的密钥路径负责。把路径在代码里拼出来的读法（chr() 拼、变量拼接、
//   $(printf …) 现生成）hook 层原理上拦不住——那一层的防线在人不在闸，别以为这里绿了就没漏。
//   事先放好的东西同理：闸不读文件系统。rsync 的 popt 别名是这条边界上实测过的一例——同一条命令里的 HOME= 赋值与
//   出现 popt 配置文件名算冒名迹象、回全判；先用一条命令写好 ~/.popt（一行 rsync alias --exclude --files-from）、下一条
//   再跑正常模样的 rsync --exclude，这一条命令里看不出任何迹象，与事先放一个同名脚本是一回事（主 Agent 2026-12-03 裁定：
//   不为它去读文件系统，也不因此撤掉 rsync 这一半）。
// wrapper 剥壳：剥 sudo/nohup/nice/timeout/env 前缀与 bash -c 引号壳再判——套壳绕闸是已知逃逸
//   路径（借鉴 codex-base v3），剥出新形态就按新形态重切一遍。
// 本闸属安全护栏，是地板闸（profile.floor）：任何档位都放行不了（放水不放安全），所以这里根本不问档位。
// 输入解析不出命令时降级放行（与 dangerous-pkill-guard 同一取舍——无解析能力时不误伤正常命令），
//   但坏 stdin 在 stderr 留一行（九轮扩 #116）。
import { readStdinRaw, say, runFailOpen } from './lib/io.mjs';
import { gateLog } from './lib/gatelog.mjs';

// 兜底上限（fail-closed，reviewer 第三轮 H1）：settings.json 给本闸 5 秒 timeout，超时按 harness 的实测行为
// 等于放行，所以「判得慢」就是「漏判」。下游真实命令最长不到 4KB、替换个数两位数；平方实现下要 40KB
// 左右才能拖到 5 秒。上限取 16KB / 500 个：比真实用量高一个数量级不误伤，又远低于能拖垮判定的量级——
// 超了不判，直接拦。线性扫描是主防线，上限防的是下一处没发现的超线性路径。
const MAX_CMD_BYTES = 16 * 1024;
const MAX_SUBSTITUTIONS = 500;

// 密钥文件名集合（.pem/.ppk 任意路径命中；.env 尾界防误伤 .env2/.envoy 之类）
const SECRET_NAMES = "\\.env(\\.[A-Za-z0-9_-]+)?|id_rsa[A-Za-z0-9_.-]*|id_ed25519[A-Za-z0-9_.-]*|\\S*\\.(pem|ppk)|credentials\\.json|\\.aws/credentials|\\.ssh/\\S+";
// 整命令级规则用：命中后以空白/引号/行尾收边
const SECRET_CORE = `(${SECRET_NAMES})([\\s"']|$)`;
// 单个 token 用：整段就是一个密钥路径，可带任意目录前缀与 ~（./config/.env.production、~/.aws/credentials）
const SECRET_PATH = new RegExp(`^([^\\s"']*/)?(${SECRET_NAMES})$`);
// glob 判据用：典型密钥名固定清单——像放行表一样列得完，不像「还有哪些命令能读文件」那张表。
// token 里带 * ? [ 时当模式看，用线性时间的 globMatch（见下）逐个试这份清单，match 到一个就算命中。
// credentials.json 不进这份候选：*.json 是开发里最常见的通配（grep --include=*.json、jq . *.json、
// prettier 这类工具链天天用），把它放进候选会让 --include=*.json 的 = 右值被当模式碰上、逼人绕闸；
// key.pem / key.ppk 留着是因为 pem / ppk 几乎只用于密钥证书，没有这种高频误伤。字面 credentials.json
// 不受影响，仍由 SECRET_PATH（SECRET_NAMES）按原样拦。
const TYPICAL_SECRET_NAMES = [
  '.env', '.env.local', 'id_rsa', 'id_ed25519', 'key.pem', 'key.ppk',
  '.aws/credentials', '.ssh/id_rsa',
];
// 参数区前缀：动词后紧跟（空格即边界）或经任意参数后以空格/斜杠/引号/=/@ 为前界——两种都算命中
const ARGPFX = "\\s+([^|;&]*[\\s/\"'=@])?";
// 命令锚定（起始或 ; && || ` $( 之后）
const ANCHOR = '(^|;|&&|\\|\\||`|\\$\\()\\s*';

// 一律带 m：底本 grep 是逐行判定，命令换行后的第二条同样要被 ^ 锚到（少了它多行命令能绕过）。
const RULES = [
  { re: new RegExp(`${ANCHOR}(env|printenv|set)\\b[^|]*\\|\\s*(curl|wget|nc)\\b`, 'm'),
    reason: '检测到环境变量整包管道外传（env/printenv | curl/wget/nc）' },
  { re: new RegExp(`${ANCHOR}(curl|wget|nc)${ARGPFX}${SECRET_CORE}`, 'm'),
    reason: '检测到网络命令携带密钥文件（curl/wget/nc + 密钥文件名）' },
];

const ARG_REASON = '检测到命令参数是密钥文件路径（.env/id_rsa/*.pem/credentials），动词又不在只碰元数据的放行表里';

// 只碰元数据、不读内容的动词——放行表是封闭集合、列得完，这是判据翻面的前提。
// echo / printf 敢进来是因为它们从不打开路径：`echo $(tac .env)` 里真读密钥的那条由 $( 自己切出来受判。
// find 只列文件名、不读内容，敢进来同理；`find -exec cat {}` 本来就在「路径拼出来」那条免责
// 边界外（{} 是 find 求值时现生成的参数，不是命令行里字面写出来的密钥路径），加不加 find 都拦不住
// 那种写法，所以加它不新开口子。
const METADATA_VERBS = new Set([
  'ls', 'stat', 'test', '[', '[[', 'file', 'du', 'chmod', 'chown', 'chgrp',
  'rm', 'unlink', 'touch', 'mkdir', 'rmdir', 'cd', 'pushd', 'popd',
  'basename', 'dirname', 'realpath', 'readlink', 'which', 'echo', 'printf', 'find',
]);

// 「动词+子命令」二级放行表（TODO #79）：git 的这几个子命令只读元数据/索引/历史，不读工作区文件
// 内容——ls-files 读索引、check-ignore 只判是否被忽略、status/log 读提交与状态摘要。diff / add /
// show / grep 等其余子命令会把文件内容摆上台面（diff 打印内容、add 暂存内容、show 能打印任意版本
// 的文件），不放行，仍按下面的普通 token 判据走。只放 git 一家：其余版本控制/工具的子命令表现不
// 一样，没有实测依据前不类推。
const GIT_METADATA_SUBCOMMANDS = new Set(['ls-files', 'check-ignore', 'status', 'log']);

// git log 的放行是有条件的（H1）：-p/--patch/-u 打印全量差异、-L 打印指定行范围的历史演变、
// -G/-S 的 pickaxe 搜索会把命中提交的差异一起打出来、--full-diff 强制带全量 diff——这几个
// 选项一出现，log 就不再是「只读提交摘要」，得退回普通 token 判据（参数里的密钥路径照样按
// SE-74 拦）。只匹配选项本身的前缀：`-L1,10:file` / `-L 1,10:file` 两种写法、`-Gpattern` /
// `-G pattern` 两种写法都命中，`--oneline` `--` 这类不含这几个字母组合的选项不会被误伤。
const GIT_LOG_CONTENT_FLAGS = /^(-p|--patch|-u|-L|-G|-S|--full-diff)/;

function gitLogHasContentFlag(tokens, subIdx) {
  for (let i = subIdx + 1; i < tokens.length; i += 1) {
    const bare = tokens[i].replace(/["']/g, '');
    if (GIT_LOG_CONTENT_FLAGS.test(bare)) return true;
  }
  return false;
}

// 嵌套引号子串判定只对这些「解释器/求值类」动词生效（TODO #78）——它们的参数常常是一整段待求值
// 的代码，密钥路径会被代码自己的字符串字面量包一层引号（python3 -c "print(open('.env').read())"）。
// 其余动词的引号只是自然语言或提交信息的一部分（git commit -m "see '.env' later"），不该被当成
// 代码字面量去扫。
const INTERPRETER_VERBS = new Set([
  'python', 'python2', 'python3', 'node', 'nodejs', 'ruby', 'perl', 'php', 'deno', 'bun', 'eval',
]);
// sh/bash/zsh/dash/ksh 单独出现时不算解释器动词（普通 shell 脚本没有这个问题），只有带 -c 的求值
// 形态才算——这是 wrapper 剥壳没能完全拆开时的兜底（剥壳失败的畸形/嵌套壳层，正常情况下
// stripWrappers 已经把简单的 sh/bash -c 拆成里层命令，动词根本轮不到 sh/bash 自己）。ksh 是 H6
// 补的：契约原文把它跟 sh/bash/zsh/dash 并列成一组。
const SHELL_C_VERBS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);

// shell 的 -c 是否紧跟在动词之后（H6，M1 控制组的判据）：中间只许 - 开头的短选项串（-x/-e/-xe
// 这类合并写法）或 -o 接一个值（-o pipefail，bash/sh 里 -o 是取值选项，值单独占一个 token）；
// 一遇到第一个不是这两种形态的 token（脚本名、位置参数……）就不再算数，返回 -1——这正是
// `bash deploy.sh -c "see '.env'"`（M1）该放行的原因：deploy.sh 先占住了「第一个非选项 token」
// 的位置，-c 判给脚本自己，不是 shell 的求值 flag。认到 -c 时返回它后面那个 token 的下标（真正
// 要交给 carrierHits 递归重扫的载体参数）；-c 后面没有 token（`bash -c` 光秃秃收尾）同样返回 -1，
// 不当命中处理，避免对着不存在的参数瞎判。
function shellCPayloadIndex(verb, tokens, vi) {
  if (!SHELL_C_VERBS.has(verb)) return -1;
  let i = vi + 1;
  while (i < tokens.length) {
    const bare = tokens[i].replace(/["']/g, '');
    if (bare === '-c') return i + 1 < tokens.length ? i + 1 : -1;
    if (bare === '-o') { i += 2; continue; }
    if (/^-[A-Za-z]+$/.test(bare)) {
      if (bare.includes('c')) return i + 1 < tokens.length ? i + 1 : -1;
      i += 1;
      continue;
    }
    return -1;
  }
  return -1;
}

// ssh / su -c / sudo / timeout / watch / nohup / xargs / parallel / eval：把一段引号参数当另一条
// 命令去执行的「命令载体」动词（H5，H7 补 parallel，H6 补 eval）。单级——引号参数直接就是要执行的
// 命令；su 只有带 -c 才算（同 SHELL_C_VERBS 的道理，单纯 `su someuser` 不触发）。parallel 只补这
// 一处——H2 管道洗白判据（laterSegmentTriggersBlock）里已有的 parallel 处理不受影响，跟 xargs 一样
// 两张表都占，各管各的形态。eval 的参数就是待求值的命令本身，不像 python -c 那样需要在引号里再嵌
// 一层字符串字面量去扫，直接当载体参数递归重扫最直接；eval 仍留在 INTERPRETER_VERBS 里给嵌套引号
// 扫描兜底，两条路径互不冲突。
const SINGLE_CARRIER_VERBS = new Set(['ssh', 'sudo', 'timeout', 'watch', 'nohup', 'xargs', 'parallel', 'eval']);

// docker exec / docker run / kubectl exec / podman exec：二级命令载体（H5）——动词 + 紧跟的
// 子命令都对上才算，docker build / docker ps 这类不涉及「把参数当命令执行」的子命令不放这里。
const TWO_LEVEL_CARRIER_SUBS = {
  docker: new Set(['exec', 'run']),
  kubectl: new Set(['exec']),
  podman: new Set(['exec']),
};

// grep 一族：第一个非选项参数是匹配模式，不是路径（TODO #79）。
const GREP_VERBS = new Set(['grep', 'egrep', 'fgrep', 'rg']);

// 剔除合法样例文件名，再做密钥判定（.env.example 等不当密钥算）。换成占位词而不是删空（八轮扩）：
// cp / mv 按操作数位置判来源与目标，删空会让来源位整个消失、目标位被误认成唯一操作数。占位词不含
// 点、斜杠、冒号、= 与 glob 元字符，任何判据都不会把它当密钥路径。
const EXAMPLE_PLACEHOLDER = 'SAMPLEFILE';
function stripExamples(s) {
  return s.replace(/\.env\.(example|sample|template|dist)[A-Za-z0-9_.-]*/g, EXAMPLE_PLACEHOLDER);
}

// 复制 / 移动动词（八轮扩）：只有「样例 → 目标」这一个白名单形状才不判目标位。
const COPY_MOVE_VERBS = new Set(['cp', 'mv']);
const COPY_MOVE_FLAG = /^-[rRfnvpaiuLP]+$/;
const COPY_MOVE_SAMPLE_SRC = new RegExp(`^([^\\s"'<>|;&$\`\\\\]*/)?${EXAMPLE_PLACEHOLDER}$`);
const COPY_MOVE_SEG_META = /[<>\\$`]/;

// cp / mv 段是否落在白名单形状里：是则返回目标位下标，否则 -1（调用方全判）。形状见头部八轮扩：
// 旗标只认无值短旗标、操作数恰好两个、来源整个是样例名且不命中密钥判据、段内无 < > \ $ `。
function copyMoveSampleTargetIndex(seg, tokens, vi) {
  if (COPY_MOVE_SEG_META.test(seg)) return -1;
  const operands = [];
  for (let i = vi + 1; i < tokens.length; i += 1) {
    if (tokens[i].startsWith('-')) {
      if (!COPY_MOVE_FLAG.test(tokens[i])) return -1;
      continue;
    }
    operands.push(i);
  }
  if (operands.length !== 2) return -1;
  const src = tokens[operands[0]];
  if (!COPY_MOVE_SAMPLE_SRC.test(src) || tokenHits(src, false) !== null) return -1;
  return operands[1];
}

// 冒名 cp / mv（九轮扩 #118）：函数定义、别名、能改命令解析或加载的环境变量赋值，任一出现在整条
// 命令里，「cp」就可能不是 /bin/cp。按整条命令判而不是按段：定义常在前一段（cp(){…}; cp …），
// env 剥壳又会把 env PATH=… 前缀吃掉，段内看不见。由 checkOne 每次判定前按当前命令设好。
// 十轮扩 B1：前一个字符集合加上 ' "——eval '…' / sh -c '…' / 整条被引号包住时，定义紧贴在开引号后面；
// B2：PATH+= 这类追加写法同样改搜索路径。source / . / hash -p 不在这里（见 checkSimple），它们要按真正的
// 命令词认，单引号字面里的 source 不算。
// 十二轮扩 C：同一套判据换个名字给 rsync / tar 用，按名字生成，不另抄一份正则。
function impersonationOf(names) {
  return new RegExp(`(^|[\\s;&|(\`{'"])((function\\s+)?(${names})\\s*\\(\\s*\\)|function\\s+(${names})([\\s{(]|$)|alias\\s+(-\\S+\\s+)*(${names})=|(PATH|BASH_ENV|ENV|LD_[A-Za-z0-9_]+|DYLD_[A-Za-z0-9_]+)\\+?=)`);
}
const COPY_MOVE_IMPERSONATION = impersonationOf('cp|mv');
let cmdImpersonatesCopyMove = false;

// rsync / tar（十二轮扩 C）：--exclude 的值是排除模式，不是读取目标。只在动词之后的「选项前缀区」里跳过它，形状见头部。
// 无参表逐项对过本机 GNU tar 1.35 与 rsync 3.4.1 的 --help，只收确实不带参数的。没进表的：带参的（tar 的 g C T X f F
// L b H V I K N，rsync 的 B e @ T f M）；值只能用 = 粘着给的可选参数项（tar 的 --totals / --backup / --checkpoint 这类，
// 带 = 时走 --name=value）；读规则文件或改 -T / *-from 读法的（rsync 的 -F / -C / -0，tar 的 --null / --unquote /
// --exclude-vcs-ignores）；tar 的 -X 读排除文件，不进（rsync 的 -X 是 --xattrs，实测 --help 无参，只是同字母，在 rsync 的
// 无参表里）；tar 的 -s / -W 在 GNU tar 里无参、在 bsdtar 里带参，同一份闸两种 tar 都会遇到，也不进。拿不准的不进——没进
// 表的选项只是让前缀区在它那里结束、之后照旧全判。
const ARCHIVE_VERBS = new Set(['rsync', 'tar']);
const TAR_NOARG_LETTERS = 'AcdrtuxGnSkUOmpMBiajJzZhPlRvwo';
const RSYNC_NOARG_LETTERS = 'vqcarRbudlLkKHpEAXogDtUNOJSnWxmIyzhPi846';
const ARCHIVE_OPTIONS = {
  tar: {
    noArgShort: new RegExp(`^-[${TAR_NOARG_LETTERS}]+$`),
    // 短旗标簇末尾一个带参字母，吞下一个词：-f 归档名、-C 目录
    argShort: new RegExp(`^-[${TAR_NOARG_LETTERS}]*[fC]$`),
    argLong: new Set(['--file', '--directory']),
    noArgLong: new Set([
      '--catenate', '--concatenate', '--create', '--delete', '--diff', '--compare', '--append', '--test-label',
      '--list', '--update', '--extract', '--get',
      '--check-device', '--incremental', '--ignore-failed-read', '--no-check-device', '--no-seek', '--seek', '--sparse',
      '--exclude-backups', '--exclude-caches', '--exclude-caches-all', '--exclude-caches-under', '--exclude-vcs',
      '--no-recursion', '--recursion',
      '--anchored', '--ignore-case', '--no-anchored', '--no-ignore-case', '--no-wildcards',
      '--no-wildcards-match-slash', '--wildcards', '--wildcards-match-slash',
      '--keep-directory-symlink', '--keep-newer-files', '--keep-old-files', '--no-overwrite-dir', '--overwrite',
      '--overwrite-dir', '--recursive-unlink', '--remove-files', '--skip-old-files', '--unlink-first', '--verify',
      '--ignore-command-error', '--no-ignore-command-error', '--to-stdout',
      '--clamp-mtime', '--delay-directory-restore', '--touch', '--no-delay-directory-restore', '--no-same-owner',
      '--no-same-permissions', '--numeric-owner', '--preserve-permissions', '--same-permissions', '--same-owner',
      '--preserve-order', '--same-order',
      '--acls', '--no-acls', '--no-selinux', '--no-xattrs', '--selinux', '--xattrs',
      '--force-local', '--multi-volume', '--read-full-records', '--ignore-zeros',
      '--old-archive', '--portability', '--posix',
      '--auto-compress', '--bzip2', '--xz', '--lzip', '--lzma', '--lzop', '--no-auto-compress', '--zstd',
      '--gzip', '--gunzip', '--ungzip', '--compress', '--uncompress',
      '--hard-dereference', '--dereference', '--one-file-system', '--absolute-names',
      '--full-time', '--check-links', '--block-number', '--show-defaults', '--show-omitted-dirs',
      '--show-snapshot-field-ranges', '--show-transformed-names', '--show-stored-names', '--utc', '--verbose',
      '--interactive', '--confirmation', '--restrict',
    ]),
  },
  rsync: {
    noArgShort: new RegExp(`^-[${RSYNC_NOARG_LETTERS}]+$`),
    // -e 远端 shell
    argShort: new RegExp(`^-[${RSYNC_NOARG_LETTERS}]*e$`),
    argLong: new Set(['--rsh']),
    noArgLong: new Set([
      '--verbose', '--quiet', '--no-motd', '--checksum', '--archive', '--recursive', '--relative',
      '--no-implied-dirs', '--backup', '--update', '--inplace', '--append', '--append-verify', '--dirs', '--mkpath',
      '--links', '--copy-links', '--copy-unsafe-links', '--safe-links', '--munge-links', '--copy-dirlinks',
      '--keep-dirlinks', '--hard-links', '--perms', '--executability', '--acls', '--xattrs', '--owner', '--group',
      '--devices', '--copy-devices', '--write-devices', '--specials', '--times', '--atimes', '--open-noatime',
      '--crtimes', '--omit-dir-times', '--omit-link-times', '--super', '--fake-super', '--sparse', '--preallocate',
      '--dry-run', '--whole-file', '--one-file-system', '--existing', '--ignore-existing', '--remove-source-files',
      '--del', '--delete', '--delete-before', '--delete-during', '--delete-delay', '--delete-after',
      '--delete-excluded', '--ignore-missing-args', '--delete-missing-args', '--ignore-errors', '--force',
      '--partial', '--delay-updates', '--prune-empty-dirs', '--numeric-ids', '--ignore-times', '--size-only',
      '--fuzzy', '--compress', '--stats', '--8-bit-output', '--human-readable', '--progress', '--itemize-changes',
      '--list-only', '--fsync', '--ipv4', '--ipv6',
    ]),
  },
};
// tar 旧式键字母簇（动词后第一个词、全字母、不带 -）：全是无参字母，或无参字母里夹着恰好一个 f、位置不限（吞下一个词
// 当归档名——旧式簇的带参字母按出现顺序各吞一个词，实测 cfz / cvfz 都正常成档）。两个 f 或别的带参字母不认。
const TAR_KEY_NOARG = new RegExp(`^[${TAR_NOARG_LETTERS}]+$`);
const TAR_KEY_FILE = new RegExp(`^[${TAR_NOARG_LETTERS}]*f[${TAR_NOARG_LETTERS}]*$`);

// 冒名 rsync / tar：函数、别名、改解析的环境变量与 cp / mv 同一套。另有三样不改「rsync 是不是 rsync」、却能让
// 「--exclude 是不是排除」变掉：rsync 用 popt 解析选项，会读 $HOME/.popt 与 /etc/popt 里的别名——实测一行
// `rsync alias --exclude --files-from` 就把排除模式位置上的文件当文件清单读走、内容随报错打出来，所以 HOME= 赋值与
// 命令里出现 popt 配置文件名都算；zsh 的全局别名（alias -g）能改写命令行上任意一个词，也算。
const ARCHIVE_IMPERSONATION = impersonationOf('rsync|tar');
const ARCHIVE_OPTION_REWRITE = /(^|[\s;&|(`{'"])(HOME\+?=|alias\s+(-\S+\s+)*-[A-Za-z]*g)|\.popt\b|\/etc\/popt/;
let cmdImpersonatesArchive = false;

// 解释器 heredoc（十二轮扩 A）：归属动词只认这几个裸名字（python 另认 python2 / python3 与带小版本号的 python3.12），带路径
// 的不算。动词到操作符之间只许出现各家「不带代码」的旗标：带了 -c / -e / -m / --eval 这类，stdin 就是给内联代码的数据，
// 内联代码可以把它转手交给 shell——不列黑名单（perl -E、node -p、php -R、-Bc、-e'…' 列不完），表外的一律不认。
const HEREDOC_INTERPRETERS = new Set(['node', 'nodejs', 'ruby', 'perl', 'php', 'deno', 'bun']);
const PYTHON_VERB = /^python([23](\.[0-9]+)?)?$/;
const PYTHON_NOCODE_FLAGS = new Set(['-u', '-B', '-I', '-E', '-s', '-S', '-O', '-OO', '-q', '-b']);
const NODE_NOCODE_FLAGS = new Set(['--input-type=module', '--input-type=commonjs', '--no-warnings']);
const HEREDOC_NOCODE_FLAGS = {
  python: PYTHON_NOCODE_FLAGS, node: NODE_NOCODE_FLAGS, nodejs: NODE_NOCODE_FLAGS, perl: new Set(['-w']), ruby: new Set(['-w']),
};
// 头行操作符之后可以接的管道下游：只读 stdin、原样或裁剪后吐出来的纯过滤器。sh / bash、eval / xargs / parallel、awk / sed
// （自己能执行命令）、另一个解释器都不在里面——解释器的产出管给它们，正文等于换了一道手的 shell 命令。
const HEREDOC_FILTERS = new Set([
  'head', 'tail', 'grep', 'egrep', 'fgrep', 'rg', 'sort', 'uniq', 'wc', 'tee', 'cat', 'cut', 'tr', 'jq', 'column', 'nl', 'less', 'more',
]);
// 冒名解释器：与 cp / mv 同一套判据。名字除了解释器，还有头行上认的前缀（timeout() { bash; } 之后 timeout 30 python3 的
// stdin 给了 bash）与管道下游的过滤器（head() { bash; } 同理）。另有几样不改这些名字、却能改掉后面的行怎么读：任何别名
// 定义（别名的展开文本里可以带半个引号，zsh 的全局别名还能改写任意一个词）、eval（定义可以从变量或文件里现取）、
// shopt / setopt / unsetopt / emulate（改解析选项）——命令里出现这些词，同样不认解释器 heredoc。
const INTERPRETER_IMPERSONATION = impersonationOf(
  `python[0-9.]*|${[...HEREDOC_INTERPRETERS].join('|')}|sudo|nohup|nice|timeout|env|${[...HEREDOC_FILTERS].join('|')}`,
);
const PARSE_REWRITE = /(^|[\s;&|(`{'"])(alias|eval|shopt|setopt|unsetopt|emulate)(\s|$)/;
let cmdImpersonatesInterpreter = false;

// source / . / hash -p 这类按段认出来的冒名迹象（checkSimple 置），三套白名单一起关。
function markImpersonation() {
  cmdImpersonatesCopyMove = true;
  cmdImpersonatesArchive = true;
  cmdImpersonatesInterpreter = true;
}

// 一个词在 shell 里是不是「写的什么就是什么」的一个词（十二轮扩 C）：引号外不含 * ? [ ] { } ~ < >，整个词不含 $、
// 反引号、反斜杠，引号成对。前缀区按位置认选项与值，词数一变位置就全错——实测 "$@" 展开成零个词、没定义的变量与 {,}
// 整个词消失、归档名后面粘着 <（重定向把下一个词吃掉）或反斜杠（转义空格把两个词并成一个），都会让后面的 --exclude
// 被前一个带参选项吞掉、密钥成了成员；双引号里的 \" 还会让本文件不认反斜杠的切词与 shell 对不上。单引号里的 $ 也不放：
// 这段文本可能是从 sh -c "…" 的双引号里剥出来的，外层 shell 照样展开它，展开结果里带一个引号就能把词拆开。
function inertWord(raw) {
  let q = null;
  for (const ch of raw) {
    if (ch === '$' || ch === '`' || ch === '\\') return false;
    if (q) { if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; continue; }
    if ('*?[]{}~<>'.includes(ch)) return false;
  }
  return q === null;
}

// JS 的 \s 比 shell 的空白多（\r \v \f、不间断空格、全角空格……）：shell 里这些是词的一部分，splitTokens 却在那里切开，
// 能凭空切出一个 --exclude。段里有这类字符就不进前缀区。
const EXOTIC_SPACE = /[^\S \t\n]/;

// rsync / tar 段的待判 token 列表：只摘掉前缀区里朴素的排除值（--exclude 后面那个词，或整个 --exclude=值）。前缀区从
// 动词之后开始，token 属于下面四种就继续，否则到此为止、从它起全部照判：无参布尔旗标；自带值的 --name=value；带参
// 白名单里的选项连同它后面那个词；--exclude 连同它后面那个词。旗标一律按原样比对，带引号、带转义的认不出，回全判。
function archiveTokensToCheck(seg, tokens, vi, verb) {
  if (EXOTIC_SPACE.test(seg) || !tokens.slice(0, vi).every(inertWord)) return tokens;
  const opt = ARCHIVE_OPTIONS[verb];
  const skip = new Set();
  let i = vi + 1;
  // 旧式簇里出现别的带参字母或两个 f 就不认：cfg / cfV 两个带参字母各吞一个词，实测真把后面的密钥归档进去。
  if (verb === 'tar' && i < tokens.length && /^[A-Za-z]+$/.test(tokens[i])) {
    if (TAR_KEY_NOARG.test(tokens[i])) i += 1;
    else if (TAR_KEY_FILE.test(tokens[i]) && i + 1 < tokens.length && inertWord(tokens[i + 1])) i += 2;
    else return tokens;
  }
  while (i < tokens.length && inertWord(tokens[i])) {
    const raw = tokens[i];
    if (raw === '--exclude' || opt.argLong.has(raw) || opt.argShort.test(raw)) {
      if (i + 1 >= tokens.length || !inertWord(tokens[i + 1])) break;
      if (raw === '--exclude') skip.add(i + 1);
      i += 2;
    } else if (raw.startsWith('--exclude=')) {
      skip.add(i);
      i += 1;
    } else if (/^--[A-Za-z0-9][A-Za-z0-9-]*=/.test(raw) || opt.noArgLong.has(raw) || opt.noArgShort.test(raw)) {
      i += 1;
    } else {
      break;
    }
  }
  return skip.size === 0 ? tokens : tokens.filter((_, idx) => !skip.has(idx));
}

// tar 读文件清单的 -T 与读排除文件的 -X 可以把文件名粘在选项后面写（-T清单、-czT清单、-X排除文件，十二轮扩 C）：整个
// token 不是密钥路径，粘着的那一截才是，单拿出来判，命中返回那一截。只加拦：tar 作为一个词出现在这一段里（带路径的、
// 前面隔着 command / xargs 的都算）之后的 token 才看，T / X 前面许任意字母数字——哪些字母无参各家 tar 不一样（-s 在
// GNU tar 里无参、在 bsdtar 里带参），取宽只会多判。只管这两个字母，别的命令的粘连选项值不碰。超过 glob 模式长度上限的
// 一截不逐条判、直接算命中：没有哪个清单文件名要写这么长，整段判密钥路径在长串上又是平方的。
const TAR_GLUED_LIST = /^-[A-Za-z0-9]*?[TX]/;
function tarGluedFileHit(tokens, vi) {
  let seen = false;
  for (let i = vi; i < tokens.length; i += 1) {
    const bare = shellWordText(tokens[i]);
    if (!seen) { seen = bare.replace(/^.*\//, '') === 'tar'; continue; }
    const m = TAR_GLUED_LIST.exec(bare);
    if (m === null || m[0].length === bare.length) continue;
    const rest = bare.slice(m[0].length);
    if (rest.length > GLOB_PATTERN_MAX || SECRET_PATH.test(rest) || globHits(rest) || colonSuffixHits(rest)) return rest;
  }
  return null;
}

// wrapper 剥壳：迭代剥 sudo/nohup/nice/timeout/env 前缀（上限 5 层）。sh -c 引号壳单独处理，
// 见下面的 SHELL_C_PREFIX（H4）。
const PREFIX_WRAPPERS = [
  /^\s+/,
  /^sudo\s+/,
  /^nohup\s+/,
  /^nice(\s+-n\s*[0-9]+)?\s+/,
  /^timeout(\s+--?[A-Za-z-]+(\s+\S+)?)*\s+[0-9]+[smhd]?\s+/,
  /^env(\s+[A-Za-z_][A-Za-z0-9_]*=\S*)*\s+/,
];

// sh -c 引号壳的开头（H4）：捕获用的是哪种引号（第 2 组），好在剥完壳之后只去掉同一种收尾引号。
const SHELL_C_PREFIX = /^(ba|z|da)?sh\s+-l?c\s+(["'])/;

function stripWrappers(cmd) {
  let c = cmd;
  let prev = null;
  for (let i = 0; i < 5 && c !== prev; i += 1) {
    prev = c;
    for (const re of PREFIX_WRAPPERS) c = c.replace(re, '');
    // sh -c 引号壳：原实现把「剥收尾引号」放进上面那张表、每轮无条件跑一次，跟这一轮到底有没有
    // 剥掉开头的 `sh -c "` 完全脱钩——`node app.js --config "x '.env'"` 这种参数里本来就带一对
    // 收尾引号的普通命令，收尾会被裸剥掉，剥完内层引号残缺不闭合，嵌套引号配对判据（tokenHits
    // 的 scanNested 分支）找不到收尾引号而失手（H4，SE-81）。契约：收尾引号只在同一轮刚剥掉了
    // 开头 `sh -c "`（或 `'`）时才剥，且只剥与开头同一种引号字符的那一个；没剥开头就不动收尾。
    const m = SHELL_C_PREFIX.exec(c);
    if (m) {
      const q = m[2];
      c = c.slice(m[0].length);
      if (c.endsWith(q)) c = c.slice(0, -1);
    }
  }
  return c;
}

// 按 shell 分隔符（; & | 换行 反引号 $( ) ）切成简单命令。全程带引号状态：引号里的分隔符不算
// 分隔符，`echo "cat .env"` 切不出第二条命令，照契约该放行。
function splitSimple(cmd) {
  const out = [];
  let cur = '';
  let q = null;
  for (let i = 0; i < cmd.length; i += 1) {
    const ch = cmd[i];
    if (q) {
      cur += ch;
      if (ch === q) q = null;
    } else if (ch === '"' || ch === "'") {
      q = ch;
      cur += ch;
    } else if (ch === '$' && cmd[i + 1] === '(') {
      out.push(cur); cur = ''; i += 1;
    } else if (/[;&|\n`()]/.test(ch)) {
      out.push(cur); cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

// 按引号切词。引号原样留在 token 里：嵌套那一层后面还要看（解释器 -c 一族的密钥藏在里层引号）。
function splitTokens(s) {
  const out = [];
  let cur = '';
  let q = null;
  for (const ch of s) {
    if (q) {
      cur += ch;
      if (ch === q) q = null;
    } else if (ch === '"' || ch === "'") {
      q = ch;
      cur += ch;
    } else if (/\s/.test(ch)) {
      if (cur) out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur) out.push(cur);
  return out;
}

// glob 模式长度上限：超过这个长度不进 glob 分支，按字面判据处理——候选名清单里最长的都只有
// 16 字符，没有任何一条真实密钥路径需要写这么长的模式，超长多半是病态/恶意输入，直接跳过更安全。
const GLOB_PATTERN_MAX = 512;

/**
 * 解析 `[` 之后的一个字符类：start 指向 `[` 之后的第一个字符。
 * 支持 `!`/`^` 取反、单字符项与 `a-z` 范围项。解析不出合法字符类（未闭合、或范围倒序如
 * `z-a`）一律返回 null，交给调用方把 `[` 当字面字符处理——绝不构造正则、绝不抛异常。
 * @returns {{matcher: (ch: string) => boolean, next: number} | null}
 */
function parseCharClass(pattern, start) {
  let i = start;
  let negate = false;
  if (pattern[i] === '!' || pattern[i] === '^') { negate = true; i += 1; }
  const items = [];
  while (i < pattern.length && pattern[i] !== ']') {
    const ch = pattern[i];
    if (pattern[i + 1] === '-' && i + 2 < pattern.length && pattern[i + 2] !== ']') {
      const from = ch;
      const to = pattern[i + 2];
      if (from.charCodeAt(0) > to.charCodeAt(0)) return null; // 倒序范围，[ 当字面字符
      items.push({ from, to });
      i += 3;
    } else {
      items.push({ from: ch, to: ch });
      i += 1;
    }
  }
  if (i >= pattern.length) return null; // 未闭合
  const matcher = (c) => {
    const hit = items.some((it) => c >= it.from && c <= it.to);
    return negate ? !hit : hit;
  };
  return { matcher, next: i + 1 };
}

// 模式串切成 token 序列：字面字符 lit / 单字符通配 any（?）/ 任意片段 star（*）/ 字符类 class（[...]）。
// 字符类解析失败时把 [ 降级成 lit，紧跟其后的字符从下一轮重新切——不消耗、不报错、不猜。
function tokenizeGlob(pattern) {
  const tokens = [];
  let i = 0;
  while (i < pattern.length) {
    const ch = pattern[i];
    if (ch === '*') { tokens.push({ t: 'star' }); i += 1; }
    else if (ch === '?') { tokens.push({ t: 'any' }); i += 1; }
    else if (ch === '[') {
      const cls = parseCharClass(pattern, i + 1);
      if (cls) { tokens.push({ t: 'class', matcher: cls.matcher }); i = cls.next; }
      else { tokens.push({ t: 'lit', ch: '[' }); i += 1; }
    } else { tokens.push({ t: 'lit', ch }); i += 1; }
  }
  return tokens;
}

function tokenMatchesChar(tok, ch) {
  if (tok.t === 'lit') return tok.ch === ch;
  if (tok.t === 'any') return true;
  if (tok.t === 'class') return tok.matcher(ch);
  return false; // star 不在这里判，由 globMatch 单独处理
}

/**
 * 线性时间通配匹配：经典双指针算法（wildcard-matching 题解同款）—— `*` 只记录一个回溯点
 * （starTi/starSi），不枚举展开成多条正则分支，复杂度有界为 O(模式 token 数 × 候选名长度)，
 * 候选名最长 16 字符，无论模式多长都不会出现正则那种指数级回溯。
 */
function globMatch(tokens, text) {
  let ti = 0;
  let si = 0;
  let starTi = -1;
  let starSi = -1;
  const n = tokens.length;
  const m = text.length;
  while (si < m) {
    if (ti < n && tokens[ti].t === 'star') {
      starTi = ti; starSi = si; ti += 1;
    } else if (ti < n && tokenMatchesChar(tokens[ti], text[si])) {
      ti += 1; si += 1;
    } else if (starTi !== -1) {
      ti = starTi + 1; starSi += 1; si = starSi;
    } else {
      return false;
    }
  }
  while (ti < n && tokens[ti].t === 'star') ti += 1;
  return ti === n;
}

// token 含 glob 元字符时才当模式看，试 TYPICAL_SECRET_NAMES 那份列得完的清单——没有元字符的
// 普通字符串不进这条分支，交给上面的字面判据（SECRET_PATH）去管。两道防线都判不出来就是未命中，
// 从不抛异常：解析不出的字符类降级成字面字符、模式串超长直接跳过、纯通配（没有 lit/class token，
// 只有 star/any）不算命中——它没有指向任何具体密钥名（* 单独一个字符会命中放行表里的 ls/echo
// 这类命令，不该被这道判据拦，见文件头「纯通配」边界说明）。整模式匹配之外再补一道文件名部分
// 匹配：带目录前缀的模式（./config/.en*）整模式对不上任何典型名，字面判据 SECRET_PATH 本就带
// 前缀剥离能力，这里让通配判据补齐同样的口径（SE-26 字面已拦、SE-56b 通配翻面不许漏），否则同
// 一个路径换成 glob 写法就能绕过去。
function globHits(bare) {
  if (!/[*?[]/.test(bare)) return false;
  if (bare.length > GLOB_PATTERN_MAX) return false;
  const tokens = tokenizeGlob(bare);
  if (tokens.some((t) => t.t === 'lit' || t.t === 'class') &&
      TYPICAL_SECRET_NAMES.some((name) => globMatch(tokens, name))) return true;
  const slash = bare.lastIndexOf('/');
  if (slash === -1) return false;
  const filename = bare.slice(slash + 1);
  const fnTokens = tokenizeGlob(filename);
  if (!fnTokens.some((t) => t.t === 'lit' || t.t === 'class')) return false;
  return TYPICAL_SECRET_NAMES.some((name) => globMatch(fnTokens, name.slice(name.lastIndexOf('/') + 1)));
}

// 冒号后缀判据（五轮扩，锁 SE-69）：token 形如 X:Y 时，最后一个冒号之后的部分单独再按密钥路径判
// 一次——git show HEAD:.env、scp host:.env .、docker cp ctr:/app/.env . 这类形态密钥路径不带斜杠
// 前缀、跟在冒号后面，SECRET_PATH 的前缀分组只认斜杠收尾，原样测整个 token 测不出来。排除 URL：
// 冒号后紧跟 // 的是 scheme 分隔符（http://…），不是「冒号后跟文件名」的形态，否则每条 curl 的
// URL 参数都会被误判。
function colonSuffixHits(bare) {
  const idx = bare.lastIndexOf(':');
  if (idx === -1) return false;
  if (bare.slice(idx + 1, idx + 3) === '//') return false;
  const suffix = bare.slice(idx + 1);
  if (!suffix) return false;
  return SECRET_PATH.test(suffix) || globHits(suffix);
}

// 一个参数 token 算不算密钥路径：整体去引号后是（cat ".env"）；key=value 的右值是（dd if=.env）；
// 冒号后缀是（git show HEAD:.env）；或整体/右值含 glob 元字符、展开后落得到典型密钥名上（tac .en*、
// cp id_rsa*）；scanNested 为真时再多判一层——token 里嵌着一层引号、被引的子串整个是密钥路径
// （python3 -c "print(open('.env').read())"），只对解释器/求值类动词打开这层（TODO #78：其余
// 动词的嵌套引号只是自然语言，不该被当代码字面量扫）。重定向符号不属于路径，先剥掉——
// `node app.js < .env` 里那个路径同样算参数；带文件描述符号的 `0<.env` 同理（SE-123）。
// 去一层反斜杠转义再去引号（十一轮扩 P2）：shell 里 `\.env`、`.\env` 就是 .env，正则按字面认不出；单引号内
// 的反斜杠是字面，不去。
function shellWordText(t) {
  let out = '';
  let q = null;
  for (let i = 0; i < t.length; i += 1) {
    const ch = t[i];
    if (q === "'") { if (ch === "'") q = null; else out += ch; continue; }
    if (ch === '\\' && i + 1 < t.length) { out += t[i + 1]; i += 1; continue; }
    if (ch === '"') { q = q === '"' ? null : '"'; continue; }
    if (ch === "'" && !q) { q = "'"; continue; }
    out += ch;
  }
  return out;
}

// 代码字符串里的纯正则段（十二轮扩 B）：最后一个斜杠之后整段是「否定字符类 + 量词」、类里有一个转义字母（[^\s]*、
// [^\w]+ 这类）。是则返回把这一段换成 * 之后的模式，不是返回 null。正则写法没有指向任何具体密钥名，与纯通配同一个
// 边界；只换文件名段，目录前缀原样留着参与 glob 判据（'.aws/[^\s]*' 换完是 '.aws/*'，照旧命中）。
const PURE_REGEX_SEGMENT = /^\[\^[^\]]*\\[sSdDwWnrtbBpP][^\]]*\][*+?]*$/;
function regexSegmentAsWildcard(s) {
  const slash = s.lastIndexOf('/');
  return PURE_REGEX_SEGMENT.test(s.slice(slash + 1)) ? `${s.slice(0, slash + 1)}*` : null;
}

// 一段代码字符串（解释器 -c / -e 参数里的内嵌引号串）算不算密钥路径：字面判据照判，glob 判据先过纯正则段那一步。
function codeStringHits(s) {
  if (SECRET_PATH.test(s)) return true;
  const wild = regexSegmentAsWildcard(s);
  return globHits(wild === null ? s : wild);
}

// 命中时返回判中的那一截（整 token 去引号后的文本；内嵌引号串命中时是那个串），没命中返回 null——拦停诊断要用它
// （十二轮扩 D）。codeCtx 为真表示这个 token 本身就写在代码字符串里，整 token 的 glob 判据同样先认纯正则段（按代码里
// 写的原样认，只去最外层引号、不去反斜杠）；原始 shell 参数一律 codeCtx 为假，一步不让。
function tokenHits(raw, scanNested, codeCtx = false) {
  const t = raw.replace(/^[0-9]*<{1,3}/, '');
  const bare = shellWordText(t);
  const quoted = t.length >= 2 && (t[0] === '"' || t[0] === "'") && t[t.length - 1] === t[0];
  const wild = codeCtx ? regexSegmentAsWildcard(quoted ? t.slice(1, -1) : t) : null;
  if (SECRET_PATH.test(bare) || globHits(wild === null ? bare : shellWordText(wild)) || colonSuffixHits(bare)) return bare;
  const eq = bare.indexOf('=');
  if (eq > 0) {
    const val = bare.slice(eq + 1);
    if (SECRET_PATH.test(val) || globHits(val)) return bare;
  }
  if (!scanNested) return null;
  const inner = quoted ? t.slice(1, -1) : t;
  for (const m of inner.matchAll(/'([^']*)'|"([^"]*)"/g)) {
    const s = m[1] === undefined ? m[2] : m[1];
    if (codeStringHits(s)) return s;
  }
  return null;
}

// 动词是否属于「解释器/求值类」，决定要不要打开嵌套引号扫描（TODO #78）：INTERPRETER_VERBS 里的
// 动词直接算；sh/bash/zsh/dash/ksh 只有 -c 紧跟在动词之后（求值形态）才算（M1）——不是整条命令
// 任意位置出现 -c 就算，否则 `bash deploy.sh -c "…"` 里 deploy.sh 自己的位置参数 -c 会被误认成
// bash 自己的求值 flag，判据复用 shellCPayloadIndex（H6 与 M1 共用同一套「-c 是否紧跟动词」逻辑，
// 不再各写一份）。这条只是 wrapper 剥壳没能拆开、也没撞上 H6 载体重扫路径时的兜底（正常情况下
// stripWrappers 早就把简单的 -c 壳拆掉了，走不到这里；夹了别的选项的 -c 壳由 isCommandCarrier
// 接住，两条路径都判「未命中」时才轮到这里返回 false）。
function isNestedQuoteVerb(verb, tokens, vi) {
  if (INTERPRETER_VERBS.has(verb)) return true;
  return shellCPayloadIndex(verb, tokens, vi) !== -1;
}

// 取 git 动词之后第一个非选项 token 的位置（TODO #79，H1 扩为返回位置而非值，好接着往后找
// 内容型选项）——选项（以 - 开头，如 --porcelain）跳过，第一个不以 - 开头的 token 位置就是
// 子命令本身；找不到返回 -1。
function gitSubcommandIndex(tokens, vi) {
  for (let i = vi + 1; i < tokens.length; i += 1) {
    const bare = tokens[i].replace(/["']/g, '');
    if (!bare.startsWith('-')) return i;
  }
  return -1;
}

// 动词是否整条放行：METADATA_VERBS 原样查表；git 额外查「动词+子命令」二级放行表（TODO #79），
// 只放行只读元数据的那几个子命令，diff/add/show/grep 等其余子命令仍要往下走普通 token 判据；
// log 再多一层条件（H1）——带上内容型选项（-p 等）就不再算只读，退回普通 token 判据。
function isAllowedVerb(verb, tokens, vi) {
  if (METADATA_VERBS.has(verb)) return true;
  if (verb === 'git') {
    const subIdx = gitSubcommandIndex(tokens, vi);
    if (subIdx === -1) return false;
    const sub = tokens[subIdx].replace(/["']/g, '');
    if (!GIT_METADATA_SUBCOMMANDS.has(sub)) return false;
    if (sub === 'log' && gitLogHasContentFlag(tokens, subIdx)) return false;
    return true;
  }
  return false;
}

// grep 一族：把「第一个非选项参数是匹配模式」这条从待判 token 列表里摘掉（TODO #79）。
// -e PAT / --regexp=PAT 显式给了模式，值本身不判、也不再把后面的第一个位置参数当模式跳过；
// -f FILE / --file=FILE 的 FILE 是要读的文件——见到 -f/--file 就把 patternHandled 置真，防止
// 紧跟其后的 FILE 被当成「待跳过的模式」而漏判，FILE 本身仍走正常 token 判据（--file=FILE 形态
// 靠 tokenHits 里的 key=value 右值判据接住，不需要在这里特殊处理）。
function grepTokensToCheck(tokens, vi) {
  const toCheck = [];
  let patternHandled = false;
  let optionsEnded = false;
  let i = vi + 1;
  while (i < tokens.length) {
    const raw = tokens[i];
    const bare = raw.replace(/["']/g, '');
    // grep 认 --（选项终止符，H3）：其后第一个 token 才是模式（若此前没有
    // 已经由 -e/--regexp 显式给出模式），其余全按文件参数走路径判——原实现没认这个符号，
    // `--` 自己先被 startsWith('-') 当成选项塞进待判列表，真正吃掉「首个非选项参数」名额的
    // 变成 `--` 之后的第一个真参数，等于把要判的文件参数错当模式放过（SE-79）。-- 之后不再
    // 识别 -e/-f 这类选项（grep 语义上它们此时也已经是位置参数，不是选项）。
    if (!optionsEnded && bare === '--') {
      optionsEnded = true;
      i += 1;
      if (!patternHandled && i < tokens.length) {
        patternHandled = true; // -- 之后第一个 token 是模式，跳过不判
        i += 1;
      }
      continue;
    }
    if (!optionsEnded && (bare === '-e' || bare === '--regexp')) {
      patternHandled = true;
      i += 2; // 跳过 flag 本身与它的模式值
      continue;
    }
    if (!optionsEnded && /^--regexp=/.test(bare)) {
      patternHandled = true;
      i += 1; // 模式内联在这个 token 里，整个跳过
      continue;
    }
    if (!optionsEnded && (bare === '-f' || bare === '--file')) {
      patternHandled = true; // 防止紧跟的 FILE 被当成待跳过的模式
      toCheck.push(raw);
      i += 1;
      continue;
    }
    if (!optionsEnded && bare.startsWith('-')) {
      toCheck.push(raw);
      i += 1;
      continue;
    }
    if (!patternHandled) {
      patternHandled = true; // 第一个非选项位置参数就是模式，跳过不判
      i += 1;
      continue;
    }
    toCheck.push(raw);
    i += 1;
  }
  return toCheck;
}

// 一条简单命令：动词 = 跳过前导 VAR=val 赋值后的第一个词（带路径的取文件名）。动词在放行表里
// 整条放过（含 git 的二级子命令表，TODO #79），否则按 token 判据逐个判——赋值本身也算参数，
// `X=.env tac y` 不该从赋值那一侧漏出去；动词位自己也要判：命令替换切段后密钥路径会独占一段、
// 自己坐到动词位上（$(which tac) .env 切完是 ".env" 单独一段，这段里唯一的 token 就在 vi 位），
// 不判 vi 就是白留了这个绕过口子。grep 一族额外把模式参数从待判列表里摘掉（TODO #79），赋值与
// 动词位仍照判不受影响；scanNested 只对解释器/求值类动词打开（TODO #78）。命中时返回 { verb, word, token }——这一段的
// 命令词、它没去路径的原词与判中的那个 token，给拦停诊断用（十二轮扩 D），没命中返回 null；codeCtx 原样传给 tokenHits，
// 只有这一段文本本身来自代码字符串时为真。
function checkSimple(seg, codeCtx = false) {
  const tokens = splitTokens(seg);
  let vi = 0;
  while (vi < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[vi])) vi += 1;
  if (vi >= tokens.length) return null;
  const word = tokens[vi].replace(/["']/g, '');
  const verb = word.replace(/^.*\//, '');
  // 十轮扩 B2：source / . / hash -p 坐在真正的命令词位上，就能把别处的函数带进来或改写命令表，之后的
  // cp / mv 都不再可信。按段判（不按整条正则扫），单引号字面里的 source 只是参数，碰不到这里（SE-160）；
  // 段按书写顺序判，这一段之前的 cp 照旧，之后的回全判——跟 shell 实际执行顺序一致。
  if (verb === 'source' || verb === '.' || (verb === 'hash' && tokens.slice(vi + 1).some((t) => /^-[A-Za-z]*p/.test(t)))) {
    markImpersonation();
  }
  // 十一轮扩 M1：builtin / command 前缀只是绕开函数查找，source / . 照样把外部脚本带进当前 shell；trap 的
  // DEBUG / EXIT / ERR / RETURN 动作会在之后每条命令前后执行，动作里的 source / . 同理。
  if (verb === 'builtin' || verb === 'command') {
    const next = tokens.slice(vi + 1).find((t) => !t.startsWith('-'));
    if (next !== undefined && /^(source|\.)$/.test(next.replace(/["']/g, ''))) markImpersonation();
  }
  if (verb === 'trap' && tokens.slice(vi + 1).some((t) => /^(DEBUG|EXIT|ERR|RETURN)$/.test(t.replace(/["']/g, '')))) {
    const action = tokens.slice(vi + 1).find((t) => !t.startsWith('-'));
    if (action !== undefined && /(^|[\s;&|(])(source|\.)\s/.test(action.replace(/^["']|["']$/g, ''))) markImpersonation();
  }
  if (isAllowedVerb(verb, tokens, vi)) return null;
  const scanNested = isNestedQuoteVerb(verb, tokens, vi);
  let checkTokens = tokens;
  if (GREP_VERBS.has(verb)) {
    checkTokens = tokens.slice(0, vi + 1).concat(grepTokensToCheck(tokens, vi));
  } else if (COPY_MOVE_VERBS.has(verb) && tokens[vi].replace(/["']/g, '') === verb && !cmdImpersonatesCopyMove) {
    // 八轮扩：白名单形状才跳过目标位，来源位、赋值、动词位照判（cp .env /tmp/x 仍拦）。
    // 九轮扩 #118：动词 token 必须恰为裸 cp / mv（/tmp/evil/cp、./cp 不算），整条命令也不许有冒名
    // 定义或改解析的赋值（cmdImpersonatesCopyMove），否则不进白名单、全判。
    const ti = copyMoveSampleTargetIndex(seg, tokens, vi);
    if (ti !== -1) checkTokens = tokens.filter((_, i) => i !== ti);
  } else if (ARCHIVE_VERBS.has(verb) && tokens[vi].replace(/["']/g, '') === verb && !cmdImpersonatesArchive) {
    // 十二轮扩 C：前缀区里朴素的排除值不判，其余 token、赋值、动词位照判（tar -czf o.tgz --exclude '.*' .env 仍拦）。
    // 动词 token 必须恰为裸 rsync / tar，整条命令不许有冒名迹象（cmdImpersonatesArchive），否则不进前缀区、全判。
    checkTokens = archiveTokensToCheck(seg, tokens, vi, verb);
  }
  for (const t of checkTokens) {
    const hit = tokenHits(t, scanNested, codeCtx);
    if (hit !== null) return { verb, word, token: hit };
  }
  // 十二轮扩 C：tar 的 -T / -X 粘着文件名写时整个 token 认不出，粘着的那一截单拿出来判——加拦，不看冒名与前缀区。
  const glued = tarGluedFileHit(tokens, vi);
  return glued === null ? null : { verb, word, token: glued };
}

// 一个参数 token 是否整体被一对配对引号包住（首尾同一种引号字符，长度至少 2）——H5 判「这个
// token 是不是一条待重扫的内层命令」复用这条，与 tokenHits 里 scanNested 分支判「是否整体加引号」
// 那条同构，抽出来给两处共用。
function isFullyQuoted(t) {
  return t.length >= 2 && (t[0] === '"' || t[0] === "'") && t[t.length - 1] === t[0];
}

// 动词是否属于「命令载体」（H5，H6 补 shell -c）：单级表直接查；su 只有带 -c 才算；shell（sh/bash/
// zsh/dash/ksh）只有 -c 紧跟在动词之后才算（shellCPayloadIndex 判，M1 的 `bash deploy.sh -c "…"`
// 在这一步就返回 -1，不算载体，不会走到下面的递归重扫）；docker/kubectl/podman 要再看紧跟的子
// 命令是不是 exec/run。
function isCommandCarrier(verb, tokens, vi) {
  if (SINGLE_CARRIER_VERBS.has(verb)) return true;
  if (verb === 'su') return tokens.some((t) => t.replace(/["']/g, '') === '-c');
  if (shellCPayloadIndex(verb, tokens, vi) !== -1) return true;
  const subs = TWO_LEVEL_CARRIER_SUBS[verb];
  if (!subs) return false;
  const next = tokens[vi + 1] ? tokens[vi + 1].replace(/["']/g, '') : null;
  return next !== null && subs.has(next);
}

// 命令载体的引号参数当一条完整命令递归判（H5）：动词是 isCommandCarrier 认的那几个时，把它
// 参数里每一个整体加引号的 token 去引号后当新的 cmd 走一遍 scanSegments（含放行表判定），深度
// 沿用同一套上限。`ssh host 'ls -la .env'` 重扫后内层动词 ls 在放行表里，不会被拦；`ssh host
// 'cat .env'` 重扫后内层动词 cat 不在放行表、'.env' 撞上普通 token 判据，照拦。不带引号的形态
// （kubectl exec pod -- cat .env）走的是既有裸 token 判据，不需要这里处理。
function carrierHits(seg, depth) {
  const tokens = splitTokens(seg);
  let vi = 0;
  while (vi < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[vi])) vi += 1;
  if (vi >= tokens.length) return null;
  // 十轮扩 B1：动词位本身是一整段带空白的引号串（整条命令被引号包住），这段文本跟载体的引号参数同形，
  // 一样去引号重扫——不然里面的冒名定义与 cp 只被当成一个不透明 token（SE-154）。
  if (isFullyQuoted(tokens[vi]) && /\s/.test(tokens[vi])) return scanSegments(tokens[vi].slice(1, -1), depth + 1);
  const verb = tokens[vi].replace(/["']/g, '').replace(/^.*\//, '');
  if (!isCommandCarrier(verb, tokens, vi)) return null;
  // 十二轮扩 C：xargs / parallel 的引号参数是模板，运行时把输入填进占位词（-I 指定的词、{}），里面的词数与位置不再是
  // 写出来的样子——实测 xargs -I X sh -c 'tar … --exclude X --exclude 密钥' 喂一行「a -g」就把密钥归档进去。进了这两个
  // 载体，rsync / tar 的前缀区不再认。
  if (verb === 'xargs' || verb === 'parallel') cmdImpersonatesArchive = true;
  for (let i = vi + 1; i < tokens.length; i += 1) {
    const t = tokens[i];
    if (!isFullyQuoted(t)) continue;
    const hit = scanSegments(t.slice(1, -1), depth + 1);
    if (hit) return hit;
  }
  return null;
}

// 管道段是否含密钥路径 token（H2）：不看动词放不放行，只看这一段里有没有任意 token 命中密钥路径
// ——`git ls-files -z .env` 的 git ls-files 本身是放行的，但段里字面出现的 .env 仍要能被后面的
// 管道级规则看到。有则返回判中的那一截，没有返回 null。
function segmentHasSecretToken(seg) {
  const tokens = splitTokens(seg);
  let vi = 0;
  while (vi < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[vi])) vi += 1;
  const verb = vi < tokens.length ? tokens[vi].replace(/["']/g, '').replace(/^.*\//, '') : '';
  const scanNested = vi < tokens.length && isNestedQuoteVerb(verb, tokens, vi);
  for (const t of tokens) {
    const hit = tokenHits(t, scanNested);
    if (hit !== null) return hit;
  }
  return null;
}

// 后面这一段是否把前面的密钥路径转发给了读内容的命令（H2）：动词是 xargs/parallel，且它转发的
// 内嵌命令词（跳过选项）里有一个不在放行表里——`xargs -0 cat` 的 cat、`xargs head` 的 head。
// 纯读 stdin、段内没有别的命令词的（`wc -l` 只有 -l 这个选项）不算，不是见 xargs 就拦，是拦
// 「转发的内嵌命令不在放行表」。触发时返回这一段没去路径的命令词（拦停诊断按原词判动词格），不触发返回 null。
function laterSegmentTriggersBlock(seg) {
  const tokens = splitTokens(seg);
  let vi = 0;
  while (vi < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[vi])) vi += 1;
  if (vi >= tokens.length) return null;
  const word = tokens[vi].replace(/["']/g, '');
  const verb = word.replace(/^.*\//, '');
  if (verb !== 'xargs' && verb !== 'parallel') return null;
  for (let i = vi + 1; i < tokens.length; i += 1) {
    const bare = tokens[i].replace(/["']/g, '');
    if (bare.startsWith('-')) continue;
    if (!isAllowedVerb(bare, tokens, i)) return word;
  }
  return null;
}

// 按管道分链（H2）：`|`（非 `||`）连出的段算一条链，其余分隔符（; && || & 换行 反引号 $( )）都
// 断链——H2 的「前后」判断只对 | 切出的段生效，`;` / `&&` 不算管道。与 splitSimple 同款的带引号
// 状态扫描，逻辑不合并是因为 splitSimple 不保留「这段是被 | 还是被别的分隔符切出来的」这个信息，
// 而这里恰恰需要它。
function splitChains(cmd) {
  const chains = [];
  let chain = [];
  let cur = '';
  let q = null;
  const endSeg = () => { chain.push(cur); cur = ''; };
  const endChain = () => { endSeg(); chains.push(chain); chain = []; };
  for (let i = 0; i < cmd.length; i += 1) {
    const ch = cmd[i];
    if (q) {
      cur += ch;
      if (ch === q) q = null;
      continue;
    }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '$' && cmd[i + 1] === '(') { endChain(); i += 1; continue; }
    if (ch === '|' && cmd[i + 1] === '|') { endChain(); i += 1; continue; }
    if (ch === '&' && cmd[i + 1] === '&') { endChain(); i += 1; continue; }
    if (ch === '|') { endSeg(); continue; }
    if (/[;&\n`()]/.test(ch)) { endChain(); continue; }
    cur += ch;
  }
  endChain();
  return chains
    .map((segs) => segs.map((s) => s.trim()).filter(Boolean))
    .filter((segs) => segs.length > 0);
}

// 管道洗白检测（H2）：一条链里，前面某段出现过密钥路径 token 之后，后面任一段触发
// laterSegmentTriggersBlock 就整条拦；单段（没有管道）的链直接跳过。每段先剥一次壳
// （sudo xxx | yyy 这类），与 scanSegments 对单段的处理口径一致。命中时带回转发那一段的动词（xargs / parallel）、它没去
// 路径的原词（laterSegmentTriggersBlock 触发时返回的就是它）与前面那段判中的 token。
function pipelineForwardHits(cmd) {
  for (const chain of splitChains(cmd)) {
    if (chain.length < 2) continue;
    const segs = chain.map((seg) => stripWrappers(seg));
    for (let i = 0; i < segs.length - 1; i += 1) {
      const token = segmentHasSecretToken(segs[i]);
      if (token === null) continue;
      for (let j = i + 1; j < segs.length; j += 1) {
        const word = laterSegmentTriggersBlock(segs[j]);
        if (word !== null) return { verb: word.replace(/^.*\//, ''), word, token };
      }
    }
  }
  return null;
}

// 从 start（指向 `$(` 的 `(` 之后，或开头反引号之后）找替换的结尾，返回结尾字符下标，找不到返回 -1。
// $( 按括号深度配对、跳过内部引号；反引号找下一个未转义的反引号。
function substitutionEnd(cmd, start, backtick) {
  if (backtick) {
    for (let i = start; i < cmd.length; i += 1) {
      if (cmd[i] === '\\') { i += 1; continue; }
      if (cmd[i] === '`') return i;
    }
    return -1;
  }
  let depth = 1;
  let q = null;
  for (let i = start; i < cmd.length; i += 1) {
    const ch = cmd[i];
    if (q === "'") { if (ch === "'") q = null; continue; }
    // 十轮扩 A1：单引号外反斜杠转义下一个字符——`\)` 不收口、`\"` 不切换引号态、`\\` 吞掉下一个
    if (ch === '\\') { i += 1; continue; }
    if (q) { if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") q = ch;
    else if (ch === '(') depth += 1;
    else if (ch === ')') { depth -= 1; if (depth === 0) return i; }
  }
  return -1;
}

// 命令替换作参数（九轮扩 #117）：逐字符走一遍，单引号内不展开、双引号内与裸露处的 $( / 反引号都算
// 替换。每遇到一个替换：① 替换文本当一条命令递归重扫（引号里的替换 splitSimple 切不开，不重扫就
// 整个当字面量漏过）；② 往回取到本段开头（最近一个未加引号的分隔符）的文本当「所在命令的前缀」，
// 前缀里有动词（不只是赋值）且动词不在放行表时，替换文本里任一 token 命中密钥判据就算命中。前缀
// 没有动词说明替换坐在动词位，归 checkSimple 的动词位判据（SE-40）管。替换之后的参数仍属同一段，
// 所以段起点只在真分隔符处重置，跳过替换时不重置。
// 性能契约（reviewer 第三轮 H1）：前缀切词必须增量——每段维护一份已切好的 token 表，每遇到替换只把
// 「上次切到的位置 → 本替换开头」这一小截切词追加进去，替换本身记一个占位 token，不再对越来越长的
// 前缀整段重切（那样耗时随替换个数平方增长，`ls $(x)…×10000` 实测 7.8 秒、超过 hook 的 5 秒
// timeout）。小截里的引号直接去掉再切：引号状态由本函数自己的扫描维护，小截可能从引号中间起头，
// 交给 splitTokens 会把整截误当成一个引号串。
const SUBST_PLACEHOLDER = '$(SUBST)';
function prefixVerbIndex(tokens) {
  let vi = 0;
  for (let guard = 0; guard < 8; guard += 1) {
    while (vi < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[vi])) vi += 1;
    const w = tokens[vi];
    // wrapper 前缀与 stripWrappers 同一张表的 token 版：sudo / nohup / env 直接跳，nice -n N、
    // timeout [选项] 时长 连同参数一起跳，sh -c / bash -lc 跳过动词与 -c，判 -c 后面的真动词。
    if (w === 'sudo' || w === 'nohup' || w === 'env') { vi += 1; continue; }
    if (w === 'nice') { vi += tokens[vi + 1] === '-n' ? 3 : 1; continue; }
    if (w === 'timeout') {
      vi += 1;
      while (vi < tokens.length && tokens[vi].startsWith('-')) vi += 1;
      vi += 1;
      continue;
    }
    if (w !== undefined && /^(ba|z|da)?sh$/.test(w) && /^-l?c$/.test(tokens[vi + 1] || '')) { vi += 2; continue; }
    break;
  }
  return vi;
}
function substitutionArgHits(cmd, depth) {
  let tokens = [];
  let scanned = 0;
  let q = null;
  for (let i = 0; i < cmd.length; i += 1) {
    const ch = cmd[i];
    if (q === "'") { if (ch === "'") q = null; continue; }
    const isDollar = ch === '$' && cmd[i + 1] === '(';
    if (ch === '\\') { i += 1; continue; }
    if (isDollar || ch === '`') {
      const innerStart = i + (isDollar ? 2 : 1);
      const found = substitutionEnd(cmd, innerStart, !isDollar);
      // 十轮扩 A1：替换没闭合不再整函数退出，剩余文本整个当替换体照扫，另按去掉引号的形态再扫一遍
      // （没闭合时引号配对已经不可信，宁多判不少判）；扫完即到命令末尾。
      const end = found === -1 ? cmd.length : found;
      let inner = cmd.slice(innerStart, end);
      // 十轮扩 A2：反引号体里 \` \\ \$ 是下一层的转义，去一层再递归，嵌套的 \`…\` 才成为内层替换
      if (!isDollar) inner = inner.replace(/\\([`\\$])/g, '$1');
      if (depth < 3) {
        const deep = scanSegments(inner, depth + 1) || (found === -1 ? scanSegments(inner.replace(/["']/g, ''), depth + 1) : null);
        if (deep) return deep;
      }
      for (const t of splitTokens(cmd.slice(scanned, i).replace(/["']/g, ''))) {
        if (t.replace(/@/g, '') !== '') tokens.push(t);
      }
      const vi = prefixVerbIndex(tokens);
      if (vi < tokens.length) {
        const verb = tokens[vi].replace(/^.*\//, '');
        // 判替换文本里的 token 前去掉一层反斜杠：`echo \".env\"` 的输出就是带引号的 .env（SE-149）
        if (!isAllowedVerb(verb, tokens, vi)) {
          for (const t of splitTokens(inner.replace(/\\(.)/g, '$1'))) {
            const hit = tokenHits(t, false);
            if (hit !== null) return { verb, word: tokens[vi], token: hit };
          }
        }
      }
      tokens.push(SUBST_PLACEHOLDER);
      i = end;
      scanned = end + 1;
      continue;
    }
    if (q === '"') { if (ch === '"') q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; continue; }
    if (/[;&|\n()]/.test(ch)) { tokens = []; scanned = i + 1; }
  }
  return null;
}

// 切分与剥壳互为下一轮的输入：`bash -c "tac .env; cat x"` 剥完壳里面还是一串带分隔符的命令，
// 剥出新形态就重切一遍（上限 3 层，免得畸形输入把递归拖垮）。管道洗白检测（H2）与命令载体重扫
// （H5）都挂在这层：前者对整条 cmd 判一次（含递归下沉后的子命令，嵌在载体引号里的管道也照得到），
// 后者对每个已经落到「没有壳可剥」的简单命令段再判一次。
// 命中时返回 { verb, word, token }——实际命中那一段的动词、它没去路径的原词与判中的 token（取不到原词的路径不带 word，
// 动词格写 unknown）；整命令级规则在下层命中时返回 { ruleReason }，带回
// 的是规则自己的理由。没命中返回 null。codeCtx：这段文本本身来自代码字符串时为真，只管到本层切出来的简单命令——剥掉
// 壳、进了载体或命令替换，里面就是原始 shell 参数，一律为假。
function scanSegments(cmd, depth, codeCtx = false) {
  const chained = pipelineForwardHits(cmd) || substitutionArgHits(cmd, depth);
  if (chained) return chained;
  for (const seg of splitSimple(cmd)) {
    const bare = stripWrappers(seg);
    if (bare !== seg && depth < 3) {
      const inner = scanSegments(bare, depth + 1);
      if (inner) return inner;
      continue;
    }
    const hit = checkSimple(bare, codeCtx && bare === seg) || (depth < 3 ? carrierHits(bare, depth) : null);
    if (hit) return hit;
  }
  return null;
}

// heredoc 整理（十二轮扩 A-1）：进切词之前把 heredoc 正文从外层流里拿出来。返回 { shell, docs, loose }——shell 是外层流（头行
// 去掉操作符与定界符，正文与结束符行不在里面，注释里的引号字符拿掉），docs 按出现顺序一项一个 heredoc：{ verb, quoted,
// body }，verb 非 null 表示头行形状认得出是解释器 heredoc（冒名迹象要等外层流判完才齐，由调用方再看一眼）；loose 是第一个
// 认不出定界符的 <<（<<1、<<E.F）所在行之后的全部原文，没有就是空串——真 shell 里它照样是 heredoc、正文照样先展开，正文
// 到哪为止这里却说不准，行仍留在外层流里按 shell 判，调用方另把这一截按没加引号的正文扫一遍替换。引号态与下游
// 三个切词器同一种认法（不认反斜杠、不认嵌套），两边看到的是同一条外层流；凡是这种认法可能与真 shell 对不上的写法，
// 一出现就把 taint 置真，之后只提正文、不再认解释器（头部列了实测逼出这条的四种写法）。allowInterpreter 为假时只提正文。
const HEREDOC_OP = /<<(-?)[ \t]*(?:'([A-Za-z_][A-Za-z0-9_-]*)'|"([A-Za-z_][A-Za-z0-9_-]*)"|\\([A-Za-z_][A-Za-z0-9_-]*)|([A-Za-z_][A-Za-z0-9_-]*))(?=$|[ \t;&|<>()])/y;
// 不带引号与嵌套的替换 / 变量引用（$(git rev-parse --show-toplevel)、${ROOT}）：里面没有能让引号态走偏的东西，不算 taint。
const SIMPLE_SUBST = /\$\([A-Za-z0-9_ ./:=@%+,-]*\)/y;
const SIMPLE_PARAM = /\$\{[A-Za-z_][A-Za-z0-9_]*\}/y;
const SHELL_KEYWORDS = new Set([
  'if', 'then', 'elif', 'else', 'fi', 'for', 'while', 'until', 'do', 'done', 'case', 'esac', 'select', 'function', 'coproc', '[[', ']]',
]);
// 制表与换行之外的控制字符、落单的代理字符：这条命令交到 shell 手里时是什么字节说不准（截断、替换），行与结束符对不上。
const CONTROL_CHAR = /[\u0000-\u0008\u000b-\u001f\u007f]/;
const LONE_SURROGATE = /[\uD800-\uDFFF]/u;
function liftHeredocs(cmd, allowInterpreter) {
  if (!cmd.includes('<<') && !cmd.includes('#')) return { shell: cmd, docs: [], loose: '' };
  const lines = cmd.split('\n');
  const out = [];
  const docs = [];
  let q = null;
  let looseFrom = -1;
  let taint = !allowInterpreter || CONTROL_CHAR.test(cmd) || LONE_SURROGATE.test(cmd);
  for (let li = 0; li < lines.length; li += 1) {
    const line = lines[li];
    const pending = [];
    // 行首还在引号里、或行里有 shell 不当空白的空白字符（回车、不间断空格）：这一行的头行形状不可信
    const lineClean = q === null && !EXOTIC_SPACE.test(line);
    let outLine = '';
    let segStart = 0;
    let pipeHasDoc = false;
    let hasHash = false;
    let word = '';
    let plain = true;
    const endWord = () => {
      if (plain && SHELL_KEYWORDS.has(word)) taint = true;
      word = '';
      plain = true;
    };
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (q === "'") { outLine += ch; if (ch === "'") q = null; continue; }
      if (ch === '\\' || ch === '`') taint = true;
      else if (ch === '$' && (line[i + 1] === '(' || line[i + 1] === '{' || line[i + 1] === '[')) {
        const re = line[i + 1] === '(' ? SIMPLE_SUBST : SIMPLE_PARAM;
        re.lastIndex = i;
        const m = re.exec(line);
        if (m) { outLine += m[0]; word += m[0]; i += m[0].length - 1; continue; }
        taint = true;
      }
      if (q === '"') { outLine += ch; if (ch === '"') q = null; continue; }
      if (ch === '"' || ch === "'") {
        if (ch === "'" && line[i - 1] === '$') taint = true; // $'…' 里的 \' 不收口
        q = ch; plain = false; outLine += ch;
        continue;
      }
      if (ch === '#') {
        hasHash = true;
        // 词首的 # 到行尾是注释：里面不认操作符，引号字符拿掉（不改引号态），文本留在流里照常送审
        if (i === 0 || ' \t;&|()<>'.includes(line[i - 1])) { outLine += line.slice(i).replace(/["']/g, ''); break; }
      }
      if (ch === '<' && line[i + 1] === '<') {
        endWord();
        if (line[i + 2] === '<') { // <<< 是 here-string
          if (line[i + 3] === '<') taint = true;
          outLine += '<<<'; i += 2;
          continue;
        }
        HEREDOC_OP.lastIndex = i;
        const m = HEREDOC_OP.exec(line);
        // <<~、<<2、<<P"Y"、<<'E OF'：不认，整段留在外层流；真 shell 里它多半仍是 heredoc，后面的行是谁的正文说不准了
        if (!m) { taint = true; if (looseFrom === -1) looseFrom = li + 1; outLine += '<<'; i += 1; continue; }
        let verb = null;
        // 操作符前面得是空白：3<<'PY' 是接到 3 号描述符上的 heredoc，stdin 另有来源（上游管道喂进来的代码可以把它读出来执行）
        if (!taint && lineClean && !pipeHasDoc && (line[i - 1] === ' ' || line[i - 1] === '\t')) {
          const owner = heredocOwnerVerb(line.slice(segStart, i));
          if (owner !== null && heredocTailOk(line.slice(i + m[0].length))) verb = owner;
        }
        pipeHasDoc = true;
        pending.push({ delim: m[2] ?? m[3] ?? m[4] ?? m[5], quoted: m[5] === undefined, strip: m[1] === '-', verb });
        outLine += ' ';
        i += m[0].length - 1;
        continue;
      }
      if (ch === '(' || ch === ')' || ch === '{' || ch === '}') taint = true;
      if (ch === ';') { endWord(); segStart = i + 1; pipeHasDoc = false; }
      else if (ch === '&') {
        endWord();
        if (line[i + 1] === '&') { outLine += '&&'; i += 1; segStart = i + 1; pipeHasDoc = false; continue; }
        if (line[i + 1] !== '>' && line[i - 1] !== '>') { segStart = i + 1; pipeHasDoc = false; }
      } else if (ch === '|') {
        endWord();
        if (line[i + 1] === '|') { outLine += '||'; i += 1; segStart = i + 1; pipeHasDoc = false; continue; }
        if (line[i + 1] === '&') { outLine += '|&'; i += 1; segStart = i + 1; continue; }
        segStart = i + 1;
      } else if (' \t<>()'.includes(ch)) endWord();
      else word += ch;
      outLine += ch;
    }
    endWord();
    out.push(outLine);
    if (pending.length === 0) continue;
    // 头行整行都得认得出：收尾时引号没闭合、行里有反斜杠（续行）这类，真 shell 的正文不从下一行开始
    if (q !== null) taint = true;
    for (const hd of pending) {
      if (taint || hasHash) hd.verb = null;
      const start = li + 1;
      let end = -1;
      let joined = false;
      for (let k = start; k < lines.length; k += 1) {
        if ((hd.strip ? lines[k].replace(/^\t+/, '') : lines[k]) === hd.delim) { end = k; break; }
        if (!hd.quoted && lines[k].endsWith('\\')) joined = true;
      }
      // 找不到结束符：正文取到末尾；定界符没加引号而正文有行以反斜杠结尾：bash 先拼续行再比结束符，边界说不准
      if (end === -1 || joined) { taint = true; hd.verb = null; }
      const last = end === -1 ? lines.length : end;
      docs.push({ verb: hd.verb, quoted: hd.quoted, body: lines.slice(start, last).join('\n') });
      li = last;
    }
  }
  return { shell: out.join('\n'), docs, loose: looseFrom === -1 ? '' : lines.slice(looseFrom).join('\n') };
}

// 头行上操作符之前那一截（从最近的分隔符起）是不是「解释器 + 无代码旗标 [+ 单独的 - + 脚本参数]」（A-2 第 1、3、4 条）：
// 是则返回解释器名，否则 null。前缀只认不带选项的 sudo / nohup / env、nice [-n N]、timeout 时长，与值是原样一个词的赋值；
// 动词、旗标都按原样比对，带引号的、带路径的认不出。重定向、替换、转义、# 出现在这一截里一律不认。
function heredocOwnerVerb(prefix) {
  if (/[<>`#\\]|\$\(/.test(prefix)) return null;
  const tokens = splitTokens(prefix);
  let vi = 0;
  for (let guard = 0; guard < 8 && vi < tokens.length; guard += 1) {
    const w = tokens[vi];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) {
      if (!inertWord(w)) return null;
      vi += 1;
    } else if (w === 'sudo' || w === 'nohup' || w === 'env') vi += 1;
    else if (w === 'nice') vi += tokens[vi + 1] === '-n' && /^[0-9]+$/.test(tokens[vi + 2] || '') ? 3 : 1;
    else if (w === 'timeout' && /^[0-9]+[smhd]?$/.test(tokens[vi + 1] || '')) vi += 2;
    else break;
  }
  const verb = tokens[vi];
  if (verb === undefined) return null;
  const python = PYTHON_VERB.test(verb);
  if (!python && !HEREDOC_INTERPRETERS.has(verb)) return null;
  const flags = HEREDOC_NOCODE_FLAGS[python ? 'python' : verb];
  for (let i = vi + 1; i < tokens.length; i += 1) {
    if (tokens[i] === '-') return verb; // - 之后是脚本自己的参数，留在头行里照常送审
    if (flags === undefined || !flags.has(tokens[i])) return null;
  }
  return verb;
}

// 头行上操作符之后、到这条管道结束（; && || & 或行尾）那一截是不是白名单形状（A-2 第 5 条）：解释器这一段只许输出重定向
// 到普通文件或描述符；管道（| 与 |&）后面每一段的动词按原样在纯过滤器表里；最后一段不许空着（悬空管道，下游在结束符之后
// 的行）。引号外出现 < 或 $ 不认（输入重定向、第二个 heredoc、展开）；重定向只认 1、2 号描述符（0>&1 会把 stdin 换掉），
// 目标只认朴素的路径，/dev/tcp 这类不算普通文件。
const REDIRECT_TARGET = /^(&[0-9-]|[A-Za-z0-9_./:@%+,=~-]+)$/;
function heredocTailOk(rest) {
  const segs = [];
  let cur = '';
  let q = null;
  for (let i = 0; i < rest.length; i += 1) {
    const ch = rest[i];
    if (q) { cur += ch; if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '<' || ch === '$') return false;
    if (ch === ';') break;
    if (ch === '&') {
      if (rest[i + 1] !== '>' && rest[i - 1] !== '>') break;
    } else if (ch === '|') {
      if (rest[i + 1] === '|') break;
      if (rest[i + 1] === '&') i += 1;
      segs.push(cur); cur = '';
      continue;
    }
    cur += ch;
  }
  if (q !== null) return false;
  segs.push(cur);
  for (let s = 0; s < segs.length; s += 1) {
    const tokens = splitTokens(segs[s]);
    if (s > 0 && (tokens.length === 0 || !HEREDOC_FILTERS.has(tokens[0]))) return false;
    for (let k = s > 0 ? 1 : 0; k < tokens.length; k += 1) {
      const m = /^(?:[12]?>>?|&>>?)(.*)$/.exec(tokens[k]);
      if (!m) {
        if (s === 0) return false;
        continue;
      }
      if (m[1] === '') k += 1;
      const target = m[1] === '' ? tokens[k] : m[1];
      if (target === undefined || !REDIRECT_TARGET.test(target) || /^\/(dev\/(tcp|udp)|proc)\//.test(target)) return false;
    }
  }
  return true;
}

// 定界符没加引号的 heredoc 正文里，$( ) 与反引号由 shell 先展开，正文里的引号挡不住（A-3 第 2 层）：每个替换的文本跑整
// 命令级规则、当一条命令递归判、再逐 token 判——替换的产出会原样落进代码，不管它前面是什么词。
function heredocSubstitutionHits(body) {
  for (let i = 0; i < body.length; i += 1) {
    const isDollar = body[i] === '$' && body[i + 1] === '(';
    if (!isDollar && body[i] !== '`') continue;
    const start = i + (isDollar ? 2 : 1);
    const found = substitutionEnd(body, start, !isDollar);
    const end = found === -1 ? body.length : found;
    let inner = body.slice(start, end);
    if (!isDollar) inner = inner.replace(/\\([`\\$])/g, '$1');
    for (const r of RULES) {
      if (r.re.test(inner)) return { ruleReason: r.reason };
    }
    const deep = scanSegments(inner, 1);
    if (deep) return deep;
    for (const t of splitTokens(inner.replace(/\\(.)/g, '$1').replace(/[()]/g, ' '))) {
      const hit = tokenHits(t, false);
      if (hit !== null) return { token: hit };
    }
    i = end;
  }
  return null;
}

// 代码里的字符串字面量（A-3 第 3 层）：单 / 双引号（到行尾为止，反斜杠续行拼起来）、三引号、反引号模板（可跨行），前面
// 粘着的 r / b / f 前缀与后面粘着的标点不碍事；字面量里再嵌的引号串（f-string 的 {…}、模板的 ${…}）另提一遍。不跳块注释。
// python 的 # 到行尾是注释，注释文本当一段字面量送审。线性一遍、不递归。
function codeLiterals(code, python) {
  const out = [];
  const push = (s) => {
    out.push(s);
    if (!/['"]/.test(s)) return;
    for (const m of s.matchAll(/'([^'\n]*)'|"([^"\n]*)"/g)) out.push(m[1] === undefined ? m[2] : m[1]);
  };
  const n = code.length;
  let i = 0;
  while (i < n) {
    const ch = code[i];
    if (python && ch === '#') {
      let j = code.indexOf('\n', i);
      if (j === -1) j = n;
      push(code.slice(i + 1, j));
      i = j;
      continue;
    }
    if (ch !== "'" && ch !== '"' && ch !== '`') { i += 1; continue; }
    const triple = ch !== '`' && code[i + 1] === ch && code[i + 2] === ch;
    const multiline = triple || ch === '`';
    let j = i + (triple ? 3 : 1);
    let buf = '';
    while (j < n) {
      const c = code[j];
      if (c === '\\' && j + 1 < n) {
        if (code[j + 1] !== '\n') buf += c + code[j + 1];
        j += 2;
        continue;
      }
      if (c === '\n' && !multiline) break;
      if (c === ch && (!triple || (code[j + 1] === ch && code[j + 2] === ch))) break;
      buf += c;
      j += 1;
    }
    push(buf);
    i = j + (triple ? 3 : 1);
  }
  return out;
}

// 一个字面量怎么判：按代码字符串判密钥路径（纯正则段的让步在这里生效），另按去一层反斜杠的形态判字面（JS 里 '.\env'
// 就是那个文件名）；含空白的再跑整命令级规则、当 shell 命令递归判（第一层仍是代码字符串上下文）。超过 glob 模式长度上限的
// 不整段判路径——整段判在一长串 a/a/a/… 上是平方的（实测 300KB 正文 0.7 秒），而密钥名字面有第 4 层线性接着。
const LITERAL_PATH_MAX = GLOB_PATTERN_MAX;
function literalHits(lit) {
  if (lit.length <= LITERAL_PATH_MAX && (codeStringHits(lit) || SECRET_PATH.test(lit.replace(/\\(.)/gs, '$1')))) return { token: lit };
  if (!/\s/.test(lit)) return null;
  for (const r of RULES) {
    if (r.re.test(lit)) return { ruleReason: r.reason };
  }
  return scanSegments(lit, 1, true);
}

// 不靠引号配对的原始字面扫描（A-3 第 4 层）：密钥名字面，前面是边界字符（不是名字字符，也不是 . ) ] } ? ! $ -，所以
// process.env、obj?.env、f().env、{...env} 都不算），后面是空白、引号、收尾的括号或标点（.envoy、.env/bin 不算）。
// 名字段的字符集与前界互不相交，每一串只起一次头，线性。
const RAW_SECRET_LITERAL = new RegExp(
  '(^|[^A-Za-z0-9_.)\\]}?!$-])' +
  '(\\.env(?:\\.[A-Za-z0-9_-]+)?|id_rsa[A-Za-z0-9_.-]*|id_ed25519[A-Za-z0-9_.-]*|[A-Za-z0-9_.-]*\\.(?:pem|ppk)' +
  '|credentials\\.json|\\.aws/credentials|\\.ssh/[A-Za-z0-9_.-]+)' +
  '(?=$|[\\s\'"`)\\]},;<>|&\\\\:#!?*+^%~@=])',
);

// 解释器 heredoc 的正文（A-3）：四层任一层命中即拦，命中的动词记头行的解释器名。python 系之外四层之后正文仍按 shell
// 再判一遍——perl 的 __END__ 之后、node 的正则字面量、qx( ) / %x( )、php 标签外的文本都是不带引号却拿得到的字符串。
function interpreterBodyHits(doc) {
  const { verb, body } = doc;
  const own = (hit) => (hit && !hit.ruleReason ? { verb, word: verb, token: hit.token } : hit);
  for (const r of RULES) {
    if (r.re.test(body)) return { ruleReason: r.reason };
  }
  if (!doc.quoted) {
    const hit = heredocSubstitutionHits(body);
    if (hit) return own(hit);
  }
  const python = PYTHON_VERB.test(verb);
  for (const lit of codeLiterals(body, python)) {
    const hit = literalHits(lit);
    if (hit) return own(hit);
  }
  const raw = RAW_SECRET_LITERAL.exec(body);
  if (raw) return { verb, word: verb, token: raw[2] };
  return python ? null : own(shellStreamHits(body, 1));
}

// 一段 shell 命令流（非解释器 heredoc 的正文）：照现有判据判，与外层流同一个深度起算；里面再套的 heredoc 同样先提出来
// 各判各的（只提正文、不认解释器），层数封顶，超了整段照原样判——里面还有没有没加引号的 heredoc 已经分不出来，带 << 的
// 整段按没加引号的正文再扫一遍替换；认不出定界符的 << 之后那一截（loose）同理。
const HEREDOC_NEST_MAX = 3;
function shellStreamHits(text, level) {
  if (level >= HEREDOC_NEST_MAX) return scanSegments(text, 0) || (text.includes('<<') ? heredocSubstitutionHits(text) : null);
  const { shell, docs, loose } = liftHeredocs(text, false);
  const hit = scanSegments(shell, 0) || (loose ? heredocSubstitutionHits(loose) : null);
  if (hit) return hit;
  for (const doc of docs) {
    const inner = plainHeredocHits(doc, level + 1);
    if (inner) return inner;
  }
  return null;
}

// 非解释器 heredoc 的正文：按 shell 判；定界符没加引号的，正文交给命令之前先被外层 shell 展开一遍，正文里的引号挡不住
// （cat <<EOF 接一行 echo '$(cat 密钥)'，单引号里的替换照样执行）——A-3 第 2 层那一遍不只解释器 heredoc 做。
function plainHeredocHits(doc, level) {
  return shellStreamHits(doc.body, level) || (doc.quoted ? null : heredocSubstitutionHits(doc.body));
}

// 整条命令：先整理出外层流与各个 heredoc，外层流照旧判；外层流判完，source / . 这类按段认的冒名迹象才齐，这时再定每个
// heredoc 算不算解释器的——算的走四层，不算的正文按 shell 判（定界符没加引号的另扫一遍替换）。头行形状认得出、只因冒名
// 迹象不算的，两种判法都做：正文到底被谁读说不准了，哪一种命中都拦。
function commandHits(cmd) {
  const { shell, docs, loose } = liftHeredocs(cmd, true);
  const hit = scanSegments(shell, 0) || (loose ? heredocSubstitutionHits(loose) : null);
  if (hit) return hit;
  for (const doc of docs) {
    let inner = doc.verb === null || cmdImpersonatesInterpreter ? plainHeredocHits(doc, 1) : null;
    if (!inner && doc.verb !== null) inner = interpreterBodyHits(doc);
    if (inner) return inner;
  }
  return null;
}

// 拦停诊断里的触发片段（十二轮扩 D）：只留命中 token 的最后一截，规则与来由见文件头。名字字符是 ASCII 字母、数字与
// _ . -；通配字符 * ? [ ] ! ^ # 与反斜杠只在这一截自己按通配判得中时才算——先连反斜杠一起收，判不中再把反斜杠当分隔符
// 收（C:\目录\*.pem 留 *.pem），还判不中就只按名字字符收；其余字符都是分隔符。留下的一截与接回去的分隔符全是可见的
// ASCII 字符或一个空格，所以片段不带换行、制表符与全角的右括号、逗号——账本一行三列靠制表符分，括注靠全角标点收尾。
// 从末尾往前逐字符扫，不用带 $ 的正则去找最后一截：不锚开头的正则在「一长串名字字符后面跟一个分隔符」的输入上是平方的，
// 而片段可以有几百 KB，本函数在判定之后、落拦停码之前跑，拖过闸的 5 秒超时等于放行。收最后一截最多三遍，每遍线性；带
// 通配字符的那一截要先判得中才留，通配判据自带长度上限。回头再判的只有留下的那一截自己（不含斜杠、空白与引号，
// SECRET_PATH 在它上面是线性的），与它连着前面一段路径的那一小段——这一段往前最多收到通配模式的长度上限为止。
const DIAG_NAME_CHAR = /[A-Za-z0-9_.-]/;
const DIAG_GLOB_CHAR = /[A-Za-z0-9_.\-*?[\]!^#]/;
const DIAG_GLOB_ESC_CHAR = /[A-Za-z0-9_.\-*?[\]!^#\\]/;
const DIAG_PIECE_CHARS = [DIAG_GLOB_ESC_CHAR, DIAG_GLOB_CHAR, DIAG_NAME_CHAR];
const DIAG_WILDCARD = /[*?[\]!^#\\]/;
const DIAG_MAX = 40;

// 最后一截在 s 里的起止下标：先退掉末尾的分隔符，再往前收到头一个分隔符为止。nameChar 是判单个字符的名字字符表。
function diagLastPiece(s, nameChar) {
  let end = s.length;
  while (end > 0 && !nameChar.test(s[end - 1])) end -= 1;
  let start = end;
  while (start > 0 && nameChar.test(s[start - 1])) start -= 1;
  return [start, end];
}

function diagPreview(text) {
  const s = String(text);
  let start = 0;
  let end = 0;
  for (const chars of DIAG_PIECE_CHARS) {
    [start, end] = diagLastPiece(s, chars);
    const piece = s.slice(start, end);
    if (!DIAG_WILDCARD.test(piece) || globHits(piece)) break;
  }
  const tail = s.slice(start, end);
  const hits = (x) => SECRET_PATH.test(x) || globHits(x);
  const own = hits(tail);
  let from = start;
  if (!own) {
    while (from > 0 && end - from < GLOB_PATTERN_MAX && (s[from - 1] === '/' || DIAG_NAME_CHAR.test(s[from - 1]))) from -= 1;
  }
  let out;
  if (!own && !hits(s.slice(from, end))) {
    out = s === '' ? '' : '<redacted>';
  } else if (start === 0 || (own && end === s.length && start > 1 && s[start - 1] === '=' && s.indexOf('=') === start - 1)) {
    out = tail;
  } else {
    const sep = /[!-~]/.test(s[start - 1]) ? s[start - 1] : ' ';
    out = start > 1 ? `<redacted>${sep}${tail}` : `${sep}${tail}`.trimStart();
  }
  return out.length > DIAG_MAX ? `${out.slice(0, DIAG_MAX - 3)}...` : out;
}

// 动词格（十二轮扩 D）：不套「留最后一截」，按没去路径的原词判——原词不以 - 或 + 打头、只含字母、数字与 _ . + - /，
// 去路径后那一截以字母、数字或下划线打头、不超过 32 个字符，才写这一截；命令里有续行（continued）、原词带不回来的，
// 都写 unknown。理由见文件头。
const DIAG_VERB_WORD = /^[A-Za-z0-9_.\/][A-Za-z0-9_.+\/-]*$/;
const DIAG_VERB_PIECE = /^[A-Za-z0-9_][A-Za-z0-9_.+-]{0,31}$/;
function diagVerb(word, continued) {
  if (continued || typeof word !== 'string' || !DIAG_VERB_WORD.test(word)) return 'unknown';
  const piece = word.slice(word.lastIndexOf('/') + 1);
  return DIAG_VERB_PIECE.test(piece) ? piece : 'unknown';
}

/** 命中则返回理由，没命中返回 null。 */
function checkOne(cmd) {
  const c = stripExamples(cmd);
  cmdImpersonatesCopyMove = COPY_MOVE_IMPERSONATION.test(c);
  cmdImpersonatesArchive = ARCHIVE_IMPERSONATION.test(c) || ARCHIVE_OPTION_REWRITE.test(c);
  cmdImpersonatesInterpreter = INTERPRETER_IMPERSONATION.test(c) || PARSE_REWRITE.test(c);
  for (const r of RULES) {
    if (r.re.test(c)) return r.reason;
  }
  const hit = commandHits(c);
  if (!hit) return null;
  if (hit.ruleReason) return hit.ruleReason;
  // 命中到这里已经成立，括注只是旁路：diagPreview 抛了异常不许冒到 runFailOpen 把这次拦停降级成放行，退成固定的一句、
  // 理由照常返回。异常文本不往外带——里面可能带着没脱敏的片段。切段不认续行，命令里任何地方有反斜杠紧跟换行，续行切出来
  // 的段行首是上一条命令的参数，动词格一律 unknown。
  let diag;
  try {
    diag = `（命中动词=${diagVerb(hit.word, /\\\n/.test(cmd))}，触发片段=${diagPreview(hit.token || '') || '<empty>'}）`;
  } catch (_e) {
    diag = '（命中动词=unknown，触发片段=<unavailable>）';
  }
  return `${ARG_REASON}${diag}`;
}

runFailOpen(() => {
  // 十一轮扩 P1：自己读原文再解析——readStdinJson 把「解析失败」和「字面 null」都折成 null，这里要分开。
  // 非空却解析不出（截断 JSON、乱码）多半是事件没读全，命令尾巴可能正是读密钥的那段：拦。
  const raw = readStdinRaw();
  let ev = {};
  if (raw.trim()) {
    try {
      ev = JSON.parse(raw);
    } catch (_e) {
      const why = `stdin 非空但解析不出（${Buffer.byteLength(raw, 'utf8')} 字节，可能是事件没读全），闸不判直接拦`;
      process.exitCode = 2;
      say(`⛔ [secret-exfil-guard] ${why}，已拦截。`);
      gateLog('secret-exfil-guard', why);
      return;
    }
  }
  // 九轮扩 #116：空输入 / 字面 null / 连 tool_input 都没有，都不是一条 PreToolUse(Bash) 事件——仍放行，
  // 但 stderr 留恰好一行，免得这次 rc 0 与「判过、没命中」混成一件。
  if (!ev || typeof ev !== 'object' || typeof ev.tool_input !== 'object' || ev.tool_input === null) {
    say('[secret-exfil-guard] stdin 不是可解析的 PreToolUse 事件（截断 / 空 / null），本次未判定、降级放行。');
    return;
  }
  const cmd = String(ev.tool_input.command || '');
  if (!cmd) return;

  // 兜底上限：替换个数按 $( 个数加成对反引号数估，不看引号（宁多算不少算）
  const substCount = (cmd.match(/\$\(/g) || []).length + Math.ceil((cmd.match(/`/g) || []).length / 2);
  // 十轮扩 #124：字节上限只在有替换时生效——没有替换的长命令（长 commit message）走的本来就是线性路径，
  // 拦它只是误伤
  if ((substCount >= 1 && Buffer.byteLength(cmd, 'utf8') > MAX_CMD_BYTES) || substCount > MAX_SUBSTITUTIONS) {
    const why = `命令过长 / 替换过多（${Buffer.byteLength(cmd, 'utf8')} 字节、${substCount} 个替换，上限 ${MAX_CMD_BYTES} 字节 / ${MAX_SUBSTITUTIONS} 个），闸不判直接拦`;
    process.exitCode = 2;
    say(`⛔ [secret-exfil-guard] ${why}，已拦截。`);
    gateLog('secret-exfil-guard', why);
    return;
  }

  const stripped = stripWrappers(cmd);
  const reason = checkOne(cmd) || (stripped !== cmd ? checkOne(stripped) : null);
  if (!reason) return;

  // 先落拦停码再写诊断：写 stderr / 账本失败也不该把已经成立的拦停降级成放行
  process.exitCode = 2;
  say(`⛔ [secret-exfil-guard] ${reason}，已拦截。`);
  say('密钥/隐私是安全护栏，Fast Mode 也不豁免。正确做法：');
  say('- 需要了解配置结构 → 读 .env.example / 文档，不读真实密钥文件');
  say('- 只需确认存在/大小/权限 → ls / stat / test / chmod 这类只碰元数据的命令本闸不拦');
  say('- 确需操作密钥（轮换/迁移）→ 停下来向用户说明并由用户亲自执行');
  say('- 需要个别环境变量 → 按名取用（printf \'%s\' "$VAR_NAME"），不整包导出外传');
  gateLog('secret-exfil-guard', reason);
});
