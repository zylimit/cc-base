# tester memory index

- [测试基建约定](../../../docs/agent-notes/tester/testing-infra.md) — bash 测试形状、基线当场重测、跑前跑后钉 sha、未知子命令 rc=3 会被 usage 撑绿、golden 只能仓内变异、/tmp 变异副本验牙、合并用例行必对 PASS 计数、selftest 是 .mjs 平表（tests:N 即用例数）、安装器断言反向验证用 shim 换 setup.sh 注缺陷、清单已排除 tests/ 与 agent-memory/（动它们不再变陈）、test-hooks-node 与 test-gate-audit 是 low（medium 档也不跑）、手搓 stdin 必 printf '%s'、\b 在中文哨兵后不成立、expect_code 是子串判据（改名变异照样绿）、比值分母实测 10726、退休前先按行数排盘子、本机有 pwsh、「跑没跑过」查账本、退休前先给候选本身打变异、共享沙箱会连坐要看红因指向谁、密钥扫描器整份是地板、grep -F 模式以 - 起头须加 --、「A+B合计」阈值夹具两边都要堆够、纵深防护下反向验证要一次性废掉全部守卫才能验出牙、容器跑套 safe.directory 走环境变量且 root 下 chmod 无效、预算按有效行算、已删 cwd 与 runMain 预载怎么造（#167）
- [审计脚本易碎区](../../../docs/agent-notes/tester/audit-scripts-fragile-zones.md) — 工作树/索引之别、pwsh 缺席要守卫、测试文件自己会被自举扫描扫到、ADR revisit-if 空话判定有 年后/后端 子串假红、doctor.sh 写死 agent 份数 7、gate-audit 的 (b) 段锚点带文案会让老断言空转、能力上下文实数（tsconfig/py/catalog 皆 0）
- [红锁测试写法](../../../docs/agent-notes/tester/red-lock-test-writing.md) — 断言写「修好后应成立」、期望引用已修好的同族而非发明、对照组写死字面量、验红之外拿候选修复验「修得好」、反转类契约配四个变异（删句 / 只写半句 / 恒真 / 静默）、措辞迁移期负向断言要用跨两版的词当尺子、被否的候选实现当变异体验每臂的牙
- [Git Bash 进程测试坑](windows-gitbash-process-tests.md) — kill 杀不动原生进程、/PID 被路径转换、SIGTERM 是硬杀、双层垫片在 Linux 上验 win32 分支（CI 已不跑 Windows .sh）
- [取事实测试写法](readable-arch-facts-tests.md) — 路由夹具要补挂载文件、旧脚本验红、HEAD 无 why 字段、夹具要连 scripts/lib 一起拷、变量后跟全角字符写 ${VAR}、JSONERR 别冒充红因、页面缺席别让 set -eu 半路中断、mac 无 sha256sum 用 cksum、渲染与核对三处同坏才验得出读页面的牙、测试设计的隐去要四处同废、折叠阈值与隐去计数只有测试守着
- [阈值与零输出断言](threshold-and-quiet-assertions.md) — 参照别取会被被测缺陷污染的整仓基线、零输出连 rc 判且夹具自证进了改动集、doctor 测试收 $1 而同步闸测试要拷三样成 .claude 形状验牙、哈希哨兵 none 两边相等别判 same、钩子两路输出按字节判空
- [钩子转交测试](hook-relay-tests.md) — 两边都缺席的相等比较是空真、Stop 用例每条新夹具且防自动升档、CC_DEV_PORTS 显式传、空输入被读成 {}、Bash 壳是 zsh 不切词
- [地板闸平表补测](../../../docs/agent-notes/tester/floor-gate-table-tests.md) — 多行命令走 fd 3 平表、glob 代替字面测 heredoc 边界、无害孪生隔离探针、假凭据运行时拼、撇号吞行是切词器易碎区
- [git 夹具测试写法](git-fixture-tests.md) — 坏 index 够 32 字节才报两行、子模块与 worktree 夹具怎么建、钩子环境读错子仓要 add -f 的被排文件才露馅、git 进子模块留着配置类变量
- [业务入门与上手指南测试](readable-biz-guide-tests.md) — set -e 下命令替换里的 grep 要 || true、手改用例只数本期前缀、新配置项让老套逐字节比红的改法（新键只在为 null 时删）、核对类变异要放宽不要删字段、test-pages 以 root 跑有两条 SKIPPED、待更新用例一基线多副本、上下文列表整段数组 includes 判、按名排夹具别混大小写、自检与 check 共用时只删 build 那一路验牙、Mac 读中文日志用 node
- [安装器 settings 同步测试](installer-settings-sync-tests.md) — base 装一次 cp -a 造老项目、只缺 jq 的软链 PATH、ps1 点名行只能 [Console]::Error 且负向检查要并 stdout、状态行归一要 python3、run-all 不在 Windows 格跑、merge_settings 后插 node 步造变异、一条规则的每个动作（删组/删事件、改值/补键、排序/去重）各配一个夹具
- [需求关联测试](readable-links-tests.md) — 「不另标」断言被取值正则读空要整页搜、残留修在修前代码上验红、对不上那段也带 data-row 要筛前缀、老套比对新插一段用公共前后缀判、核对静音变异包 add 回调、引原值截 80 字两种读法夹具都要跨、隐去清单按哪一项关键字分组读回、候选修复 import 只落顶层、头一句句末诱饵夹具、未入库新套过密钥闸要 --staged
- [数据结构表测试](design-trace-structs-tests.md) — 完整一个词用前缀加汉字 / $ 粘连才有牙、走出根要根外真放文件、「同一句」要对写死期望、候选加 MUT 一次跑出变异矩阵、printf 一参一行造夹具省行、大小写臂只在 Mac 有牙、「不报」配该报的孪生行、NFD 盘名夹具只在 Darwin 加
