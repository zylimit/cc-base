---
name: git-fixture-tests
description: 拿 git 造夹具测「只取 git 认的文件」这类逻辑的坑——坏索引几字节报几行、子模块与 worktree 怎么建、钩子环境（GIT_DIR / GIT_INDEX_FILE）读错子仓在普通夹具上看不出
metadata:
  type: project
---

2026-12-07 给人读文档测试设计的取事实（test-readable-test-facts #13～#16、test-pages #22）补 git 相关红锁时攒的。相关：[[readable-arch-facts-tests]]、[[red-lock-test-writing]]

- 「git 报错带全文」的断言：写坏 .git/index 要 32 字节以上 git 才报两行（error: bad signature… 与 fatal: index file corrupt），7 字节只报一行 fatal，「只留第一行」验不出（git 2.39、2.56 同）；期望当场跑一遍 git 取，每一行都要在。
- 子模块夹具：子仓先带 `-c user.name= -c user.email=` 提交（容器 HOME=/tmp 没身份），父仓 `-c protocol.file.allow=always submodule add`，噪声全吞；deinit 后的空子模块那臂只防崩——最后按磁盘存在筛，去掉顶层核对的变异照绿。
- worktree 夹具：先有一个提交才 `worktree add`；它在父仓 ls-files 里跟没跟踪的嵌套仓一样是「wt-feature/」一条，按「里面有 .git」往里取就翻倍；自证用 `worktree list | grep -c '/wt-feature '`（列的是 realpath）。
- 钩子环境（GIT_DIR、GIT_INDEX_FILE 指向伞仓）下子仓那次 git 读的是伞仓，但普通夹具看不出：子仓里的文件照样当「没跟踪」列出来，伞仓索引里的条目拼上前缀后磁盘上不在、被筛掉。要子仓里有被它自己 .gitignore 罩住、却 `add -f` 跟踪了的文件才露馅（少一个）。
- git 自己进子模块（submodule foreach 实测）清掉 GIT_INDEX_FILE、GIT_DIR 换成子仓的，但留着 GIT_CONFIG_COUNT / KEY / VALUE 与 GIT_CONFIG_PARAMETERS；`rev-parse --local-env-vars` 那张表里有 GIT_CONFIG_COUNT，照整张清会丢掉走环境变量给的 safe.directory（本机容器跑套就靠它）。
- 带环境变量跑被测脚本：bash 5.2 里 `X=1 某函数` 会把 X 带给函数里起的子进程、调用后不残留，但写成 `env X=1 node …` 更直白，不靠这条语义。
