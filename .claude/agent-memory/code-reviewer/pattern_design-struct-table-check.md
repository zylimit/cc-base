---
name: pattern-design-struct-table-check
description: 审「从 markdown 表取格再核文件在不在」的闸（design-trace 数据结构表，2026-12-08 #156/#163）的刀：转义竖线切错格、大小写不敏感文件系统、readdir 逐字比顺带变 NFC/NFD 敏感、注释掉一行断表、占位只看一格、契约示例自己不过、新表落进常量表段
metadata:
  type: project
---

2026-12-08 审 #156（无 HIGH），每条真复现过。同一份夹具脚本在 Mac 与容器里各跑一遍、比缺口条数（34 vs 35），平台差一眼出来。
- **手切 `|` 不认 GFM 的 `\|`**：字段格写 `int \| None` → 代码位置取成「到哪去」那格，假报不存在、真位置反倒没核；md-blocks 切对了 = 两套解析器走岔。表格解析先喂一行 `\|`。
- **existsSync 在 macOS / Windows 不分大小写**：`src/A.rs` 指 `src/a.rs` 本机绿、Linux 红；同一函数里通配走 listFiles（分大小写），两种口径并存。
- **「连着的一段」认表 + 注释掉一行**：`<!-- | 旧行 | -->` 之后的行成了新表头，整段静默不核，md-blocks 照样当表行出页面；常量表按二级段记表头、不靠连续，「同常量表」一说不成立。
- **占位「任一格带 {{ 就跳」**：名称填了、代码位置留模板 `{{…}}` → 没人报；占位规则逐格问「这一格留着占位时谁来报」。
- **契约示例拿真语言跑**：`geo.rs:geo::Point`，Rust 的 geo.rs 里写的是 `struct Point`，按契约必报找不到；限定名（C++ ns::T、PHP 反斜杠命名空间）同。
- **新表放进常量表段的三级小节**：常量表头按二级段记住不重置，整张表被当常量再核一遍，假报一串「常量不一致」。
#163 修法（readdir 逐级比名字核大小写）再审出的模式：
- **逐字比 = 也比 Unicode 规范化**：APFS 查名不分 NFC/NFD，readdir 却原样吐盘上形态；git 的 core.precomposeunicode（Mac 默认 true）把 NFD 存成 NFC → Mac 盘上 NFD、CI 盘上 NFC，Mac 红 CI 绿，老项目输出也变。核大小写两边先 normalize('NFC')。造法：printf 'cafe\xcc\x81' 建文件、文档写 NFC、git ls-files 看字节。复核修法：盘名与文档的规范化写法四种组合在两个平台各跑一遍，再叠一层大小写错；剩下「盘 NFD、git 存 NFC、文档从终端 ls 复制成 NFD」这一路，仍是 Mac 绿、CI 红（同原先）——要两边一致，只能在所有平台都用 readdir 解析，并按解析出的真名读文件。
- **GFM 拆格口径已核源码**：cmark-gfm escaped_char 含 `\` 在内全部 ASCII 标点，但 re2c 最长匹配 + unescape_pipes 只认 `\|` → 紧跟 `\` 的 `|` 永不分格，`\\|` 拆完成 `\|`；拿「前一字符是 \ 即转义」的参照实现 fuzz 对拍即可。「不带 X 时与旧版逐字等价」也用随机行 fuzz 对拍旧拆法，别靠读正则。
- **逐级 readdir 把「目录无读权限」从当存在变成抛错**：design-trace 与生成器（structureGaps 同路径）都退出码 3；容器里是 root 跑不出，只能 Mac 本机 chmod 311 验。
**How to apply:** 先上这几刀，再用 `git show HEAD:` 取旧脚本，对「没有新表」的夹具逐字节对拍文字、--json、退出码。相关：[[traceability-scanner-and-scope-globs]] [[pattern-rule-projection-from-design-docs]] [[handrolled-parser-needs-differential]]
