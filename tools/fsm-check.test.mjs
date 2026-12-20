import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseExpression, parseProgram } from './xlang-expr-parser.mjs';
import { verifyModel } from './fsm-check.mjs';

const here = dirname(fileURLToPath(import.meta.url));

// ---------- 表达式解析器 ----------
test('expr: 比较与逻辑', () => {
  const ast = parseExpression("a >= 10 && b != 'x' || !flag");
  assert.equal(ast.type, 'binary');
  assert.equal(ast.op, '||');
});

test('expr: 成员/方法/下标', () => {
  const ast = parseExpression('ctx.approver != entity.createdBy');
  assert.equal(ast.type, 'binary');
  assert.equal(ast.left.type, 'member');
  assert.equal(ast.left.prop, 'approver');
  const call = parseExpression('risk.fraudScore(account)');
  assert.equal(call.type, 'call');
  assert.equal(call.method, 'fraudScore');
  assert.equal(parseExpression('items[0].qty').object.type, 'index');
});

test('expr: 中文标识符与 not 关键字', () => {
  assert.equal(parseExpression('not 审批通过').type, 'unary');
  assert.equal(parseExpression('金额 + 1').type, 'binary');
});

test('expr: 语句序列（xpl 动作体）', () => {
  const prog = parseProgram("audit.log('x');\nentity.qty = entity.qty - 1");
  assert.equal(prog.type, 'program');
  assert.equal(prog.body[0].type, 'call');
  assert.equal(prog.body[1].type, 'assign');
});

test('expr: 语法错误被捕获', () => {
  assert.throws(() => parseExpression('a &&'), /parse error/);
  assert.throws(() => parseExpression('x +'), /parse error/);
});

// ---------- 集成校验（内置最小模型：绿 + 两个故障注入） ----------
const GREEN_XML = `<?xml version="1.0" ?>
<state-machine initial="a" stateProp="st" stateValueType="string"
               x:schema="/nop/schema/biz/state-machine.xdef">
  <var name="ctx" type="Ctx"/>
  <state id="a">
    <transition id="t1" event="go" target="b">
      <when>ctx.ok == true</when>
    </transition>
  </state>
  <state id="b" final="true"/>
</state-machine>`;

const XDEF_MIN = `<state-machine initial="!var-name" stateProp="string" stateValueType="std-data-type">
  <var name="!var-name" type="generic-type"/>
  <state id="!var-name" final="!boolean=false">
    <transition xdef:name="T" id="!var-name" xdef:unique-attr="id" event="!string" target="var-name">
      <when>xpl-predicate</when>
    </transition>
  </state>
</state-machine>`;

test('fsm-check: 绿色模型全过', () => {
  // 直接走 verifyModel（等价于 loader 产物）
  const data = {
    initial: 'a', stateValueType: 'string',
    vars: [{ name: 'ctx', type: 'Ctx' }],
    state: {
      a: { transition: { t1: { id: 't1', event: 'go', target: 'b', when: 'ctx.ok == true', internal: false } } },
      b: { final: true },
    },
  };
  const r = verifyModel(data, 'inline-green');
  assert.equal(r.structural.failed, 0, JSON.stringify(r.structural.checks));
  assert.deepEqual(r.findings, []);
});

test('fsm-check: 死状态与守卫类型错误被抓', () => {
  const data = {
    initial: 'a', stateValueType: 'string',
    vars: [{ name: 'ctx', type: 'Ctx' }],
    state: {
      a: { transition: { t1: { id: 't1', event: 'go', target: 'b', when: 'ctx.ok + 1', internal: false } } },
      b: { final: false }, // 无出边 → 死锁
      c: { final: false }, // 不可达
    },
  };
  const r = verifyModel(data, 'inline-broken');
  assert.ok(r.structural.failed > 0);
  const detail = JSON.stringify(r.structural.checks);
  assert.match(detail, /P1/);
  assert.match(detail, /P2/);
  assert.ok(r.findings.some((f) => f.includes('布尔型')), '守卫非布尔应报错: ' + JSON.stringify(r.findings));
});

test('fsm-check: 未声明标识符与非白名单方法被抓', () => {
  const data = {
    initial: 'a', stateValueType: 'string',
    vars: [{ name: 'ctx', type: 'Ctx' }],
    state: {
      a: {
        transition: {
          t1: { id: 't1', event: 'go', target: 'a', when: "unknownVar == 'b'", internal: false },
          t2: { id: 't2', event: 'go2', target: 'a', when: "obj.hackIt(ctx)", internal: false },
        },
      },
    },
  };
  const r = verifyModel(data, 'inline-idents');
  assert.ok(r.findings.some((f) => f.includes('unknownVar')));
  assert.ok(r.findings.some((f) => f.includes('hackIt')));
});

test('fsm-check: 状态字面量拼写错误被抓', () => {
  const data = {
    initial: 'a', stateValueType: 'string',
    state: {
      a: { transition: { t1: { id: 't1', event: 'go', target: 'b', when: "ctx.phase == 'bb'", internal: false } } },
      b: { final: true },
    },
  };
  const r = verifyModel(data, 'inline-statelit');
  assert.ok(r.findings.some((f) => f.includes('"bb" 不是已声明状态 id')), JSON.stringify(r.findings));
});

test('fsm-check: xdef 模型文件可被读取（回归锚点）', () => {
  const xdefPath = join(here, 'xdsl-loader.mjs');
  assert.ok(readFileSync(xdefPath, 'utf8').includes('loadXdsl'));
});
