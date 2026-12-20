/**
 * xlang-expr-parser.mjs — XLang/JS 表达式子集的递归下降解析器（AGE 工具链的 XLang 表达式语义分析底座）。
 *
 * 支持（覆盖状态机守卫/动作所需的 XLang 子集）：
 *   运算符：|| && ! == != === !== < > <= > + - * / %
 *   字面量：字符串（'..'/".."）、整数/小数、true/false/null
 *   标识符、成员访问 a.b、方法调用 a.b(x)、下标 a[i]、括号、函数调用 f(x)
 *   语句序列：expr / 赋值 lvalue = expr，以 ; 或换行分隔（xpl 动作体）
 *
 * 产出 AST 节点：{type:'num'|'str'|'bool'|'null'|'ident'|'member'|'call'|'index'|
 *                 'unary'|'binary'|'assign'|'program'|'block'}
 * 每个 AST 节点带 pos/line（错误定位）。
 *
 * API:
 *   parseExpression(text) -> AST（单表达式，尾部多余输入报错）
 *   parseProgram(text)    -> {type:'program', body:[stmt]}
 */

const KEYWORD_STOP = new Set(['true', 'false', 'null']);

class ParseError extends Error {
  constructor(msg, line) {
    super(`parse error${line ? ` (line ${line})` : ''}: ${msg}`);
    this.name = 'ExprParseError';
  }
}

export function parseExpression(text) {
  const p = new Parser(text);
  const node = p.parseExpr();
  p.skipSep();
  if (!p.atEnd()) p.err(`unexpected trailing input near "${p.rest(20)}"`);
  return node;
}

export function parseProgram(text) {
  const p = new Parser(text);
  const body = [];
  p.skipSep();
  while (!p.atEnd()) {
    body.push(p.parseStatement());
    p.skipSep();
  }
  return { type: 'program', body };
}

class Parser {
  constructor(text) {
    this.s = text;
    this.i = 0;
    this.line = 1;
  }
  atEnd() {
    return (this.skipWs(), this.i >= this.s.length);
  }
  rest(n) {
    return this.s.slice(this.i, this.i + n);
  }
  err(msg) {
    throw new ParseError(msg, this.line);
  }
  bump(ch) {
    for (let k = 0; k < ch.length; k++) if (this.s[this.i + k] === '\n') this.line++;
    this.i += ch.length;
  }
  peek(lit) {
    return this.s.startsWith(lit, this.i);
  }
  skipWs() {
    while (this.i < this.s.length) {
      const c = this.s[this.i];
      if (c === '\n') {
        this.line++;
        this.i++;
      } else if (/\s/.test(c)) this.i++;
      else if (this.s.startsWith('//', this.i)) {
        const end = this.s.indexOf('\n', this.i);
        this.i = end < 0 ? this.s.length : end;
      } else break;
    }
  }
  skipSep() {
    for (;;) {
      this.skipWs();
      if (this.s[this.i] === ';') {
        this.bump(';');
        continue;
      }
      return;
    }
  }
  tryOp(...ops) {
    this.skipWs();
    for (const op of ops) {
      if (this.peek(op)) {
        this.bump(op);
        return op;
      }
    }
    return null;
  }
  expect(lit) {
    this.skipWs();
    if (!this.peek(lit)) this.err(`expected "${lit}" near "${this.rest(20)}"`);
    this.bump(lit);
  }

  parseStatement() {
    this.skipWs();
    if (this.peek('return')) {
      this.bump('return');
      this.skipWs();
      const atEnd = this.atEnd() || this.peek(';') || this.peek('\n') || this.peek('}');
      const value = atEnd ? null : this.parseExpr();
      return { type: 'return', value, line: this.line };
    }
    const save = this.i;
    // 赋值探测：ident(.ident)* =（排除 ==）
    const m =
      /^\s*([A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*(\.[A-Za-z_][A-Za-z0-9_]*)*)\s*=(?!=)/.exec(
        this.s.slice(this.i),
      );
    if (m) {
      const target = m[1];
      this.bump(m[0]);
      const value = this.parseExpr();
      return { type: 'assign', target, value, line: this.line };
    }
    this.i = save;
    return this.parseExpr();
  }

  parseExpr() {
    return this.parseOr();
  }
  parseOr() {
    let left = this.parseAnd();
    for (;;) {
      this.skipWs();
      const op = this.tryOp('||', 'or');
      if (!op) return left;
      left = {
        type: 'binary',
        op: op === 'or' ? '||' : op,
        left,
        right: this.parseAnd(),
        line: this.line,
      };
    }
  }
  parseAnd() {
    let left = this.parseEq();
    for (;;) {
      this.skipWs();
      const op = this.tryOp('&&', 'and');
      if (!op) return left;
      left = {
        type: 'binary',
        op: op === 'and' ? '&&' : op,
        left,
        right: this.parseEq(),
        line: this.line,
      };
    }
  }
  parseEq() {
    let left = this.parseRel();
    for (;;) {
      this.skipWs();
      const op = this.tryOp('===', '!==', '==', '!=');
      if (!op) return left;
      left = { type: 'binary', op, left, right: this.parseRel(), line: this.line };
    }
  }
  parseRel() {
    let left = this.parseAdd();
    for (;;) {
      this.skipWs();
      const op = this.tryOp('<=', '>=', '<', '>');
      if (!op) return left;
      left = { type: 'binary', op, left, right: this.parseAdd(), line: this.line };
    }
  }
  parseAdd() {
    let left = this.parseMul();
    for (;;) {
      this.skipWs();
      const op = this.tryOp('+', '-');
      if (!op) return left;
      left = { type: 'binary', op, left, right: this.parseMul(), line: this.line };
    }
  }
  parseMul() {
    let left = this.parseUnary();
    for (;;) {
      this.skipWs();
      const op = this.tryOp('*', '/', '%');
      if (!op) return left;
      left = { type: 'binary', op, left, right: this.parseUnary(), line: this.line };
    }
  }
  parseUnary() {
    this.skipWs();
    const op = this.tryOp('!', '-', '+', 'not');
    if (op)
      return {
        type: 'unary',
        op: op === 'not' ? '!' : op,
        operand: this.parseUnary(),
        line: this.line,
      };
    return this.parsePostfix();
  }
  parsePostfix() {
    let node = this.parsePrimary();
    for (;;) {
      this.skipWs();
      if (this.peek('.')) {
        this.bump('.');
        const name = this.readName();
        if (name === null) this.err('invalid member name after "."');
        this.skipWs();
        if (this.peek('(')) {
          const args = this.parseArgs();
          node = { type: 'call', callee: node, method: name, args, line: this.line };
        } else {
          node = { type: 'member', object: node, prop: name, line: this.line };
        }
        continue;
      }
      if (this.peek('[')) {
        this.bump('[');
        const index = this.parseExpr();
        this.expect(']');
        node = { type: 'index', object: node, index, line: this.line };
        continue;
      }
      return node;
    }
  }
  parseArgs() {
    this.expect('(');
    const args = [];
    this.skipWs();
    if (this.peek(')')) {
      this.bump(')');
      return args;
    }
    for (;;) {
      args.push(this.parseExpr());
      this.skipWs();
      if (this.peek(',')) {
        this.bump(',');
        continue;
      }
      this.expect(')');
      return args;
    }
  }
  readName() {
    this.skipWs();
    const m = /^[A-Za-z_\u4e00-\u9fa5][A-Za-z0-9_\u4e00-\u9fa5]*/.exec(this.s.slice(this.i));
    if (!m) return null;
    this.bump(m[0]);
    return m[0];
  }
  parsePrimary() {
    this.skipWs();
    const c = this.s[this.i];
    if (c === undefined) this.err('unexpected end of expression');
    if (c === '(') {
      this.bump('(');
      const e = this.parseExpr();
      this.expect(')');
      return e;
    }
    if (c === '"' || c === "'") return this.parseString(c);
    if (/[0-9]/.test(c)) return this.parseNumber();
    const name = this.readName();
    if (name === null) this.err(`unexpected char "${c}"`);
    if (KEYWORD_STOP.has(name))
      return { type: name === 'null' ? 'null' : 'bool', value: name === 'true', line: this.line };
    this.skipWs();
    if (this.peek('(')) {
      const args = this.parseArgs();
      return {
        type: 'call',
        callee: { type: 'ident', name, line: this.line },
        method: null,
        args,
        line: this.line,
      };
    }
    return { type: 'ident', name, line: this.line };
  }
  parseString(q) {
    const startLine = this.line;
    this.bump(q);
    let out = '';
    for (;;) {
      if (this.i >= this.s.length) this.err('unterminated string');
      const c = this.s[this.i];
      if (c === q) {
        this.bump(q);
        return { type: 'str', value: out, line: startLine };
      }
      if (c === '\\') {
        const n = this.s[this.i + 1];
        out += n === 'n' ? '\n' : n === 't' ? '\t' : n;
        this.bump(q === '"' ? '\\"' : "\\'");
        this.bump(String(n));
        continue;
      }
      if (c === '\n') this.line++;
      out += c;
      this.bump(c);
    }
  }
  parseNumber() {
    const m = /^[0-9]+(\.[0-9]+)?/.exec(this.s.slice(this.i));
    this.bump(m[0]);
    return { type: 'num', value: Number(m[0]), line: this.line };
  }
}

/** AST 遍历：cb(node) 对每个节点调用；返回 cb 返回 false 时剪枝 */
export function walk(node, cb) {
  if (!node || typeof node !== 'object') return;
  if (cb(node) === false) return;
  switch (node.type) {
    case 'program':
      node.body.forEach((n) => walk(n, cb));
      break;
    case 'binary':
      walk(node.left, cb);
      walk(node.right, cb);
      break;
    case 'unary':
      walk(node.operand, cb);
      break;
    case 'member':
      walk(node.object, cb);
      break;
    case 'index':
      walk(node.object, cb);
      walk(node.index, cb);
      break;
    case 'call':
      walk(node.callee, cb);
      (node.args ?? []).forEach((a) => walk(a, cb));
      break;
    case 'assign':
    case 'return':
      walk(node.value, cb);
      break;
    default:
      break; // leaf
  }
}
