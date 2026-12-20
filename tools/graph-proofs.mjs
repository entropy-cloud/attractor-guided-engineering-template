/**
 * graph-proofs.mjs — 通用有限状态图穷举完备性检查（与具体 DSL 无关的可复用核心）。
 *
 * 语义（公开声明口径，来源：nop-app-kms roadmap WI10 / fsm-proof-toolchain §6）：
 *   control 层五图性质，对图精确；extended 层在变量均为有限域时与显式状态判定一致；其余 unprovable。
 * 输入（由各 DSL 检查器从自己的模型装配）：
 *   { id, states: Set<string>, initial: string, finals: Set<string>,
 *     edges: [{from, event, target}], hasGuard?: (edge)=>boolean }
 *
 * 返回 findings: [{check, detail}]（空数组 = 全部通过）。
 * 性质：
 *   P0 迁移 id 全局唯一（若提供 id）
 *   P1 可达性：从 initial 可达所有声明状态
 *   P2 无死锁：非终态均有出边
 *   P3 终态封闭：终态无出边
 *   P4 无困局：每个状态可达某个终态
 *   P5 确定性：同 (state,event) 多边时不得全部无守卫（遮蔽检查）
 * 结构校验：initial 存在、edge.target ∈ states。
 */

export function exhaustiveGraphChecks({
  id = 'graph',
  states,
  initial,
  finals,
  edges,
  hasGuard = null,
}) {
  const findings = [];
  const stateIds = states instanceof Set ? states : new Set(states);
  const finalSet = finals instanceof Set ? finals : new Set(finals);
  const add = (check, detail = '') => findings.push({ check, detail });

  if (!stateIds.has(initial)) add('C0 initial 指向已声明状态', `initial=${initial}`);
  const badTarget = edges.filter((e) => e.target && !stateIds.has(e.target));
  if (badTarget.length)
    add('C0b 迁移目标指向已声明状态', badTarget.map((e) => `${e.from}->${e.target}`).join(','));

  const ids = edges.map((e) => e.id).filter(Boolean);
  if (ids.length && new Set(ids).size !== ids.length) add('P0 迁移 id 全局唯一');

  // P1 可达性（BFS）
  const reach = new Set([initial]);
  const queue = [initial];
  while (queue.length) {
    const cur = queue.shift();
    for (const e of edges) {
      if (e.from === cur && stateIds.has(e.target) && !reach.has(e.target)) {
        reach.add(e.target);
        queue.push(e.target);
      }
    }
  }
  const unreachable = [...stateIds].filter((s) => !reach.has(s));
  if (unreachable.length) add('P1 可达性', `unreachable: [${unreachable.join(',')}]`);

  // P2 无死锁
  const deadlocked = [...stateIds].filter(
    (s) => !finalSet.has(s) && !edges.some((e) => e.from === s),
  );
  if (deadlocked.length) add('P2 无死锁', `deadlocked: [${deadlocked.join(',')}]`);

  // P3 终态封闭
  const leaking = [...finalSet].filter((s) => edges.some((e) => e.from === s));
  if (leaking.length) add('P3 终态封闭', `leaking: [${leaking.join(',')}]`);

  // P4 无困局（存在终态时才判定）
  if (finalSet.size) {
    const canFinal = new Set(finalSet);
    let changed = true;
    while (changed) {
      changed = false;
      for (const e of edges) {
        if (canFinal.has(e.target) && stateIds.has(e.from) && !canFinal.has(e.from)) {
          canFinal.add(e.from);
          changed = true;
        }
      }
    }
    const trapped = [...stateIds].filter((s) => !canFinal.has(s));
    if (trapped.length) add('P4 无困局（可终结）', `trapped: [${trapped.join(',')}]`);
  }

  // P5 确定性（守卫遮蔽）
  const groups = new Map();
  for (const e of edges) {
    const k = `${e.from}::${e.event}`;
    groups.set(k, (groups.get(k) ?? 0) + 1);
    void k;
  }
  const byKey = new Map();
  for (const e of edges) {
    const k = `${e.from}::${e.event}`;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(e);
  }
  const shadowed = [];
  for (const [k, list] of byKey) {
    if (list.length > 1 && (!hasGuard || list.filter((e) => hasGuard(e)).length === 0)) {
      shadowed.push(k);
    }
  }
  if (shadowed.length) add('P5 确定性（守卫遮蔽）', shadowed.join(','));

  return findings.map((f) => ({ ...f, graph: id }));
}

/** 汇总 findings → {passed, failed, checks}（供检查器输出统一格式） */
export function summarize(findings, totalChecks) {
  const failed = findings.length;
  return { passed: totalChecks - failed, failed, findings };
}
