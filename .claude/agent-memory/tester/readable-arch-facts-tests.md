---
name: readable-arch-facts-tests
description: 人读文档第三期取事实四套 bash 测试的写法坑（改契约后原断言会因夹具而红、旧脚本取法、HEAD 无 why 字段）
metadata:
  type: project
---

routes 测试夹具里的路由器改契约后默认「没被挂载 = fullPath null」：原断言要保留就得加一份无前缀 include_router 的挂载文件（orphan 故意不挂当对照），否则整串 /lit/ok 类断言一起红。

**How to apply:** 对旧代码验红用 `git archive HEAD .claude/scripts | tar -x -C <临时目录>` 再 `bash <测试> <临时>/.claude/scripts/readable-docs.mjs`；HEAD 的 routes 没有 `why` 字段（undefined 不是 null），断言写 `v===null?'N':v` 时 undefined 会显成 "undefined"，写红断言时别当成实现细节。JS 取值遇 undefined 会 JSONERR，红断言用 `String(x.head)` / `(x||{}).k` 兜住，别让 JSONERR 冒充红因。

archDocs(Task 3.5)测试：夹具用 legacy/*.md、旧脚本基线钉 db33c73（不用 HEAD，提交后 HEAD 就是新代码）；archDocs 事实形状同 spec：`{file,blocks[{n}],sections[]}`，章数取 sections.length；spec/ 清单页有隐去清单「第 N 行」；横条断言空白不计（契约里 <路径> 两侧的空格是记号）；JS 读 f.archDocs 要 `||[]`，否则旧脚本上 THROW 冒充红因。

第五期设计详述取事实（test-readable-design-facts.sh）：旧版基线钉 a487b03；生成器现在引 scripts/lib/，夹具只拷 readable-docs.mjs + readable/ 的会静默起不来（build 被 2>/dev/null 吞，表现为下游断言红）；断言文案里 `$PIN）` 这类变量后紧跟全角字符在 macOS bash 3.2 报 unbound，一律写 `${PIN}`；design-trace 认全部 docs/design/*.md 而生成器认 ignore，比 gaps 只能单向（事实 ⊂ trace）。
- 页面套突变让 build 自检拦下时 docs/readable 根本不在：`cd "$D"`、`cp 页面` 在 set -eu 下会把整套中断在半路（没有汇总行）；读页面的小件前先判文件在不在，不在记一条 FAIL 接着跑。
- 这台 macOS 没有 sha256sum（架构页面套的 hs 在此取不到哈希）：目录哈希用 `{ find . -type f | sort; find . -type f | sort | xargs cat; } | cksum`，两边都有。
- 渲染错与核对瞎要拆开验：只坏渲染会被落盘前自检拦成「build 失败」一片红，看不出读页面的断言有没有牙；渲染 + 自检 + check 三处一起坏，才轮到自己读页面的那条断言变红。
- 「没有某一份时逐字节不变」的旧版用 `git archive <这一期之前的提交> .claude/scripts | tar -x`，浅克隆取不到就 SKIPPED 计数，不许悄悄算过。
- 第五期「规则在章页上找不到落点」的缺口是出页面时才算的：页面与 check 里有，`build --facts-json` 的 gaps 里没有（2026-12-07 报成契约对不上）；拿页面的 gaps 行去对事实的 gaps 会在这种夹具上假红。
- 页面套验「读页面」的牙要渲染与 check-design 两处同坏（两边各有一份 within / testsAt）；只坏渲染被落盘前自检拦成 build 3、一片红，看不出哪条断言有牙。
- 往设计详述夹具追加规则先看文件末尾是不是「取代记录」段（facts 套的 b 是），追加进去会变成已取代；另起一份文件最稳。
- 测试设计页面的隐去有四道：render/test.mjs 的 redact、check-test 的 red()（行键）与 check-arch-rows 的 shown()（格子）、check.mjs 的 leaks() 兜底（build 自检与 check 都跑）；验读页隐去断言的牙要四处一起废，只废前两三处 build 照样 3、一片红，看不出断言有牙（2026-12-07 test-readable-test-pages）。
- 测试设计的折叠阈值（需求多于 5、用例多于 30）与隐去的处数、同项并行只有测试守着：核对不比收没收、不比隐去清单，突变它们 build 照样 0；带口令的地址隐去换的是整段「用户:口令」，「口令：值」那种才只换值，写隐去期望前先分清是哪种（2026-12-07）。
- 核对的报错：行外的格子带（data-k="…"），行里的格子只写中文格子名（rowsOf 几份文档共用，主 Agent 2026-12-07 定不统一）；手改行里格子的断言按格子名点名。
