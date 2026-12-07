---
type: feedback
description: 用 git 核验 Sub-Agent 动了哪些文件，空输出不等于没有：新建、尚未 git add 的文件跑 git diff，空输出+rc 0 与"文件没被改"完全无法区分，改用 wc -l + 内容锚点 + git status 认 ?? 核验；.gitignore 用 /* 白名单的仓库（cc-base），根目录新冒出的文件 git status 根本不列，验收还要派单前后各 ls -A 根目录比对
created: 2026-09-11
updated: 2026-12-07
graduated: true  # 2026-09-12 部分毕业→rules/subagent-dispatch.md [回传与验收]「新建文件的改动证明不许用 git diff」。2026-12-07 第二次触发是 git status 漏了被 /* 忽略的根目录文件，「验收派单前后各 ls -A 根目录」「派单的临时目录句写成能核对的」这一半 2026-12-07 经用户「都照办」毕业→同文件 [回传与验收]「被忽略的路径 git status 也看不见」与 [派单包七字段] 临时目录句末
source_skill: N/A（Sub-Agent 派单验收环节，非特定 Skill 运行中）
scope: 派单要求 Sub-Agent（或主 Agent 自己）用 git 命令证明"只改了这几个文件"、且改动可能包含新建文件时；以及验收任何 Sub-Agent 交回的活、要确认它有没有在仓库里留下计划外的文件时
exceptions: 已入库（此前已有提交历史）的文件用 git diff 完全适用，不受本条影响——本条只管新建、未 git add 的文件。.gitignore 不忽略根目录的仓库，根目录新文件在 git status 里就是 ??，ls -A 比对可省
supersedes: 未说明；是「完成声明需当场新鲜证据」（completion-claims-need-fresh-verification-five-step-gate.md）与「部署验收独立核查」（deploy-acceptance-independent-verification.md）两条已毕业铁律在"用 git diff 做改动证明"这一具体技术手法上的补充，不是取代关系
applied_to: .claude/rules/subagent-dispatch.md [回传与验收] 新增一条（"新建文件的改动证明不许用 git diff"，给出 wc -l + 内容锚点 + git status 认 ?? 的替代手法）；2026-12-07 第二次：残留文件已删；rules/subagent-dispatch.md [派单包七字段] 临时目录句补「不建在仓库里，回执写明路径」、[回传与验收] 补「被忽略的路径 git status 也看不见」一条（用户「都照办」）
---

# 用 git 核验改动有盲区：新建文件 git diff 为空，被忽略的根目录文件 git status 不列

**问题描述**：
2026-09-11 实测撞出来的——当天多个派单里都写着"贴 diff 证明只动了这几个文件"，验收时发现对新建文件这条完全不成立：新建、尚未 `git add` 的文件跑 `git diff` 只会输出空结果 + exit code 0，这和"这个文件根本没被碰过"在输出层面一模一样，没法靠这条命令区分两种情况。

**触发场景**：
验收 Sub-Agent 改动范围、且改动中包含新建文件时，沿用了对已有文件同样有效的 `git diff` 核验手法。

**第二次触发（2026-12-07，cc-base）**：
一位 tester 在仓库根目录跑变异测试脚本，留下 mut_a…mut_f 六个目录、六个 .txt 和一个 rep.js，回执里没提。主 Agent 验收只看了 git status，一样都没看见：cc-base 的 .gitignore 第 5 行就是 `/*`（白名单式，根目录默认全忽略），根目录新冒出的东西 git status 根本不列，连 `??` 都不是。直到用户问「目录下这么个 mut开头的文件和文件夹是干嘛的」才发现。已经有实害：Linux 全量回归里 rep.js 让 test-ui-slop-scan.sh 的 U1 假红一次。同一会话里主 Agent 还把根目录的 CLAUDE.md-过期标注.md 说成「未跟踪」，其实也是被 `/*` 忽略——同一个盲区一天撞了两次。规则里本有「临时文件放 Sub-Agent 自己新建的子目录……派单里同样写明」（rules/subagent-dispatch.md [派单包七字段]），可这句没有能核对的落点：回执不用报目录在哪，验收也不查，没照做也看不出来。

**教训/建议**：
这条已经当场改掉，但产生它的场景（派单里有新建文件）以后还会反复出现，所以照"当场改掉了但坑还在"的规则仍要记一条，提醒以后每次有新建文件的派单都要换手法，不能沿用旧口径。改用的手法：`wc -l` 核对行数 + 内容锚点核对具体写了什么 + `git status` 确认该文件确实列在 `??`（未跟踪）里。

第二次补：git status 本身也有盲区，它只列没被忽略的路径。
1. .gitignore 用 `/*` 白名单的仓库（cc-base 就是），派单前后各 `ls -A` 一次仓库根目录比对，多出来的逐个问清来历；Sub-Agent 碰过的被忽略子目录同理。
2. 派单里的临时目录那句写成能核对的：临时文件只放 Sub-Agent 自己新建的目录（放会话 scratchpad 更好，不放仓库里，同 bash-var-rm-prompts-stall-background-agents.md 的建议），回执 Evidence 写明这个目录的路径，收尾删掉后报一句「根目录 ls -A 与派单前一致」。主 Agent 对着 ls -A 核，不对着回执核。

**适用范围与例外**：
适用于任何要求核验"新建文件改动范围"的验收场景；已有提交历史的文件改动仍用 git diff，不受影响。第二次补的两条适用于验收任何 Sub-Agent 交回的活；.gitignore 不忽略根目录的仓库，根目录新文件在 git status 里就是 `??`，ls -A 比对可省。

**本次落地**：
.claude/rules/subagent-dispatch.md [回传与验收] 新增一条，明确"新建文件的改动证明不许用 git diff"，给出 wc -l + 内容锚点 + git status 认 ?? 的替代手法。

2026-12-07 第二次：残留的 mut_a…mut_f、六个 .txt、rep.js 已按用户「删掉」删除，ui-slop-scan 本机重跑报「未找到界面源码，跳过」，容器里重跑 6 过 0 败。rules/subagent-dispatch.md 的 [派单包七字段] 临时目录句与 [回传与验收] 当天经用户「都照办」补上：临时目录不建在仓库里、回执写明路径；派单前后各 `ls -A` 项目根比对，对着 `ls -A` 核、不对着回执核。
