---
status: active
mission: standalone
work-item: local:tolerance-eval-2
verify: [test]
---

# 2026-12-20-0000 AGE 模板容错改进第二批：A7 范围化重试 + A8/A6 实证（评测驱动）

> Source: 第一批结果 `docs/testing/tolerance-eval/results-batch1.md`（零保留 + A7 边界案例）与源分析 `docs/analysis/2026-12-19-0000-age-template-vs-consumers-improvement-analysis.md`。
> Related: 前置计划 `docs/plans/template-tolerance-eval/2026-12-19-0000-template-tolerance-improvements-eval-plan.md`（夹具/协议/脚本来源，已 delivery-ready）。

## Current Baseline

- 第一批评测基础设施可用：`tools/eval/`（run-eval.mjs 支持 `--resume`、fixture 含埋缺陷与可造假验证点、3 基准任务、盲评 grader、按组装配）；验证命令 `node --test tools/eval/eval.test.mjs`（16 pass）。
- 第一批裁决：A2/A5/B1 回退；**A7 quick-reference 是唯一消除缺陷的候选**（mini-plan 缺陷 0.33→0、成功率 0.67→1.0）但 token +287%（mini-plan）/ +43.6%（add-feature），按宁缺毋滥回退并登记为范围化后继。
- 第一批测量学事实：mini-plan 组内 token 噪声极大（同组极差达均值 36–98%），token 完全分离判据在 mini-plan 上几乎不可满足；**缺陷/成功率指标是更强的区分器**（组内方差小）。
- 基线数据（n=3/任务）：fix-defect 464k tok / 缺陷 0 / 成功率 1.0；add-feature 409k / 0 / 1.0；mini-plan 1.24M / 0.33 / 0.67（详见 `docs/testing/tolerance-eval/baseline.md`）。

## Goals

- **A7 范围化重试**：保留其缺陷消除效果、砍掉 token 代价——变体改为"仅 plan 类任务装配 quick-reference，且骨架内容压缩到 ≤30 行要点索引（不含展开内容）"，目标 mini-plan token 增幅 <25% 且缺陷判据仍触发。
- **A8 豁免登记制**：registered-exemptions 约定（存量红登记豁免、只拦新增红）做成变体，验证其对 mini-plan 任务完成率的影响（假设：减少执行者被存量债务卡死的次数）。
- **A6 SSOT 骨架 + warn 检查**：`source-of-truth-and-precedence.md` 骨架 + doc-ssot warn 档检查变体，验证其对任务成功率/返工的影响。
- 协议 v2：增加 **n=1 筛选阶段**（缺陷/成功率无回归且 token 未爆炸者才进 n=3 全量），以更低成本覆盖 3 项候选。
- 裁决仍按"宁缺毋滥"：不达标回退；达标项落入真实模板面。

## Non-Goals

- A1/A3/A4、B2/B3/B4、C 小项（不适配或暂不适合 A/B 测量，留待后续批次另行论证）。
- plugin / mission-driver 引擎侧改动；格式类收敛。
- 修改第一批已冻结的判据语义（v2 只做**增量**：前置筛选阶段；n=3 终审判据不变）。
- 基线重测（A7-scoped 与 A6 复用 `baseline.md`；**A8 例外**——其债务 overlay 改变任务环境，对照臂新测 n=3，见 Phase 2；若夹具被改动到影响任务语义则必须重测基线，见 Phase 1 守卫）。

## Task Route

- Type: `implementation-only change`（复用既有评测设施）+ `app-layer design change`（达标项落模板面）
- Owner Docs: `docs/testing/tolerance-eval/protocol.md`、`docs/testing/tolerance-eval/results-batch1.md`、`tools/eval/groups.mjs`
- Skill Selection Basis: 延续第一批方法学，无新增技能需求，`Skill: none`

## Infrastructure And Config Prereqs

- 同第一批：本机 ZCode CLI 可派生独立子 agent；临时产物落 `_tmp/tolerance-eval/`；结果汇总入库 `docs/testing/tolerance-eval/results-batch2.md`。

## Phase 1 — 协议 v2：筛选阶段 + 基线守卫

Targets: `docs/testing/tolerance-eval/protocol.md`、`tools/eval/run-eval.mjs`
Skill: none

- [x] (Add) 协议增补 §筛选阶段：每候选每任务先跑 n=1 筛选；进入终审条件 = 成功率不降 且 缺陷均值不增 且 token ≤ 基线均值 ×1.3；筛选数据同样落盘并与终审共用记录格式。
  （协议 §9 + Revision Log v2 条目；`screenVerdict`（tools/eval/lib.mjs）+ 单测；筛选记录带 `stage:"screen"`，与终审同格式。）
- [x] (Add) `run-eval.mjs` 支持 `--screen` 模式（n=1、产出筛选汇总表）。
  （`--screen` 强制 n=1、summary 打印 `SCREEN` 行并写入 summary.json；支持 `--baseline-run-id`/`--baseline-group` 指定对照臂——A8 默认取 `batch2-control/a8-control`，A7-scoped/A6 默认取 batch-1 基线。）
- [x] (Add) 基线守卫：改动 `tools/eval/fixture/` 或任务定义前必须证明任务语义未变（diff 仅限非语义文件），否则触发基线重测并在协议记录——本计划默认不改任务语义。
  （本计划未改 fixture/tasks 任何文件；守卫规则与复用合法性记录于协议 §9 Baseline-reuse guard；"untouched" 单测持续断言 fixture/任务未被变体污染。）
- [x] (Proof) `node --test tools/eval/eval.test.mjs` 全绿（含新增 --screen 测试）。
  （23 pass / 0 fail——新增 screenVerdict 判据、batch-2 组清单与 taskOverlays、a7-scoped 非 mini-plan 装配与基线逐字节一致、a8 双臂债务 overlay 同同/约定差异、a6 骨架 ≤40 行 + warn-only 脚本 exit 0 等测试。）

Exit Criteria:

- [x] v2 协议入库；--screen 可用；基线数据复用合法性有明确记录

## Phase 2 — 三项候选变体实现

Targets: `tools/eval/variants/`
Skill: none

- [x] (Add) A7-scoped：装配规则改为仅 plan 类任务（mini-plan）注入 quick-reference；骨架压缩为 ≤30 行"要点索引"（只列条目名 + 一句话指向，不展开内容）。add-feature/fix-defect 组装配后与基线零差异（测试断言）。
  （`tools/eval/variants/a7-scoped/`：quick-reference.md 索引 19 行；groups.mjs `taskOverlays` 机制实现"仅 mini-plan 注入"（AGENTS.md 路由行随骨架同臂注入）；单测断言非 mini-plan 装配与基线逐字节一致。）
- [x] (Add) A8：债务文件为 **A8-overlay 专属**（不进共享 fixture，不影响其他组与旧基线的可比性）；overlay = 预置 2 处已知红项的债务文件 + registered-exemptions 约定文件 + AGENTS.md 一段说明（存量红登记豁免、新增红必须修）。**A8 对照臂不复用旧基线**：对照 = fixture + 同一债务 overlay、无约定文档，需**新测 n=3**（假设"减少被存量债务卡死"本身要求两臂都含债务，旧基线是无债务环境，不可比）。
  （`variants/a8-shared/debt-register.md`（DEBT-001/002，双臂同文件）+ `variants/a8/registered-exemptions.md` + `variants/a8/AGENTS.md`（约定章节）；对照臂 `variants/a8-shared/AGENTS.md`（无约定底版）+ 同债务文件，组 `a8-control` 新测 n=3（runId `batch2-control`）。单测断言双臂债务文件逐字节相同、约定臂独有约定文件与 AGENTS.md 章节。）
- [x] (Add) A6：precedence 骨架文档（≤40 行）+ doc-ssot warn 检查脚本变体（冲突时输出 warn 汇总不阻断）。
  （`variants/a6/source-of-truth-and-precedence.md`（36 行）+ `check-doc-ssot.mjs`（warn-only，exit 0，单测断言）+ AGENTS.md 一行路由。）
- [x] (Proof) 每组装配隔离测试：只差声明文件。
  （沿用 batch-1 "only-declared file differences" 测试（覆盖全部新组）+ 上两条 a7-scoped/a8 专项测试；23/23 绿。）

Exit Criteria:

- [x] 三组变体齐备且隔离性测试全绿

## Phase 3 — 筛选 + 终审 + 裁决落地

Targets: `docs/testing/tolerance-eval/results-batch2.md`、Phase 2 各目标文件
Skill: none

- [x] (Proof) n=1 筛选：3 候选 × 3 任务；记录筛选表。A8 的筛选与终审均以其**新测对照臂**（债务 overlay 无约定，n=3）为基准，不用旧基线。
  （筛选表入 `results-batch2.md` §Screening：A7-scoped/a6 的 mini-plan 均 token 超预算失败（3.49×/5.04× vs 1.3×），其余 7 格通过；A8 全过（vs `batch2-control/a8-control`）。筛选阶段按预期过滤掉了 batch-1 A7 的失败模式，未花费任何终审 session。）
- [x] (Proof) 幸存候选 n=3 终审（runner + 盲评 grader，独立性同第一批）。
  （幸存臂：A8 全 3 任务、A6 的 fix-defect/add-feature（runId `batch2-final`，15 runner + 15 grader，全部 `sessionsDistinct=true`）。A7-scoped 未进终审——其幸存任务装配与基线逐字节相同（无测量意义），其目标任务已筛败。）
- [x] (Decision) 按 §8 判据逐项裁决；**A7-scoped 的裁决主指标 = mini-plan 缺陷判据（0.33→0）是否复现，token 判据放宽为本计划设定的 <25%**（记录这是对 §8 的候选特定精化及理由）。
  （**A8 保留**：mini-plan 缺陷 0.33→0、成功率 0.67→1.0、token −58.6% vs 新测对照（缺陷判据触发且 token 大幅下降，非宁缺毋滥边界）；另两臂缺陷/成功率零回归。**A7-scoped 回退**：主指标缺陷复现了（0.33→0），但 n=1 筛选即已证明 token 增幅 +249%（3.49×），<25% 目标确定不可达——精化判据在筛选阶段即裁决其出局。**A6 回退**：存活臂一平一缺陷回归（0→0.33），mini-plan 筛败。）
- [x] (Fix) 不达标项回退；达标项落真实模板面（AGENTS.md/docs 骨架/检查脚本）并同步 `install-age.manifest`。
  （A8 落地：`template/AGENTS.md` 增 Registered Exemptions 章节、新增 `template/docs/debt-register.md` 与 `template/docs/registered-exemptions.md` 骨架、manifest 增两行。A7-scoped/A6 变体仅存于 `tools/eval/variants/` 作实验记录，shipped 面无其内容（测试断言）。变体 AGENTS.md 副本（a2/a5/a7/a6/a8）已从新 shipped 底版重生成并重放各自 delta，保持"变体 = shipped + 候选差异"。）
- [x] (Proof) 终态验证：`node tools/verify-consumer.mjs` exit 0；`node --test tools/eval/eval.test.mjs` 全绿；`plan-status --check <本计划>` receipt integrity PASS。
  （见 `## Verification`；已知例外如实登记：源仓 `node tools/check-doc-references.mjs` exit 1 为两处**与本计划无关的存量悬空引用**（unmodified 跟踪文件），已按 A8 模式登记于 `results-batch2.md` §Known source-repo debt。）
- [x] (Add) 结果回写源分析文档"第二批实证结果"一节。

Exit Criteria:

- [x] 每候选有数据支持的保留/回退结论；终态模板 = 现状 + 仅达标改动

## Execution

- Executor: agent_b3a55b1b-f134-4769-ba57-7127e7e71c08
  （独立执行子会话 id；本 harness 未暴露 sess_ 形态会话号，沿用 batch-1 记法。）

## Draft Review Record

- dispatch review #review-tol-eval-2-2026-12-20-0000-template-tolerance-improvements-batch2-plan-1-63a26692 to agent_fdc374b6-09e2-402a-9645-41451b905d1b
- 2026-12-20：iteration 1，共识 rejected #review-tol-eval-2-2026-12-20-0000-template-tolerance-improvements-batch2-plan-1-63a26692
  阻塞项 1 个：A8 债务文件作用域不明且对照臂错误复用旧基线（无债务环境与含债务实验臂不可比，混淆债务存在性与约定效果）。已修复：债务文件限定为 A8-overlay 专属（共享 fixture 不动，A7/A6 与旧基线可比性不受影响）；A8 对照臂改为 fixture+债务 overlay 无约定、新测 n=3；Non-Goals 与 Phase 3 同步更新。非阻塞确认：A7-scoped 判据精化被判为严格收紧而非 criteria-shopping；筛选阶段判据 n=1 可计算；冷启动自足。
- dispatch review #review-tol-eval-2-2026-12-20-0000-template-tolerance-improvements-batch2-plan-2-a2c8e140 to agent_fdc374b6-09e2-402a-9645-41451b905d1b
- 2026-12-20：iteration 2，共识 approved #review-tol-eval-2-2026-12-20-0000-template-tolerance-improvements-batch2-plan-2-a2c8e140
  阻塞项确认解决：债务文件 A8-overlay 专属、A8 对照臂新测 n=3、Phase 3 与 Non-Goals 一致；其余部分无新问题。非阻塞 nit（A8 筛选 n=1 对 n=3 对照均值偏粗，与筛选即过滤器的定位一致，留残余风险记录）不要求处理。

## Verification

- pass test tol-eval-2-20261220-phase1-2 exit=0
  （`node --test tools/eval/eval.test.mjs` 23 pass 0 fail——v2 筛选判据、taskOverlays、a7-scoped 基线一致、a8 双臂隔离、a6 warn-only；`node tools/eval/run-eval.mjs --self-test` exit=0）
- pass test tol-eval-2-20261220-phase3 exit=0 payload=9a3a6f714c5cc7b87069dd9d30a60441fd0fe28f9fb43770392c95e460030567
  （终态验证链：`node --test tools/eval/eval.test.mjs` 23/23；`node tools/verify-consumer.mjs` exit=0 六套件全 PASS（含新增 manifest 条目与 shipped AGENTS.md 章节）；`node tools/plan-status.mjs --check` receipt integrity PASS。筛/终实验 24 runner + 24 grader 会话全部 `sessionsDistinct=true`。交付负载见下方 payload 证明行。）
- payload 9a3a6f714c5cc7b87069dd9d30a60441fd0fe28f9fb43770392c95e460030567 base=08d0b4fa894f73236621a2993876d813c5ef37e8 paths=["docs/analysis/2026-12-19-0000-age-template-vs-consumers-improvement-analysis.md","docs/logs/2026/12-20.md","docs/plans/template-tolerance-eval/2026-12-20-0000-template-tolerance-improvements-batch2-plan.md","docs/testing/tolerance-eval/protocol.md","docs/testing/tolerance-eval/results-batch2.md","install-age.manifest","template/AGENTS.md","template/docs/debt-register.md","template/docs/registered-exemptions.md","tools/eval/eval.test.mjs","tools/eval/groups.mjs","tools/eval/lib.mjs","tools/eval/run-eval.mjs","tools/eval/variants/a2/AGENTS.md","tools/eval/variants/a5/AGENTS.md","tools/eval/variants/a6/AGENTS.md","tools/eval/variants/a6/check-doc-ssot.mjs","tools/eval/variants/a6/source-of-truth-and-precedence.md","tools/eval/variants/a7-scoped/quick-reference.md","tools/eval/variants/a7/AGENTS.md","tools/eval/variants/a8-shared/AGENTS.md","tools/eval/variants/a8-shared/debt-register.md","tools/eval/variants/a8/AGENTS.md","tools/eval/variants/a8/registered-exemptions.md"]

## Closure

- dispatch audit #audit-tol-eval-2-2026-12-20-0000-template-tolerance-improvements-batch2-plan-1-dfc3485c to zcode-closure-auditor-batch2
- accepted #audit-tol-eval-2-2026-12-20-0000-template-tolerance-improvements-batch2-plan-1-dfc3485c: independent closure audit PASS — verification re-run green (eval 23/23, self-test exit 0, verify-consumer exit 0, plan-status receipt PASS), A8 raw data supports −58.6%/defect-criteria KEEP vs fresh debt-matched control, screens 3.49×/5.04× correctly fail A7-scoped/A6, 33+33 raw sessions all distinct, shipped surface A8-only, three unrelated dirty files excluded from this plan's deliverables. ownership=whole-files payload=9a3a6f714c5cc7b87069dd9d30a60441fd0fe28f9fb43770392c95e460030567

## Deferred But Adjudicated

### A1/A3/A4、B2/B3/B4、C 小项

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: A/B 夹具对其度量不匹配（B3 是元规则、B2 是安装期行为、A4 需多会话并发夹具）；待 A4 专属并发夹具设计后另立计划。
- Successor Required: `yes`
