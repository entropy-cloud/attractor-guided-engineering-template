/**
 * xdsl-loader.mjs — 基于 xdef 模型的 xdsl(XML) 加载器（mjs 原型，xdef 实用子集）。
 *
 * 配合 ./xml-loose.mjs 使用：loose 解析 → 按 xdef 定义装配为 JS 对象。
 *
 * 支持的 xdef 子集（以 state-machine.xdef 为验收基准）：
 *  - 元素定义：内联（如 <var xdef:name="...">）、具名 define（xdef:define xdef:name）+ xdef:ref 引用（含递归）
 *  - 属性类型：'string' / '!boolean=false' / 'var-name' / '#any' / 'csv-set' / 'std-data-type' 等
 *      '!' 前缀 = 必填；'=default' = 默认值；'@attr:x' = 默认取同节点属性 x 的值
 *  - 值语法子元素：文本为类型说明的元素（<when>xpl-predicate</when>、<entry>csv-set</entry>、<meta>xjson-map</meta>）
 *      csv-set → string[]；xjson-map → JSON.parse（失败回退原串）；xpl/xpl-* → 字符串原样保留
 *  - xdef:unique-attr 兄弟唯一性校验；未知属性/子元素保留并在 warnings 报告
 *
 * CLI:
 *   node xdsl-loader.mjs load <xdefFile> <xmlFile> [--json out]
 *
 * 零依赖，Node >= 18。
 */

import { parseXmlLoose } from './xml-loose.mjs';

// ---------------- xdef 模型解析 ----------------

const XDEF_NS = 'xdef';
const IGNORED_ATTR_PREFIX = ['x:', 'xmlns', 'xdef:'];

const TYPE_SPECS = new Set([
  'string', 'boolean', 'csv-set', 'xpl', 'xpl-predicate', 'xpl-fn', 'xjson-map',
  'var-name', 'std-data-type', 'generic-type', '#any', 'csv',
]);

function isIgnoredAttr(name) {
  return IGNORED_ATTR_PREFIX.some((p) => name.startsWith(p));
}

/** 解析属性定义串，如 '!boolean=false' / '@attr:event' / 'var-name' */
export function parseAttrSpec(spec) {
  let s = spec;
  const def = { mandatory: false, type: 'string', default: undefined };
  if (s.startsWith('!')) {
    def.mandatory = true;
    s = s.slice(1);
  }
  if (s.startsWith('@attr:')) {
    def.type = 'attr-ref';
    def.default = { fromAttr: s.slice(6) };
    return def;
  }
  const eq = s.indexOf('=');
  if (eq >= 0) {
    const rawDefault = s.slice(eq + 1);
    if (rawDefault.startsWith('@attr:')) {
      def.type = s.slice(0, eq) || 'string';
      def.default = { fromAttr: rawDefault.slice(6) };
      return def;
    }
    def.default = coerceScalar(rawDefault);
    s = s.slice(0, eq);
  }
  def.type = s || 'string';
  return def;
}

function coerceScalar(v) {
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v !== '' && !Number.isNaN(Number(v))) return Number(v);
  return v;
}

function isValueSpec(text) {
  if (!text) return false;
  const t = text.trim();
  if (TYPE_SPECS.has(t)) return true;
  return /^(xpl|csv|list|map|string|int|boolean)/.test(t) && !t.includes('<') && t.split(/\s+/).length <= 3;
}

function collectAttrs(el) {
  const out = {};
  for (const [n, v] of el.attrs) {
    if (isIgnoredAttr(n)) continue;
    out[n] = parseAttrSpec(v);
  }
  return out;
}

function buildDef(el, defines, defName) {
  const def = {
    name: defName ?? el.tag,
    attrs: collectAttrs(el),
    uniqueAttr: el.attr('xdef:unique-attr') ?? undefined,
    ref: el.attr('xdef:ref') ?? undefined,
    children: [], // { name, def } 结构子元素
    valueSpec: null, // 值语法（文本类型说明）
  };
  if (def.ref) {
    // 纯引用节点（如 <state xdef:ref="StateModel"/>）
    return def;
  }
  const elementChildren = el.elements();
  if (elementChildren.length === 0) {
    const text = el.texts().trim();
    if (text && isValueSpec(text)) def.valueSpec = text;
    return def;
  }
  for (const child of elementChildren) {
    if (child.tag === `${XDEF_NS}:define`) {
      const name = child.attr('xdef:name');
      if (name) defines.set(name, buildDef(child, defines, name));
      continue;
    }
    if (child.tag.startsWith(`${XDEF_NS}:`)) continue;
    const ref = child.attr('xdef:ref');
    if (ref) {
      def.children.push({ name: child.tag, def: { name: child.tag, ref, uniqueAttr: child.attr('xdef:unique-attr') } });
      continue;
    }
    def.children.push({ name: child.tag, def: buildDef(child, defines) });
  }
  return def;
}

/** 从 xdef 文本构建模型：{ rootTag, rootDef, defines } */
export function loadXdefModel(text) {
  const root = parseXmlLoose(text);
  const defines = new Map();
  const rootDef = buildDef(root, defines, root.tag);
  return { rootTag: root.tag, rootDef, defines };
}

// ---------------- xdsl 装载 ----------------

class LoadErrors {
  constructor() { this.errors = []; this.warnings = []; }
  error(path, msg) { this.errors.push(`${path}: ${msg}`); }
  warn(path, msg) { this.warnings.push(`${path}: ${msg}`); }
}

function resolveDef(def, defines) {
  const resolved = def?.ref ? defines.get(def.ref) : def;
  if (resolved && def?.ref) {
    // 引用点上的 xdef:unique-attr 覆盖 define 本体（如 <state xdef:ref="StateModel" xdef:unique-attr="id">）
    return { ...resolved, uniqueAttr: def.uniqueAttr ?? resolved.uniqueAttr };
  }
  return resolved;
}

function coerceValue(spec, raw, path, report) {
  const t = spec.split(/\s+/)[0];
  if (t === 'csv-set' || t === 'csv') {
    return raw.split(',').map((s) => s.trim()).filter(Boolean);
  }
  if (t === 'boolean') {
    if (raw === 'true' || raw === 'false') return raw === 'true';
    report.error(path, `expected boolean, got "${raw}"`);
    return raw;
  }
  if (t === 'xjson-map') {
    try { return JSON.parse(raw); } catch { report.warn(path, 'xjson-map is not valid JSON, keeping raw string'); return raw; }
  }
  // xpl / xpl-predicate / xpl-fn / string / #any …：保留原串
  return raw;
}

function loadNode(node, def, defines, path, report) {
  const d = resolveDef(def, defines);
  if (!d) {
    report.warn(path, `no xdef definition for <${node.tag}>, loading loosely`);
    return loadLoose(node, path);
  }
  const data = {};
  // attributes
  for (const [name, v] of node.attrs) {
    const spec = d.attrs[name];
    if (!spec) {
      report.warn(`${path}@${name}`, `unknown attribute (kept as string)`);
      data[name] = v;
      continue;
    }
    data[name] = coerceValue(spec.type, v, `${path}@${name}`, report);
  }
  for (const [name, spec] of Object.entries(d.attrs)) {
    if (data[name] !== undefined) continue;
    if (spec.default !== undefined && !(spec.default && typeof spec.default === 'object' && spec.default.fromAttr)) {
      data[name] = spec.default;
    } else if (spec.default?.fromAttr) {
      data[name] = node.attr(spec.default.fromAttr); // 如 id 默认取 event
    } else if (spec.mandatory) {
      report.error(`${path}@${name}`, `missing mandatory attribute`);
    }
  }
  // unique-attr 校验在父层做，这里记录 key
  const children = node.elements();
  const seen = new Map(); // childName -> values[]
  for (const c of children) {
    const entry = d.children.find((x) => x.name === c.tag);
    const cpath = `${path}/${c.tag}`;
    if (!entry) {
      report.warn(cpath, `unknown child element <${c.tag}> (kept loosely)`);
      (seen.get(c.tag) ?? seen.set(c.tag, []).get(c.tag)).push(loadLoose(c, cpath));
      continue;
    }
    const cd = resolveDef(entry.def, defines);
    let value;
    if (!cd && entry.def.ref && !defines.get(entry.def.ref)) {
      report.error(cpath, `unresolved xdef:ref "${entry.def.ref}"`);
      value = loadLoose(c, cpath);
    } else if (cd && !cd.children.length && !Object.keys(cd.attrs).length && cd.valueSpec) {
      // 值语法子元素：<when>xpl-predicate</when>
      value = coerceValue(cd.valueSpec, c.texts().trim(), cpath, report);
    } else {
      value = loadNode(c, cd, defines, cpath, report);
      if (cd.uniqueAttr) {
        const key = value[cd.uniqueAttr];
        if (key === undefined) report.error(cpath, `missing unique key @${cd.uniqueAttr}`);
      }
    }
    if (!seen.has(c.tag)) seen.set(c.tag, []);
    seen.get(c.tag).push(value);
  }
  // 唯一性校验（兄弟之间）
  for (const [childName, values] of seen) {
    const entry = d.children.find((x) => x.name === childName);
    const cd = entry ? resolveDef(entry.def, defines) : null;
    if (cd?.uniqueAttr) {
      const keys = values.map((v) => v?.[cd.uniqueAttr]);
      const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
      for (const k of new Set(dup)) report.error(`${path}/${childName}`, `duplicate ${cd.uniqueAttr}="${k}" (xdef:unique-attr)`);
      data[childName] = Object.fromEntries(values.map((v) => [v?.[cd.uniqueAttr], v])); // 按 unique key 建索引
    } else {
      data[childName] = values.length === 1 ? values[0] : values;
    }
  }
  return data;
}

function loadLoose(node, path) {
  const data = {};
  for (const [n, v] of node.attrs) data[n] = v;
  const els = node.elements();
  if (els.length) {
    for (const c of els) {
      const v = loadLoose(c, `${path}/${c.tag}`);
      data[c.tag] = data[c.tag] ? [].concat(data[c.tag], v) : v;
    }
  } else {
    const t = node.texts().trim();
    if (t) data._text = t;
  }
  return data;
}

/** 主入口：xdef 文本 + xdsl 文本 → { data, report } */
export function loadXdsl(xdefText, xmlText) {
  const model = loadXdefModel(xdefText);
  const root = parseXmlLoose(xmlText);
  const report = new LoadErrors();
  if (root.tag !== model.rootTag) {
    report.error('/', `root element <${root.tag}> does not match xdef root <${model.rootTag}>`);
  }
  const data = loadNode(root, model.rootDef, model.defines, '/', report);
  return { data, report, model };
}

// ---------------- CLI ----------------
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const [cmd, xdefFile, xmlFile] = args;
  const { readFile, writeFile } = await import('fs/promises');
  if (cmd !== 'load' || !xdefFile || !xmlFile) {
    console.error('用法: node xdsl-loader.mjs load <xdefFile> <xmlFile> [--json out]');
    process.exit(2);
  }
  const xdef = await readFile(xdefFile, 'utf8');
  const xml = await readFile(xmlFile, 'utf8');
  const { data, report } = loadXdsl(xdef, xml);
  for (const w of report.warnings) console.error(`[warn] ${w}`);
  for (const e of report.errors) console.error(`[error] ${e}`);
  const json = JSON.stringify(data, null, 2);
  const outIdx = args.indexOf('--json');
  if (outIdx >= 0) {
    await writeFile(args[outIdx + 1], json + '\n', 'utf8');
    console.log(`written: ${args[outIdx + 1]}`);
  } else {
    process.stdout.write(json + '\n');
  }
  process.exit(report.errors.length ? 1 : 0);
}
