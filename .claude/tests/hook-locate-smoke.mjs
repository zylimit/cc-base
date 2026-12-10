#!/usr/bin/env node
// risk: high
// hook-locate-smoke.mjs — #167 的 Windows 冒烟（docs/hook-locate-contract-2026-12.md「测试预算」第二轮 Windows 一条；审查 F4：Windows 上引导代码一次都没起过）。
// 纯 node、不靠 bash，哪台机器都能跑：node .claude/tests/hook-locate-smoke.mjs。CI 的 gate 两个 Windows 格跑它（gate.yml）；Mac / Linux 由 test-hook-locate.sh 管。
// 合成一个仓库形状的项目（.claude/hooks 与 settings.json 拷本仓的，profile.json 抄本仓那份、default 改 standard，.git 是空目录），照宿主的样子
//   按设置里 dangerous-pkill-guard 那条 exec form 注册起：${CLAUDE_PROJECT_DIR} 按纯字符串代入 command 与每个 args 元素，spawnSync 不经 shell，
//   环境里的 CLAUDE_PROJECT_DIR 与代入值相同，标准输入是一条宽匹配的 pkill。两次都该退出码 2：变量指对的项目；变量指空目录、当前目录在项目的 sub/dir。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import cp from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PK = JSON.stringify({ session_id: 't167', hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command: 'pkill -f node' } });
const env = { ...process.env };
for (const k of ['CCB_BASE_ROLE', 'CCB_CALLER_ACTOR', 'CCB_CALLER_RUNTIME_DIR']) delete env[k]; // CCB 工位角色会让钩子提前放行，与本题无关
const T = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hl167-')));
let pass = 0;
let fail = 0;
console.log('===== hook-locate-smoke =====');
console.log(`  ${process.platform} node ${process.version}；夹具目录（跑完即删）：${T}`);
try {
  const P = path.join(T, 'p');
  const E = path.join(T, 'empty');
  const C = path.join(P, '.claude');
  for (const d of [path.join(P, '.git'), path.join(P, 'sub', 'dir'), path.join(C, 'harness'), E]) fs.mkdirSync(d, { recursive: true });
  fs.cpSync(path.join(ROOT, '.claude', 'hooks'), path.join(C, 'hooks'), { recursive: true });
  fs.copyFileSync(path.join(ROOT, '.claude', 'settings.json'), path.join(C, 'settings.json'));
  const prof = JSON.parse(fs.readFileSync(path.join(ROOT, '.claude', 'harness', 'profile.json'), 'utf8'));
  prof.default = 'standard';
  fs.writeFileSync(path.join(C, 'harness', 'profile.json'), JSON.stringify(prof));
  const regs = [];
  for (const gs of Object.values(JSON.parse(fs.readFileSync(path.join(C, 'settings.json'), 'utf8')).hooks || {})) {
    for (const g of gs) {
      for (const h of g.hooks || []) {
        if (Array.isArray(h.args) && /\/\.claude\/hooks\/dangerous-pkill-guard\.mjs$/.test(String(h.args[h.args.length - 1]))) regs.push(h);
      }
    }
  }
  for (const [name, V, cwd] of [
    ['变量指对的项目、当前目录是项目根', P, P],
    ['变量指空目录、当前目录在项目的 sub/dir（桌面版从临时目录切进项目的样子）', E, path.join(P, 'sub', 'dir')],
  ]) {
    let got;
    if (regs.length !== 1) {
      got = `设置里 dangerous-pkill-guard 的 exec form 注册有 ${regs.length} 条，应恰好 1 条`;
    } else {
      const h = regs[0];
      const s = (x) => String(x).split('${CLAUDE_PROJECT_DIR}').join(V);
      const q = cp.spawnSync(s(h.command), h.args.map(s), { cwd, env: { ...env, CLAUDE_PROJECT_DIR: V }, input: PK, timeout: 60000 });
      got = q.error ? `没起来：${q.error.message}` : `退出码 ${q.status}`;
      if (got !== '退出码 2') {
        for (const l of String(q.stderr || '').split(/\r?\n/).filter((x) => x.trim()).slice(0, 5)) got += `\n         stderr| ${l}`;
      }
    }
    const ok = got === '退出码 2';
    if (ok) pass++;
    else fail++;
    console.log(`  [${ok ? 'PASS' : 'FAIL'}] ${name}：按注册起 dangerous-pkill-guard、喂宽匹配的 pkill，护栏拦下`);
    console.log(`         EXPECT 退出码 2\n         GOT    ${got}`);
  }
} finally {
  fs.rmSync(T, { recursive: true, force: true, maxRetries: 3 });
}
console.log(`==== hook-locate-smoke：PASS=${pass} FAIL=${fail} ====`);
process.exitCode = fail ? 1 : 0;
