---
name: pattern-test-design-scan-and-pages
description: 审「从测试代码取用例 / 分层 → 出测试设计页 → 核对」的攻法：钉旧提交的既有套件会被新功能的夹具触发转红、全树走文件不看 ignore、提到编号≠守着、表格行外的字没人比、比法抄第三份、改用 git 认的文件后子模块与父仓的盲区
metadata:
  type: feedback
---

2026-12-07 审人读文档第五期测试设计（Task 5.3，无 HIGH），每条都真复现过：

- **新功能上线先跑所有「钉旧提交逐字节对照」的既有套件**：`grep -l "git archive" .claude/tests/test-readable-*.sh`。旧套件的夹具里正好有测试文件，新代码多出 test/ 页面，「与旧提交逐字节相同」那条转红——改动本身没错，是旧用例的前提被新功能打破，要点名路由给测试员。
- **全树走文件、不看配置 ignore 的取事实器**：造 `env/…/site-packages/x/tests/`、`.tox/…/tests/`、`third_party/x/test/` 三类目录，看是否整批算进来；生成物入库时，本机未跟踪的目录会让不同机器出不同页面。
- **「提到编号」当「守着」**：注释里的 `TODO(REQ-…)` 也算提到，需求表照样写「有测试」；段首只声明了漏报方向（没提编号≠没测），没声明误报方向。按需求存疑报反例。
- **表格行外的字**：层页标题、按目录分的说明句、分层一览的出处标记与引导语、各段标题里的计数、规则表行里的文档名、总首页目录项摘要、隐去清单——16 个显示突变 13 个 build 退出码 0。契约 E 只点名了行里的格子时归需求存疑。
- **比法抄第 N 份**：`grep -n "^function rows" readable/check-*.mjs`，逐字相同的就是新一份副本（上一期已记过第二份）。
- **隐去计数按 (位置, 原文) 记忆**：同一文件两个同名、带口令地址的用例，页面换了 2 处，清单与 build 报数写 1 处。
- pytest / JS 用例认法的词法攻击（docstring 里的 def、多行夹具装饰器、CRLF、tab、类套类、JSX 撇号、正则里的引号、转义的 `\${`）这次全对；可以拿上面那份夹具清单直接复用。

- **复核轮：取文件从遍历换成 `git ls-files -co --exclude-standard -z`**：空格、汉字、换行的路径、quotePath、符号链接、已删文件、根是仓的子目录这几样一般都对；该攻的是登记的子模块与嵌套仓（`-o` 只给一条目录项，里面的测试整批消失，测试全在子模块里时整份不出也不报）、项目自己不是仓而父目录是（父仓的 .gitignore 管到项目）、同一份事实的另一个消费者还在遍历（同页两张表口径走岔）、报错只留 stderr 首行（丢 safe.directory 提示与 index corrupt 那一行）。隐去计数先对契约原句是「按字段」还是「按显示处」，别照自己上一轮的修复建议验。

- **第二次复核（子模块照算、worktree 不算之后）**：按存放处（git common dir）去重是先到先得——`ls-files -co` 先列没跟踪的、后列已跟踪的，`x-wt/` 又排在 `x/` 前（`-` 比 `/` 小），子模块或嵌套仓放在项目里的兄弟 worktree 会抢先被取，真身反被当「另一份检出」丢掉；造「子模块 + `git -C 子模块 worktree add ../子模块-hotfix`」就复现，单测只盖了项目根自己的 worktree（根的存放处预先登记，永远赢）。钩子环境别只信模拟：真 pre-commit 在主工作树只带相对的 `GIT_INDEX_FILE=.git/index`，在 linked worktree 带绝对的 `GIT_DIR=…/worktrees/<名>`——项目是仓库子目录时，继承它的 `git -C 子目录` 把子目录当工作树顶，add -f 跟踪的被排文件消失。`'noAccess'` 这类字符串哨兵放进 `!statOf(…)` 就成了「存在」。「新用例在旧代码上红」逐条验：守新分支的用例在旧代码上本来就绿，牙口改用突变验（删掉那一行判断看它红不红）。

**Why:** 合成夹具上取事实全对、check 0 条，这几类只有跑旧套件、造工作树杂物与改渲染副本才露。
**How to apply:** 先跑钉旧提交的套件与工作树杂物夹具，再做显示突变，最后才逐条对契约。相关：[[pattern-rule-projection-from-design-docs]] [[pattern-arch-facts-and-display-check]] [[pattern-markdown-chunk-render-zero-loss]]
