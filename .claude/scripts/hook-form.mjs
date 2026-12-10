#!/usr/bin/env node
// hook-form.mjs — settings.json 里框架 hook 的注册形态在 exec form 与 string form 之间互转。
// 用法：node .claude/scripts/hook-form.mjs --to exec|string [--file <settings.json>]
//       node .claude/scripts/hook-form.mjs --check [--file <settings.json>]
//   --file 不给时取 $CLAUDE_PROJECT_DIR（没有就 cwd）下的 .claude/settings.json。
//   --check 只打印 exec / string / mixed / none 之一；mixed 退 1，其余退 0。参数用错、文件读不了退 2。
//
// 由来：Cursor 也读 .claude/settings.json 的 hooks，但不认 args 键——exec form 下 command 只剩光杆
//   node，读着 stdin 空转，一个闸都没跑；换成 string form 才全跑（2026-11-04 实测）。Claude Code 两种都认。
//   exec form 不经 shell、三平台逐字相同，所以框架默认仍是它，string form 只在显式要求时生成。
//   两种形态：
//     exec form   {"type":"command","command":"node","args":["-e","/*cc-base-boot*/<引导代码>","${CLAUDE_PROJECT_DIR}/.claude/hooks/<name>.mjs"], …}
//     string form {"type":"command","command":"node .claude/hooks/<name>.mjs", …}   没有 args 键
//   exec form 先跑一段内联的引导代码（#167，docs/hook-locate-contract-2026-12.md）：桌面版会话从临时目录切进项目后，宿主代入的
//     ${CLAUDE_PROJECT_DIR} 仍指临时目录，node 直接跑那个路径就 Cannot find module，钩子无声失效（2026-12-09 实测）。引导代码
//     先看最后一项指的文件在不在：在就跑它，与直接 node <钩子> 逐字节相同；不在才从钩子进程的当前目录（含它本身）逐级往上，
//     第一个同时满足四条的目录当项目根——有这道钩子、有 .git（目录、文件都算）、路径里没有 node_modules 这一段、钩子文件与
//     .claude/hooks 目录都归当前用户（属主 uid 等于进程的；目录用 lstat 看，软链不认；Windows 没有 uid，不查）。四条只在往上找时查
//     （用户 2026-12-10 定「收紧到仓库根」：依赖包、/tmp 里别人放的同名文件不跑）。都找不到、或当前目录取不到（已被删），在标准错误
//     说一句中文、退出码 1，不出堆栈。
//     跑之前 CLAUDE_PROJECT_DIR 设成项目根，process.argv 整理成直接起时的两项，
//     -e 带来的 execArgv 与 process._eval 去掉；-e 还往 globalThis 上挂了 require / module / exports / __filename / __dirname
//     与一串以内置模块命名的懒加载属性（fs、path……，setter 叫 setReal），而 module 要等 -e 的代码跑完才被 node 挂回去，所以
//     放进微任务里一并摘掉，再交给 Module.runMain 起钩子——node 直接起入口文件走的就是它，所以钩子看到的全局与 import.meta.main、
//     崩溃时的调用栈、顶层 await 没了结时的退出码 13 都与直接起时一样（test-hooks-settings.sh HS-6 拿直接起的比）。
//     Module.runMain 是 node 没写进文档的内部函数，它不在就退回按文件 URL import()：钩子照跑，只是崩溃时的输出可能与直接起
//     不同（test-hook-locate.sh 第 10 条）；那个 URL 在摘掉全局 require 之前取好，runMain 在时不取。
//     标准输入不读，退出码与输出全归钩子。BOOT 只在这里有一份：string 转 exec 由它写，仓库 settings.json 的每一条也由它生成，
//     test-hooks-settings.sh 锁住逐字相同。
//   引导代码以固定标记 /*cc-base-boot*/ 开头，标记之后随版本变；认形态只凭这个标记。旧写法（args 只有那个路径）与
//     -e、带标记的引导代码、框架路径恰好三项的条目认作 exec form，引导代码哪一版都认；不带标记的 -e 条目是用户自己写的包装，
//     不是框架条目，两向都原样不动（test-hook-form.sh HF-T10）。--to exec 不动任何 exec form 条目——这个脚本只管 exec 与
//     string 互转。下游的框架条目换成当前写法归安装器按模板同步（#129）：只有它知道哪些名字是模板注册的，用户照框架的样子
//     写的自己的条目，形态转换不能顺手改掉。
// 取舍：只认这几个逐字模板。路径写法有别的（绝对路径、加了参数、指 .sh/.ps1 的历史条目）一律当用户条目原样不动——
//   认得宽了就转不回原样，往返无损是这个脚本唯一的硬约束。statusLine 不是 hook，不碰。
//   其余键（timeout / asyncRewake …）原样保留，键序 type, command, [args], 其余按原序；写回 2 空格缩进 + 末尾换行，
//   与 fix-platform.sh 的 json.dump 同一个样子。没有要改的就不写文件。
//   「往返逐字节无损」的前提是输入已是 2 空格缩进的规范格式（本仓 settings.json 就是）；单行 JSON 往返只保证语义相同。
//   string form 走相对路径，是因为它是唯一不依赖 shell 展开语法的写法（$VAR / $env:VAR / %VAR% 三家各不相同），
//   前提是宿主以项目根为 hook 进程的 cwd——Claude Code 与 Cursor 都如此（2026-11-04 实测）。
import fs from 'node:fs';
import path from 'node:path';

const EXEC_PREFIX = '${CLAUDE_PROJECT_DIR}/.claude/hooks/';
const EXEC_ARG_RE = /^\$\{CLAUDE_PROJECT_DIR\}\/\.claude\/hooks\/([A-Za-z0-9_-]+)\.mjs$/;
// 引导代码：只用单引号，不含反斜杠、双引号与美元符——宿主对每个 args 元素做占位符代入，Windows 上参数经命令行转义传给 node.exe，
// 这几样一个不沾就不用管两边怎么处理。包在块里，声明不漏进钩子看得见的全局作用域。不许出现 crypto 这个词：-e 的代码里有它，
// node 会把全局 crypto 换成 node:crypto 模块。
// 往上找时的四条（t 是候选的钩子文件）：node_modules 按 p.sep 切段——p.join 在 Windows 上把正斜杠也规整成反斜杠，两种写法都切得开；
// 属主只在有 process.getuid 时比（Windows 没有）：钩子文件用 stat 看，它所在的 .claude/hooks 用 lstat 看——得是真目录、归本人。只查文件时，
// 本人的钩子被软链或硬链进别人的目录照样过，跑起来 import 的却是对方的 lib/（复核 N1）。不查权限位：Ubuntu 用户私组 umask 002，项目目录本来
// 就组可写。当前目录取不到时 process.cwd() 会抛，接住只为把那句中文说成「取不到」并带上错误码。
const BOOT_MARK = '/*cc-base-boot*/';
const BOOT = [
  BOOT_MARK,
  `{const f=require('fs'),p=require('path'),M=require('module'),b=M.builtinModules,a=process.argv[1],`,
  `k='/.claude/hooks/',i=a.lastIndexOf(k),`,
  `n=a.slice(i+k.length),v=a.slice(0,i);let r=v,h=f.existsSync(a)?a:'';`,
  `if(!h){let c='',w='';try{c=process.cwd()}catch(e){w=String(e&&e.code||e)}`,
  `if(c)for(let d=c;;d=p.dirname(d)){const t=p.join(d,'.claude','hooks',n);`,
  `if(f.existsSync(t)&&f.existsSync(p.join(d,'.git'))&&!t.split(p.sep).includes('node_modules')`,
  `&&(!process.getuid||f.statSync(t).uid===process.getuid()&&(s=>s.isDirectory()&&s.uid===process.getuid())(f.lstatSync(p.dirname(t))))){r=d;h=t;break}if(p.dirname(d)===d)break}`,
  `if(!h){console.error('钩子 '+n.slice(0,-4)+' 没跑：CLAUDE_PROJECT_DIR 指的 '+v+' 里没有 .claude/hooks/'+n+'，'+(c?'当前目录 '+c+`,
  `' 往上各级也没有能认的项目根（要同时有这道钩子与 .git、路径里没有 node_modules、Mac/Linux 上钩子文件与 .claude/hooks 目录都归当前用户且目录不是软链）'`,
  `:'当前目录取不到（'+w+'），没法往上找')+'。');`,
  `process.exitCode=1}}`,
  `if(h){h=p.resolve(h);const u=typeof M.runMain==='function'?'':require('url').pathToFileURL(h).href;`,
  `process.env.CLAUDE_PROJECT_DIR=r;process.argv.length=1;process.argv.push(h);process.execArgv.length=0;`,
  `delete process._eval;queueMicrotask(()=>{for(const g of ['require','module','exports','__filename','__dirname'])delete globalThis[g];`,
  `for(const m of b){const d=Object.getOwnPropertyDescriptor(globalThis,m);if(d&&d.set&&d.set.name==='setReal')delete globalThis[m]}`,
  `u?import(u):M.runMain(h)})}}`,
].join('');
const STRING_CMD_RE = /^node \.claude\/hooks\/([A-Za-z0-9_-]+)\.mjs$/;

function die(msg) {
  process.stderr.write(`hook-form: ${msg}\n`);
  process.exit(2);
}

// 认形态：返回 { form, name }，不是框架 hook 条目返回 null。
function classify(h) {
  if (!h || typeof h !== 'object' || Array.isArray(h)) return null;
  if (h.command === 'node' && Array.isArray(h.args)) {
    const a = h.args;
    const shape = a.length === 1 || (a.length === 3 && a[0] === '-e' && typeof a[1] === 'string' && a[1].startsWith(BOOT_MARK));
    const m = shape ? EXEC_ARG_RE.exec(String(a[a.length - 1])) : null;
    if (m) return { form: 'exec', name: m[1] };
  }
  if (!('args' in h) && typeof h.command === 'string') {
    const m = STRING_CMD_RE.exec(h.command);
    if (m) return { form: 'string', name: m[1] };
  }
  return null;
}

function rebuild(h, form, name) {
  const out = { type: h.type ?? 'command' };
  if (form === 'exec') {
    out.command = 'node';
    out.args = ['-e', BOOT, EXEC_PREFIX + name + '.mjs'];
  } else {
    out.command = 'node .claude/hooks/' + name + '.mjs';
  }
  for (const [k, v] of Object.entries(h)) {
    if (k === 'type' || k === 'command' || k === 'args') continue;
    out[k] = v;
  }
  return out;
}

function* hookLists(data) {
  const hooks = data && data.hooks;
  if (!hooks || typeof hooks !== 'object') return;
  for (const groups of Object.values(hooks)) {
    if (!Array.isArray(groups)) continue;
    for (const g of groups) {
      if (g && Array.isArray(g.hooks)) yield g;
    }
  }
}

function check(data) {
  const forms = new Set();
  for (const g of hookLists(data)) {
    for (const h of g.hooks) {
      const c = classify(h);
      if (c) forms.add(c.form);
    }
  }
  if (forms.size === 0) return 'none';
  if (forms.size > 1) return 'mixed';
  return [...forms][0];
}

function convert(data, to) {
  let changed = 0;
  for (const g of hookLists(data)) {
    g.hooks = g.hooks.map((h) => {
      const c = classify(h);
      if (!c || c.form === to) return h;
      changed++;
      return rebuild(h, to, c.name);
    });
  }
  return changed;
}

function main(argv) {
  let to = null;
  let doCheck = false;
  let file = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') doCheck = true;
    else if (a === '--to') to = argv[++i];
    else if (a === '--file') file = argv[++i];
    else die(`未知参数：${a}（用法：--to exec|string [--file <settings.json>] 或 --check [--file <settings.json>]）`);
  }
  if (doCheck === (to !== null)) die('--to 与 --check 必须且只能给一个');
  if (to !== null && to !== 'exec' && to !== 'string') die(`--to 只认 exec 或 string，收到：${to}`);
  if (file === undefined) die('--file 后面缺路径');
  if (!file) file = path.join(process.env.CLAUDE_PROJECT_DIR || process.cwd(), '.claude', 'settings.json');

  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    die(`读不了 ${file}：${e.message}`);
  }

  if (doCheck) {
    const r = check(data);
    process.stdout.write(r + '\n');
    process.exit(r === 'mixed' ? 1 : 0);
  }

  const n = convert(data, to);
  if (n > 0) fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  process.stdout.write(`hook-form: --to ${to} converted=${n} file=${file}\n`);
}

main(process.argv.slice(2));
