/**
 * xml-loose.mjs — 仿 nop XNodeParser loose 模式的 XML 宽松解析 + 规范化 + 格式化工具。
 *
 * 特性（对齐 nop XNodeParser loose 行为，见 TestXNodeParserLooseMode）：
 *  - 畸形节点修复：`<name='v'/>` 解析为 <name>v</name>
 *  - 属性值 / 文本中的 '<' 当普通字符（后跟非 name-start 时）
 *  - 未知实体 `&unknown;` 原样保留（输出时转义为 &amp;unknown;）
 *  - 文本中裸 `&`、`&&` 无需转义
 *  - 重复属性：保留最后一个，经 onDuplicate 回调报告（默认 stderr 警告）
 *  - 支持 XML 声明、注释（保留）、CDATA、PI、DOCTYPE 跳过
 *
 * CLI:
 *   node xml-loose.mjs format  <file> [-i 2] [-o out] [--sort-attrs]   # 解析+规范化+格式化
 *   node xml-loose.mjs check   <file>                                  # 仅解析验证，exit 0/1
 *
 * 零依赖，Node >= 18。
 */

const STDERR_WARN = (msg) => process.stderr.write(`[xml-loose] ${msg}\n`);

class XmlLooseError extends Error {
  constructor(message, line) {
    super(`XML parse error${line ? ` (line ${line})` : ''}: ${message}`);
    this.name = 'XmlLooseError';
  }
}

/** 解析后的节点。attrs 为有序数组 [name, value]；children 混合节点与文本段。 */
export class XNode {
  constructor(tag, attrs = [], parent = null) {
    this.tag = tag;
    this.attrs = attrs; // Array<[name, value]>
    this.parent = parent;
    this.children = []; // XNode | { text } | { cdata } | { comment }
    this.line = null;
  }
  attr(name) {
    const hit = this.attrs.find(([n]) => n === name);
    return hit ? hit[1] : undefined;
  }
  /** 元素子节点（跳过文本/注释） */
  elements(tag) {
    return this.children.filter((c) => c instanceof XNode && (!tag || c.tag === tag));
  }
  texts() {
    return this.children
      .filter((c) => c.text !== undefined)
      .map((c) => c.text)
      .join('');
  }
}

const NAME_START = /[A-Za-z_:]/;
const NAME_CHAR = /[A-Za-z0-9_:.\-]/;

export function parseXmlLoose(text, { loose = true, onDuplicate = STDERR_WARN } = {}) {
  let pos = 0;
  let line = 1;
  const bump = (str, to) => {
    for (let i = pos; i < to; i++) if (str[i] === '\n') line++;
    pos = to;
  };
  const err = (msg) => {
    throw new XmlLooseError(msg, line);
  };

  function decode(s) {
    return s.replace(/&(#[0-9]+|#x[0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);/g, (m, name) => {
      if (name[0] === '#') {
        const code =
          name[1] === 'x' || name[1] === 'X'
            ? parseInt(name.slice(2), 16)
            : parseInt(name.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : m;
      }
      switch (name) {
        case 'amp':
          return '&';
        case 'lt':
          return '<';
        case 'gt':
          return '>';
        case 'quot':
          return '"';
        case 'apos':
          return "'";
        default:
          if (loose) return m; // 未知实体原样保留（nop 行为）
          err(`unknown entity &${name};`);
      }
    });
  }

  function decodeAttr(s) {
    // 属性值：未知实体原样保留（输出时再转义），已知实体解码
    return decode(s);
  }

  function skipMisc() {
    for (;;) {
      if (text.startsWith('<?', pos)) {
        const end = text.indexOf('?>', pos);
        if (end < 0) err('unterminated processing instruction');
        bump(text, end + 2);
      } else if (text.startsWith('<!--', pos)) {
        const end = text.indexOf('-->', pos);
        if (end < 0) err('unterminated comment');
        bump(text, end + 3);
      } else if (text.startsWith('<![CDATA[', pos)) {
        return; // handled by caller
      } else if (text.startsWith('<!DOCTYPE', pos) || text.startsWith('<!doctype', pos)) {
        const end = text.indexOf('>', pos);
        if (end < 0) err('unterminated DOCTYPE');
        bump(text, end + 1);
      } else {
        return;
      }
    }
  }

  function readName() {
    if (pos >= text.length || !NAME_START.test(text[pos])) return null;
    let end = pos + 1;
    while (end < text.length && NAME_CHAR.test(text[end])) end++;
    const name = text.slice(pos, end);
    bump(text, end);
    return name;
  }

  function skipBlank() {
    while (pos < text.length && /\s/.test(text[pos])) bump(text, pos + 1);
  }

  function readAttrValue() {
    // loose: 属性值内的 '<' 当普通字符（nop 行为）
    skipBlank();
    const q = text[pos];
    if (q !== '"' && q !== "'") {
      if (loose) {
        // 无引号容错：读到空白或 '>' 或 '/>'
        let end = pos;
        while (end < text.length && !/[\s>]/.test(text[end])) end++;
        const v = decodeAttr(text.slice(pos, end));
        bump(text, end);
        return v;
      }
      err(`attribute value not quoted near "${text.slice(pos, pos + 20)}"`);
    }
    const end = text.indexOf(q, pos + 1);
    if (end < 0) err('unterminated attribute value');
    const v = decodeAttr(text.slice(pos + 1, end));
    bump(text, end + 1);
    return v;
  }

  function parseNode(parent) {
    // 调用时 pos 位于 '<' 之后，即名字起点
    let name = readName();
    if (name === null) {
      // loose 畸形节点：'<name='value'/>'
      if (loose && text[pos] === '=') {
        pos++; // consume '='
        skipBlank();
        const q = text[pos];
        let value = '';
        if (q === '"' || q === "'") {
          const end = text.indexOf(q, pos + 1);
          if (end < 0) err('unterminated loose node value');
          value = decodeAttr(text.slice(pos + 1, end));
          bump(text, end + 1);
        } else {
          err('malformed loose node');
        }
        const node = new XNode(name ?? '', [], parent);
        node.line = line;
        node.children.push({ text: value });
        return node;
      }
      err(`invalid tag name near "${text.slice(pos, pos + 20)}"`);
    }
    const node = new XNode(name, [], parent);
    node.line = line;

    // attributes
    for (;;) {
      skipBlank();
      if (pos >= text.length) err(`unexpected EOF in <${name}>`);
      if (text.startsWith('/>', pos)) {
        bump(text, pos + 2);
        return node;
      }
      if (text[pos] === '>') {
        bump(text, pos + 1);
        break;
      }
      const attrName = readName();
      if (attrName === null) {
        // nop loose：`<return='3'/>` 这种 AI 畸形节点 → <return>3</return>
        if (loose && text[pos] === '=') {
          pos++;
          const q = text[pos];
          if (q !== '"' && q !== "'")
            err(`malformed loose node <${name}=${text.slice(pos, pos + 10)}…>`);
          const end = text.indexOf(q, pos + 1);
          if (end < 0) err('unterminated loose node value');
          const value = decodeAttr(text.slice(pos + 1, end));
          bump(text, end + 1);
          skipBlank();
          if (!text.startsWith('/>', pos)) err(`malformed loose node <${name}=…> must self-close`);
          bump(text, pos + 2);
          node.children.push({ text: value });
          return node;
        }
        err(`invalid attribute name in <${name}> near "${text.slice(pos, pos + 20)}"`);
      }
      skipBlank();
      let value = '';
      if (text[pos] === '=') {
        pos++;
        value = readAttrValue();
      }
      const dup = node.attrs.find(([n]) => n === attrName);
      if (dup) {
        if (loose) onDuplicate(`duplicate attribute @${attrName} in <${name}>, keeping last`);
        else err(`duplicate attribute @${attrName} in <${name}>`);
        dup[1] = value;
      } else {
        node.attrs.push([attrName, value]);
      }
    }

    // content until closing tag
    for (;;) {
      if (pos >= text.length) err(`missing closing tag </${name}>`);
      if (text.startsWith('</', pos)) {
        const closeEnd = text.indexOf('>', pos);
        if (closeEnd < 0) err('unterminated closing tag');
        const closeName = text.slice(pos + 2, closeEnd).trim();
        if (closeName !== name) err(`mismatched closing tag </${closeName}> for <${name}>`);
        bump(text, closeEnd + 1);
        return node;
      }
      skipMisc();
      if (text.startsWith('<![CDATA[', pos)) {
        const end = text.indexOf(']]>', pos);
        if (end < 0) err('unterminated CDATA');
        node.children.push({ cdata: text.slice(pos + 9, end) });
        bump(text, end + 3);
        continue;
      }
      if (text[pos] === '<') {
        const peek = text[pos + 1];
        if (peek === '/' || peek === '!' || peek === '?') {
          continue; // skipMisc 已处理 ! 与 ?；'/' 交由上分支
        }
        if (!loose && !NAME_START.test(peek ?? '')) err(`unexpected '<' in content of <${name}>`);
        if (loose && !NAME_START.test(peek ?? '')) {
          // loose: '<' 后非 name-start → 当文本（nop 行为）
          const nextLt = text.indexOf('<', pos + 1);
          const stop = nextLt < 0 ? text.length : nextLt;
          node.children.push({ text: decode(text.slice(pos, stop)) });
          bump(text, stop);
          continue;
        }
        bump(text, pos + 1);
        node.children.push(parseNode(node));
        continue;
      }
      // 文本段：读到下一个 '<'；loose 下裸 '&' 原样保留
      const lt = text.indexOf('<', pos);
      const stop = lt < 0 ? text.length : lt;
      if (stop > pos) {
        node.children.push({ text: decode(text.slice(pos, stop)) });
        bump(text, stop);
      }
    }
  }

  // root loop
  const roots = [];
  for (;;) {
    for (;;) {
      const before = pos;
      skipBlank();
      skipMisc();
      if (pos === before) break;
    }
    if (pos >= text.length) break;
    if (text[pos] !== '<')
      err(`unexpected content before root element near "${text.slice(pos, pos + 20)}"`);
    bump(text, pos + 1);
    roots.push(parseNode(null));
    skipBlank();
  }
  if (roots.length === 0) err('no root element found');
  if (roots.length > 1 && !loose) err('multiple root elements');
  const root = roots[0];
  root.extraRoots = roots.slice(1);
  return root;
}

/** 转义文本内容中的 XML 特殊字符（保留未知实体与已转义序列） */
function escapeText(s) {
  return s
    .replace(/&(?!(#[0-9]+|#x[0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(s) {
  return escapeText(s).replace(/"/g, '&quot;');
}

const isBlankText = (s) => !s || !s.trim();

/** 格式化：规范化缩进、属性两空格对齐、合并空白文本、保留注释与 CDATA。 */
export function formatXml(root, { indent = 2, sortAttrs = false, selfCloseSpace = false } = {}) {
  const pad = (d) => ' '.repeat(indent * d);

  function renderChildren(node, depth) {
    const out = [];
    const elementChildren = node.children.filter((c) => c instanceof XNode);
    const hasText = node.children.some((c) => c.text !== undefined && !isBlankText(c.text));
    const onlyText =
      !elementChildren.length &&
      node.children.every((c) => c.text !== undefined || isBlankText(c.text ?? ''));
    if (onlyText && hasText) {
      const text = node.children
        .map((c) => (c.text !== undefined ? c.text : ''))
        .join('')
        .trim()
        .replace(/\s+/g, ' ');
      out.push(pad(depth) + openTag(node, depth) + escapeText(text) + `</${node.tag}>`);
      return out;
    }
    out.push(pad(depth) + openTag(node, depth));
    for (const c of node.children) {
      if (c instanceof XNode) {
        out.push(...renderChildren(c, depth + 1));
      } else if (c.comment !== undefined) {
        for (const l of String(c.comment).split('\n'))
          out.push(`${pad(depth + 1)}<!-- ${l.trim()} -->`.trimEnd());
      } else if (c.cdata !== undefined) {
        out.push(`${pad(depth + 1)}<![CDATA[${c.cdata}]]>`);
      } else if (c.text !== undefined && !isBlankText(c.text)) {
        out.push(pad(depth + 1) + escapeText(c.text.trim().replace(/\s+/g, ' ')));
      }
    }
    out.push(`${pad(depth)}</${node.tag}>`);
    return out;
  }

  function openTag(node) {
    let attrs = node.attrs.map(([n, v]) => `${n}="${escapeAttr(v)}"`);
    if (sortAttrs) attrs = [...attrs].sort();
    const attrsStr = attrs.length ? ' ' + attrs.join(' ') : '';
    if (!node.children.length) return `<${node.tag}${attrsStr}${selfCloseSpace ? ' ' : ''}/>`;
    return `<${node.tag}${attrsStr}>`;
  }

  return renderChildren(root, 0).join('\n') + '\n';
}

/** 便捷封装：解析 + 格式化（规范化） */
export function normalizeXml(text, opts = {}) {
  const root = parseXmlLoose(text, opts);
  return { root, formatted: formatXml(root, opts) };
}

// ---------------- CLI ----------------
import { pathToFileURL } from 'node:url';
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const cmd = args[0];
  const file = args[1];
  const getFlag = (name, def) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : def;
  };
  const { readFile, writeFile } = await import('fs/promises');
  if (!file || !['format', 'check'].includes(cmd)) {
    console.error(
      '用法: node xml-loose.mjs {format|check} <file> [-i indent] [-o out] [--sort-attrs]',
    );
    process.exit(2);
  }
  try {
    const text = await readFile(file, 'utf8');
    const root = parseXmlLoose(text);
    if (cmd === 'check') {
      console.log(
        `OK <${root.tag}> attrs=${root.attrs.length} children=${root.children.length}${root.extraRoots.length ? ` (+${root.extraRoots.length} extra roots)` : ''}`,
      );
      process.exit(0);
    }
    const out = formatXml(root, {
      indent: Number(getFlag('-i', 2)),
      sortAttrs: args.includes('--sort-attrs'),
      selfCloseSpace: args.includes('--self-close-space'),
    });
    const outFile = getFlag('-o', null);
    if (outFile) {
      await writeFile(outFile, out, 'utf8');
      console.log(`written: ${outFile}`);
    } else {
      process.stdout.write(out);
    }
  } catch (e) {
    console.error(`[xml-loose] ${e.message}`);
    process.exit(1);
  }
}
