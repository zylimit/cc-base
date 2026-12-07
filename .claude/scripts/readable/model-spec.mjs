// model-spec.mjs —— 文档模型里需求规格那一份的几样派生：一块文字去掉行内记号之后显示出来的字、头一句、截字，每块所在的章号，带编号的块的编号。
// 为什么单放一份：这几样出页面的（render/spec-inline.mjs、render/spec-figures.mjs）、取事实的（sources/tests-scan.mjs、sources/biz-guide.mjs）、
// 需求关联（links-req.mjs）与它的待办（notes-links.mjs）都要用，而架构稿 §3 不许 links 引 render、render 引 sources——放在文档模型这一层，
// 各层都能引，口径只有这一份（2026-12-07 第五期 Task 5.5 从 render/spec-inline.mjs、render/spec-figures.mjs 原样挪来 lex、plain、cut）。
// 核对器照同一条规矩另写了一份行内记号的读法（check-read.mjs 的 plainMarks）：出页面的代码吞了字，核对器才看得出来，所以它不引这里。
// 本文件不依赖任何别的模块。

export const REQ_FP_LEN = 8; // 第五期需求关联契约 A 节：reqLinks 的 fp 是挂上去时那一块指纹的前 8 位

// ———— 行内记号（第二期契约 docs/readable-spec/phase2-spec-contract.md C 节）————
// 规矩：`等宽` 是 N 个反引号起、到下一串恰好 N 个反引号止，中间原样、不再认别的记号；收不了尾的反引号照字面。
// **粗体** 与 ~~删除线~~ 在等宽之外从左往右配：后面紧跟非空白的能起；前面紧跟非空白、与起的之间隔着东西的能收；
// 收的时候夹在中间还没配上的起记号作废、照字面显示——配出来的标签总是规规矩矩地嵌套。
const MARKS = new Set(['**', '~~']);
const WS = /\s/;

// 切成 {t:'text',s,at} / {t:'code',s,at} / {t:'mark',m,at}；配上的记号带 pair（'open' / 'close'）与 mate（另一半的下标）。
// at 是这一段在原文里的起点（码元下标）：判记号前后是不是空白看原文，不看切出来的段；流程链图插在原文的哪个位置也按它算。
export function lex(s) {
  const out = [];
  let buf = '', bufAt = 0, i = 0;
  const flush = () => { if (buf) out.push({ t: 'text', s: buf, at: bufAt }); buf = ''; };
  const put = (t) => { if (!buf) bufAt = i; buf += t; };
  while (i < s.length) {
    if (s[i] === '`') {
      let n = 1;
      while (s[i + n] === '`') n++;
      let j = i + n, end = -1;
      while (j < s.length) {
        if (s[j] !== '`') { j++; continue; }
        let k = 1;
        while (s[j + k] === '`') k++;
        if (k === n) { end = j; break; }
        j += k;
      }
      if (end < 0) { put(s.slice(i, i + n)); i += n; continue; }
      flush();
      out.push({ t: 'code', s: s.slice(i + n, end), at: i });
      i = end + n;
      continue;
    }
    const two = s.slice(i, i + 2);
    if (MARKS.has(two)) { flush(); out.push({ t: 'mark', m: two, at: i }); i += 2; continue; }
    put(s[i]);
    i++;
  }
  flush();
  const open = [];
  out.forEach((tk, k) => {
    if (tk.t !== 'mark') return;
    const prev = s[tk.at - 1], next = s[tk.at + 2];
    const o = open.map((x) => out[x].m).lastIndexOf(tk.m);
    if (o >= 0 && prev !== undefined && !WS.test(prev) && open[o] !== k - 1) {
      Object.assign(out[open[o]], { pair: 'open', mate: k });
      Object.assign(tk, { pair: 'close', mate: open[o] });
      open.length = o;
      return;
    }
    if (next !== undefined && !WS.test(next)) open.push(k);
  });
  return out;
}

// 页面上显示出来的纯文字（配上的记号不显示），给章名、步骤图的方框、引用的标题与需求关联的标签用。
export const shown = (t) => (t.t === 'mark' ? (t.pair ? '' : t.m) : t.s);
export const plain = (s) => lex(s).map(shown).join('');

// 头一句：到第一个 。！？!?（连它）或换行为止（第五期契约里「头一句」的同一个口径）。
// notEnd 可选：notEnd(i) 为真的，码元下标 i 上那个 。！？!? 或换行不当句末，接着往后找；不传就停在第一个上。
// 为什么要它：口令里常带 !、?，句末停在那里就把口令切成两截，截剩的半截隐去的规则认不出、原样上了页面——
// 需求关联的标签拿它躲开要隐去的段（links-req.mjs，段的认法在 sensitive.mjs，这里只问哪个位置不能当句末，不引那边）。
export function headSentence(s, notEnd) {
  const re = /[\n。！？!?]/gu;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (notEnd && notEnd(m.index)) continue;
    return s.slice(0, m[0] === '\n' ? m.index : m.index + m[0].length); // 换行不进头一句，句号叹号问号连它
  }
  return s;
}
// 截到 n 个字（按码点，不切出半个代理对），截了的末尾加「…」。
export const cut = (s, n) => { const cs = Array.from(s); return cs.length > n ? `${cs.slice(0, n).join('')}…` : s; };

// ———— 分章与编号 ————
// 每一块所在的章号，下标同 blocks：同人读版需求规格的分章（render/spec.mjs 的 chapters()），一个二级标题起一章、从 1 数，
// 第一个二级标题之前的前言是第 0 章。业务入门找「规则与例外」那一章（sources/biz-guide.mjs）、需求关联报每条在哪一章（links-req.mjs）都用这一份。
export function chapterNos(blocks) {
  let no = 0;
  return blocks.map((b) => (b.kind === 'heading' && b.level === 2 ? ++no : no));
}

// 带编号的块的编号：锚点 req:<编号>，同一个编号再出现时接的 ~<数字> 去掉（第二期契约 B 节）；别的锚点交回 null。
// 测试设计的需求表（sources/tests-scan.mjs）与需求关联的标签、「测试设计里几个测试文件提到它」都按它比。
export const reqIdOf = (anchor) => (anchor.startsWith('req:') ? anchor.slice(4).replace(/~\d+$/, '') : null);
