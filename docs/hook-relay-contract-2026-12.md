# 钩子放行时说的话，送到人和 AI 手里（#162，2026-12-08）

接着第五期契约 I 节（`docs/readable-spec/phase5-design-contract.md`，#155，只修了 pre-commit-check 一道），把同一个毛病在别的钩子上修掉。I 节的做法 1～5 在这里照用，下文写「照 I 节」即指那五条。

## 缘起

- 照官方 hooks 文档（2026-12-08 用 context7 核过 code.claude.com 的 hooks 一页）：
  - 退出码 0 时，宿主不看标准错误，AI 和人都收不到。
  - `hookSpecificOutput.additionalContext`：PreToolUse、PostToolUse 时放在工具结果旁边交给 AI；Stop 时放在这一轮末尾，对话接着走，AI 可以接着处理（原话 "The conversation continues so Claude can act on it"），记录里显示为钩子反馈，不是钩子错误。
  - 异步钩子的输出在下一轮交付。
  - Stop 的输入里，`stop_hook_active` 在「Claude 已经因为 Stop 钩子在接着干」时为 true。
- 现在谁都收不到、或只有人收得到的，有这几处：
  - **动手前（PreToolUse）**：tdd-gate 提醒档（standard）、no-direct-code-guard 提醒档（fast 档与 overrides）说的话，以及 kill-dev-ports 在 `CC_DEV_PORTS` 配错时那一句（直接写标准错误，不经 `say()`）。退出码都是 0，只写标准错误。
  - **改完文件后（PostToolUse）**：mark-review-needed（登记不了的那句）、record-authorship（台账没记上的那句）、harness-async-verify（可选包，退出码 0 的那几句）。同上。
  - **每轮回答结束时（Stop）**：stop-gate 提醒档（standard）、three-file-sync-gate（三档都是提醒；其中 design-detail-sync 在 fast、standard 是提醒）只出 `systemMessage`，人看得到，AI 收不到。
  - **档位层** `lib/tier.mjs`：两句直接写标准错误（找不到 git；闸没登记在 profile.hooks 里），不经 `say()`，转交收不到。

## 做法

1. **动手前、改完文件后**：照 I 节。
   - 放行（退出码不是 2），而且这一次经 `say()` 说过话：标准输出出一行 JSON。`hookEventName` 写本钩子自己的事件名（`PreToolUse` 或 `PostToolUse`）。
   - 没说话：什么都不出。
   - 拦下（退出码 2）：不出。harness-async-verify 退出码 2 的唤醒照旧，不出这一行。
   - 涉及的钩子：tdd-gate、no-direct-code-guard、kill-dev-ports（那一句改走 `say()`，措辞不变）、mark-review-needed、record-authorship、harness-async-verify。
2. **每轮回答结束时**（stop-gate、three-file-sync-gate，含 design-detail-sync）：提醒档的提醒（现在只出 `systemMessage`、不拦的那几处），同一行 JSON 里另带 `hookSpecificOutput`。
   - `hookEventName` 为 `Stop`，`additionalContext` 与 `systemMessage` 一字不差。
   - `systemMessage` 本身一字不改。
   - 用户 2026-12-08 选的「交给 AI，最多多一轮」。
   - 以下两种照旧只给人，只出 `systemMessage`（#162 审查员 2026-12-08 报出，主 Agent 裁定）：
     - stop-gate 连拦满 3 次后放行的那两句：
       - 一句是待审清单连拦满次数，一句是引擎以契约外退出码连拦满次数。
       - 放行是为了让会话停下。交给 AI，对话就会接着走；而连拦计数在放行前已经清零，同一道闸会再拦 3 次。审查员复现过：一次放行多出 4 轮。
     - stop-gate「引擎包未装」那句：
       - 装不装引擎包是人的决定，AI 处理不了。
       - 这句不去重，交给 AI 就是每个回合白白多一轮。
   - design-detail-sync 的提醒本来就不去重（three-file-sync-gate 文件头写明）：没同步时每次停下都交一次，AI 把设计详述同步了，它就不再出。
   - stop-gate 回执闸在 standard 档的两句提醒照交：
     - 回执过期那句：AI 派一次审查就消。
     - 引擎以契约外退出码退出那句：和「引擎包未装」是同一类，也不去重，但引擎坏了才走到，记成残留（#162 复核 L1）。
3. **不转圈**：只有输入读得懂、`stop_hook_active` 明确为 false 时才带 `hookSpecificOutput`。以下情况只出 `systemMessage`，这样每次停下最多多出一轮。
   - 输入里 `stop_hook_active` 为 true。
   - 输入里没有 `stop_hook_active`，或者它不是布尔值：
     - 原因：不带这个字段的宿主，给不出「已经因为 Stop 钩子在接着干」的信号，挡不住转圈。
     - Claude Code 每次都带这个布尔字段，所以线上行为与照字面读没有差别。
     - 来历：#162 实现者 2026-12-08 报出，主 Agent 裁定。
   - 输入读不懂（空、截断、不是 JSON、不是对象）：宁可这次 AI 收不到，也不冒转圈的险。
4. **档位层**：`lib/tier.mjs` 那两句改走 `say()`，措辞不变。
   - 在会转交的钩子里，它们随那一行 JSON 一起交出去。
   - Stop 两道不并：它们那一行 JSON 的 `additionalContext` 要与 `systemMessage` 一字不差（做法 2），档位层的话在那里照旧只写标准错误。
5. **钩子自身崩了**、被 `runFailOpen` 接住放行的那条：照旧只写标准错误，不转交（同 I 节「闸自身崩了时别调」；#128 另记）。

## 范围外

- 两道底线保护 secret-exfil-guard、dangerous-pkill-guard：用户这一轮说安全类不要。前者「输入读不懂、降级放行」那一句同样没人看得到，记残留。
- precompact-gate：PreCompact 的 `systemMessage` 宿主直接丢掉（文档原话 "discards a PreCompact hook's systemMessage"），所以 fast 档那句提醒谁都看不到。修法不同（得改走标准输出、当压缩摘要的指示），另记待办。
- subagent-acceptance-reminder：有意交给刚停下的子代理自己（文件注释写明），不动。
- SessionStart、UserPromptSubmit、UserPromptExpansion 这些已经走 `additionalContext` 的钩子不动。pre-commit-check 已由 #155 修过，不动。
- Cursor 那一侧不在这次验证范围（#112）。

## 不变的

- 退出码、拦不拦、记账一行不变。记账包括 gate-block.log、各闸提醒档的去重标记、stop-gate 的连拦计数。
- 同一份提醒一小时内只出一次，去重的口径不变。去重静默时，标准输出照旧为空。
  - 这里说的是提醒本身。档位层的话另算：会转交的钩子（含 pre-commit-check）里，只要档位层这一次说了话，就随那一行 JSON 交出去，提醒本身去重静默时也一样（做法 4）。
  - 来历：#162 审查员 2026-12-08 报出，主 Agent 裁定。
- 没话说时标准输出为空。拦下时标准输出与原先逐字节相同（Stop 的 decision JSON 不变）。
- 标准错误照旧写，一字不改。
- 现有跑这些钩子的测试原样全过。哪条断言因为多出一行 JSON、或 JSON 多了字段而变红，回执里点名，不改测试。
  - 例外一条：`test-hooks-node.sh` 的 TD-1 断言 tdd-gate 在 standard 档提醒时标准输出为空，锁的正是这次要改掉的旧行为。改成断言标准输出恰好一行 JSON、`additionalContext` 里有提醒原文；其余照旧（退出码 0、标准错误有提醒）。由测试员改（#162 测试员 2026-12-08 报出，主 Agent 裁定）。

## 测试预算

新文件，夹具合成，事件用管道喂 JSON。行数不超过 80：原定 60，#162 审查后补锁四条，放宽到 80。

- **tdd-gate**：standard 档没验红就派 implementer。退出码 0，标准输出恰好一行 JSON：`hookEventName` 为 `PreToolUse`，`additionalContext` 里有「TDD 闸门」，`systemMessage` 是同一段话，没有任何决定字段。
- **no-direct-code-guard**：
  - 提醒档（fast），主 Agent 写业务源码：退出码 0，JSON 里有「不应直接写业务源码」。
  - 拦截档（standard）：退出码 2，标准输出为空（守）。
- **kill-dev-ports**：`CC_DEV_PORTS` 全是非法值，退出码 0，JSON 里有「无合法端口」。
- **mark-review-needed**：登记一个折完落在项目根外的路径。`hookEventName` 为 `PostToolUse`，JSON 里有「未登记」。
- **record-authorship**：台账写不上时 JSON 里有「作者台账未记上」。造不出就写进 Not verified。
- **stop-gate**：standard 档、有待审文件。
  - `stop_hook_active` 为 false：标准输出一行 JSON，`systemMessage` 与原先一字不差，另有 `hookSpecificOutput`（`hookEventName` 为 `Stop`，`additionalContext` 是同一段话），没有 `decision`。
  - `stop_hook_active` 为 true：只有 `systemMessage`。
  - 输入读不懂：只有 `systemMessage`。
  - 同一份清单一小时内第二次停：标准输出为空（守）。
- **three-file-sync-gate**：有该同步没同步的，`stop_hook_active` 为 false 与 true 各一条，期望同 stop-gate。
- **档位层**：在一个会转交的钩子里，「闸没登记在 profile.hooks 里」那一句进了 `additionalContext`。
- **没话说**：上面每道各守一条，标准输出为空，可以合成一条循环断言。
- **harness-async-verify**：可选包装上才跑。造得出就测一条退出码 0 时的转交，造不出写进 Not verified。
- **审查后补的**（#162 审查员 2026-12-08 报出：把下面这些改坏，原来的 16 条照样全绿）：
  - stop-gate 输入为 `{}`、`{"stop_hook_active":"false"}`：只有 `systemMessage`。锁住做法 3 的「不写、不是布尔，只给人」。
  - stop-gate strict 档连拦满 3 次后放行，`stop_hook_active` 为 false：只有 `systemMessage`。
  - stop-gate「引擎包未装」那句，`stop_hook_active` 为 false：只有 `systemMessage`。造不出就写进 Not verified。
  - 钩子自身崩了（例如 mark-review-needed 的项目根是个普通文件）：退出码 0，标准输出为空。锁住做法 5。

## 真宿主实测（2026-12-08，Claude Code 2.1.337，Mac，无头跑）

#162 测试员在合成项目里跑了三次（模型 haiku）。

- **Stop 时那一行 JSON，宿主收下了**：
  - 调试日志写着「Successfully parsed and validated hook JSON output」，没有钩子出错。
  - 人这边收到「Stop says: …」的提示。
  - AI 这边收到带「Stop hook additional context:」标签的原文，接着走了一轮。
- **每个用户回合，Stop 恰好调两次**：
  - 第一次 `stop_hook_active` 为 false，转交。
  - 第二次为 true，只出 systemMessage，或者被去重静默；宿主随即结束这一轮。
  - 续轮里 AI 调过一次 Bash，第二次停时 `stop_hook_active` 仍为 true。
- **动手前那一路**：kill-dev-ports 那句话，AI 在工具结果旁收到了，标签是「PreToolUse:Bash hook additional context:」。
- **宿主自己的兜底比想的弱**：
  - Stop 钩子连续让对话接着走的次数有上限，由 `CLAUDE_CODE_STOP_HOOK_BLOCK_CAP` 控制：官方默认 8，本框架 `.claude/settings.json` 设为 25。
  - AI 一调工具，这个次数就重新计。
  - 所以不转圈，靠的是这两道钩子自己看 `stop_hook_active`，加上一小时去重。
- **没验的**：
  - 交互界面里怎么显示；
  - 续轮里派了子代理以后，再停时 `stop_hook_active` 怎样；
  - three-file-sync-gate 与 stop-gate 同时出声时，宿主怎么合并两段话。
