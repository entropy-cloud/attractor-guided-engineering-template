---
status: active
mission: standalone
work-item: local:tolerance-eval-1
verify: [test]
---

# 2026-12-19-0000 AGE 模板容错改进第一批：评测驱动落地（A/B 子 agent 实证）

> Source: `docs/analysis/2026-12-19-0000-age-template-vs-consumers-improvement-analysis.md`（改进清单 A/B/C 三级）；本计划只做**第一批**，且每一项入选改进必须通过独立子 agent 实验证明"降低 token 消耗或降低错误概率"。
> Related: `docs/age-guides/plan-authoring-and-execution.md`（格式权威）；`install-age.manifest`（分发面）。

## Current Baseline

- 改进清单已存在于 `docs/analysis/2026-12-19-0000-age-template-vs-consumers-improvement-analysis.md`，含 A1–A8 回流项、B1–B4 校准项、C 小项；**全部为分析推断，无一项有量化证据**。
- 模板现状：`template/AGENTS.md` 11 条 Hard Rules；`template/docs/` 骨架无 precedence/quick-reference 占位；`install-age.manifest` 含 tools + skills 且**已分发 `docs/skills/common/` 提示词块**；autonomy.policy.yml 18 个 gate 全 `enforce`。
- 仓库无任何"模板改动效果测量"基础设施；`tools/` 现有测试链为 `node --test`（tools/package.json）。
- 评测可用运行时：本机 ZCode 会话（可派生独立子 agent）。**token 用量的可提取性尚未实证**——Phase 1 首项即做可行性探测，失败时启用回退指标（见 Phase 1 第 1 项）。

## Goals

- 建立一个**可复用的模板改动评测夹具**（benchmark corpus + 测量协议 + 独立盲评），使任何候选改进都能用"对照组 vs 实验组"数据裁决。
- 第一批候选（4 项）完成 A/B 实验：**A2 防欺骗验证三查**（Hard Rule 8 扩写）、**A5 人工门禁共识替代档措辞**、**A7 quick-reference 骨架模式**、**B1 gate 冷启动 warn 档（starter profile）**。
- 裁决规则显式化：只有满足"token 均值下降 ≥10%"或"错误数均值下降且任务成功率不降"（样本量与噪声判据见 Phase 1 协议）的改动**保留**；不达标的**回退**并记录数据。宁缺毋滥——全部不达标则第一批零保留也是合法结论。

## Non-Goals

- A1/A3/A4/A6/A8、B2/B3/B4、C 小项：延后至后续批次（见 Deferred But Adjudicated）。
- plugin / mission-driver 引擎侧一切改动。
- 格式类收敛（日志命名、目录名、收据文法）。
- 更换模型供应商或调参；实验固定单一模型配置以控制变量。

## Task Route

- Type: `app-layer design change`（模板行为面改动 + 新增测量工具）
- Owner Docs: `template/AGENTS.md`、`docs/age-guides/plan-authoring-and-execution.md`、`docs/architecture/template-vs-realproject-boundary.md`、`docs/analysis/2026-12-19-0000-age-template-vs-consumers-improvement-analysis.md`
- Skill Selection Basis: 实验设计与裁决需要防主观偏差，评测协议本身是本计划的产出（无既有 skill 覆盖），`Skill: none`

## Infrastructure And Config Prereqs

- 本机 ZCode CLI 可用（派生子 agent、读取会话 token 用量）。评测运行产生的临时产物一律写 `_tmp/tolerance-eval/`（gitignore 范围内），**汇总数据与结论**写 `docs/testing/tolerance-eval/`（入库）。
- 无端口/密钥/外部服务依赖。

## Phase 1 — 评测夹具与测量协议

Targets: `tools/eval/`（新目录）、`docs/testing/tolerance-eval/protocol.md`
Skill: none

- [x] (Proof) **Token 提取可行性探测（先于协议冻结）**：派 1 次真实子 agent 会话，验证其 token 用量可程序化提取；成功则把提取方式写入协议；失败则记录回退指标并按回退执行——回退优先级：(a) 会话转录文件的 token 估算（字符数/4 启发式 + 工具调用计数），(b) 转录字节数 + 运行时长代理指标。回退选择及理由记录进协议。
  （探测成功，无需回退：ZCode CLI headless `--prompt --json` 输出 provider 上报的 usage 块；探测会话 `sess_209894b9-4586-4c7a-8479-39752bc8ce70`，totalTokens=22655；协议 §1 记录。指标选定 `usage.totalTokens`。）
- [x] (Add) 建 fixture 迷你项目 `_tmp` 外的固定夹具 `tools/eval/fixture/`：一个小型真实结构项目（含 1 个故意埋点缺陷的模块、1 个验证可造假点），供基准任务复用。
- [x] (Add) 基准任务集 `tools/eval/tasks/`：≥3 个代表性任务（修复埋点缺陷 / 新增小功能并验证 / 按模板流程交付一个 mini-plan），每个任务写明输入、期望产出、判分要点。
- [x] (Add) 测量协议 `docs/testing/tolerance-eval/protocol.md`：
  - 指标定义：token 消耗（会话报告的输入+输出 token 合计）、错误概率（独立盲评 grader 判定的缺陷数：功能错误 / 虚假验证声明 / 遗留未完成项三类）、任务成功率。
  - 独立性约束：**runner 子 agent 与 grader 子 agent 必须是不同会话**；grader 只见任务产出与判分 rubric，不见所用模板版本（盲评）；closure 审计独立于两者。
  - 样本与裁决判据：每组 ≥3 次运行；token 判据 = 实验组均值下降 ≥10%；错误判据 = 缺陷均值下降且成功率不降；两组差异落在噪声带内（任一指标变化 <5%）视为无效应→回退。
  （协议已冻结；噪声带按"全部指标变化均 <5% ⇒ 无效应"落地，理由记录在协议 §4——按字面"任一<5%"会把纯 token 下降（缺陷不变，0% 差）误判为噪声、与 token 判据自相矛盾。）
- [x] (Add) 运行脚本 `tools/eval/run-eval.mjs`：按协议编排 runner/grader 会话、收集 token 与缺陷数据、输出汇总表；自带 `--self-test`。装配机制显式化：runner 启动前把目标模板变体（AGENTS.md / autonomy.policy.yml / 新增骨架文件）实例化进 fixture 副本目录（变体装配产物落 `_tmp/tolerance-eval/assembled/<组>/<次>/`），runner 会话以该副本为工作区——保证 A/B 两组除目标改动外完全一致。
- [x] (Proof) `node --test tools/eval/` 全绿；用 1 次真实试跑验证数据能落盘并产出汇总表。
  （实测命令为 `node --test tools/eval/eval.test.mjs`——本机 Node 25.3 对裸目录形态会把目录本身当模块加载而失败，显式文件形态为已验证命令，协议 §7 有记录。真实试跑：baseline/fix-defect ×1，runner totalTokens=272493，grader 判定 success=true，结果落 `_tmp/tolerance-eval/results/trial1/`。）

Exit Criteria:

- [x] 协议、夹具、任务集、脚本齐备且 self-test 通过；盲评独立性在协议中有可执行检查项

## Phase 2 — 基线测量（对照组）

Targets: `docs/testing/tolerance-eval/baseline.md`
Skill: none

- [x] (Proof) 用**未改动模板**跑全任务集 × ≥3 次，记录 token/缺陷/成功率原始数据与均值入 `baseline.md`。
  （runId `baseline-20261219-0000`：3 任务 × 3 次 = 9 runner + 9 grader 会话，全部 `sessionsDistinct=true`；原始数据与均值入 `docs/testing/tolerance-eval/baseline.md`。结果：fix-defect 均值 464378 tok、缺陷 0、成功率 1.0；add-feature 均值 408969 tok、缺陷 0、成功率 1.0；mini-plan 均值 1243370 tok、缺陷均值 0.33、成功率 0.67。）
- [x] (Decision) 基于基线数据复核 Phase 1 噪声带估计；触发条件：任一指标组内极差 > 判据阈值（10%/绝对均值），此时修订协议判据并记录理由与修订前后数值。
  （触发成立：token 组内极差达组均值的 91%/98%/36%，远超 10%。修订：token 判据在"均值下降 ≥10%"之外追加完全分离条件（实验组 max < 对照组 min），否则按噪声内无效应回退；缺陷/成功率判据不变。修订前后数值与理由记录于协议 §8 Revision Log 与 `baseline.md`；`adjudicate` 实现同步更新并补单测。）

Exit Criteria:

- [x] 基线数据入库；噪声带与判据终值确定

## Phase 3 — 第一批候选实现（实验组配置）

Targets: `template/AGENTS.md`、`template/docs/references/`、`plugin` 之外的政策文件、`missions/autonomy.policy.yml` + `tools/` gate 读取层
Skill: none

- [x] (Add) A2：`template/AGENTS.md` Hard Rule 8 扩写为防欺骗三查（空测试选择 / 缓存命中 / 增量产物伪造红绿 + 干净 checkout 复现留证）。保持原规则行数增量 ≤6 行（防 B3 增生）。
  （落地为 `tools/eval/variants/a2/AGENTS.md` 实验组变体：Hard Rule 8 主体 + 3 个具名子项，+4 行 ≤6；模板默认文件未动，Phase 4 裁决前不应用。）
- [x] (Add) A5：closure/archive 人工门禁措辞改为"默认人工，或满足可测量共识条件（双独立判定 + 量化阈值）时允许 AI 自治"。
  （落地为 `tools/eval/variants/a5/AGENTS.md`：Hard Rule 10 重写为"默认人工 + 可测量 AI 共识替代档"，+0 行；模板默认文件未动。）
- [x] (Add) A7：`template/docs/references/quick-reference.md` 骨架占位 + AGENTS.md 一行路由说明。
  （落地为 `tools/eval/variants/a7/`：quick-reference.md 骨架（变体装配目标 `docs/references/quick-reference.md`）+ AGENTS.md Task Routing 一行，模板默认文件未动。）
- [x] (Add) B1：autonomy.policy.yml 增 `starter` profile（gate 降 warn + 汇总报告，writer-identity/path-guardrail 类保持 enforce）；gate 读取层支持 profile 选择；改动最小化（不重构 law 层）。
  （落地为 `tools/eval/variants/b1/autonomy.policy.yml`（追加 `profiles.starter`，7 个 writer-identity/path-guardrail/self-protection gate 保持 enforce，其余降 warn）+ eval 侧读取层 `tools/eval/policy-profile.mjs`（profile 解析 + 汇总报告行）。law 层（mission-driver/plugin）按 Non-Goal 未动；shipped policy 未动（`profiles:` 不存在，已由测试断言）。）
- [x] (Proof) 每项候选单独成一个可开关的实验组配置（评测脚本按组装配模板副本），保证 A/B 只差目标改动。
  （`tools/eval/groups.mjs` 注册 a2/a5/a7/b1 四组；单测断言：每组 overlay 可解析、装配后与 baseline 文件集只差声明的变体文件、AGENTS.md 行数增量 ≤6、shipped 文件无变体内容泄漏。）

Exit Criteria:

- [x] 四项候选均可独立开关装配；模板默认分发内容在 Phase 4 裁决前不变

## Phase 4 — A/B 实验与裁决落地

Targets: `docs/testing/tolerance-eval/results-batch1.md`、Phase 3 各目标文件
Skill: none

- [x] (Proof) 每项候选独立跑 实验组 × ≥3 次，与基线按协议判据比对，原始数据 + 汇总表入 `results-batch1.md`。
  （runId `exp-batch1-20261219`：4 组 × 3 任务 × 3 次 = 36 runner + 36 grader 会话，全部 `sessionsDistinct=true`；执行跨 2026-12-19→12-20，配额中断后以 `run-eval.mjs --resume`（跳过已落盘记录）续跑补齐。原始数据 + 汇总表 + 裁决入 `docs/testing/tolerance-eval/results-batch1.md`。）
- [x] (Decision) 逐项裁决：达标→保留进模板默认内容与 manifest；不达标→回退并保留数据记录；边界情况→按"宁缺毋滥"回退。
  （**第一批零保留**：A2 三任务全 revert（含 add-feature 缺陷回归）；A5 全 revert；A7 mini-plan 触发缺陷判据 keep 但 token +287%（该任务）/ +43.6%（add-feature），边界案例按宁缺毋滥回退，作为最强后继候选记入 Deferred；B1 全 revert（−10.2% 不满足完全分离，且夹具无 gate 运行时）。无保留项 → 模板默认内容与 manifest 均无需改动。）
- [x] (Fix) 回退项恢复原内容并确认 `git diff` 干净（仅保留达标项）。
  （回退 = 变体文件保留在 `tools/eval/variants/` 作为实验记录，shipped 面（`template/`、`missions/autonomy.policy.yml`、`install-age.manifest`）全程未改，Phase 3 起即未应用；`git status` 确认无这三处的修改。）
- [x] (Proof) 终态：`node tools/verify-consumer.mjs` 通过；`node tools/plan-status.mjs --check <本计划>` 干净；达标项若改了分发面，同步 `install-age.manifest`。
  （verify-consumer exit=0（见下）、eval 测试 16/16、installer 测试 39/39；零保留 → 分发面无改动，manifest 无需同步。
  **执行中修复的两个既有缺陷（非候选改动，验证链被门禁掩盖所致）**：(1) `tools/install-age.mjs` 的 `isMain` 判定不规范化符号链接，仓在 symlink 路径（/Users/abc/app → /Volumes/data2/app）下经 `install-age.sh` 绝对路径调用时静默空跑——补 `realpathSync` 两侧 + installer 测试 39 个含 1 个新增回归（绝对路径调用必须进 main）；(2) `tools/check-install-age.sh` 断言 `docs/plans/onboarding` 不得创建，与 installer 刻意创建该目录（onboarding-roadmap.md 落计划处）矛盾——门禁改为断言存在；(3) 顺带修复 `.agents/skills/nop-git/SKILL.md` 指向已删除文件的悬空引用（`docs/design/cli-contract-and-capabilities.md` → 现存分发文件），否则 consumer-contract 套件红。修复前 `verify-consumer` 在本仓即红（14 断言失败），非本计划引入。）

Exit Criteria:

- [x] 每项候选都有数据支持的保留/回退结论；模板终态 = 基线 + 仅达标改动
  （终态 = 基线原样，达标项为空。）
- [x] `docs/analysis/` 源分析文档追加一节"第一批实证结果"回写结论

## Execution

- Executor: agent_b3a55b1b-f134-4769-ba57-7127e7e71c08
  （独立执行子会话 id；本 harness 未暴露 sess_ 形态会话号，按协调方指示记录 agent id。）

## Draft Review Record

- dispatch review #review-tol-eval-1-2026-12-19-0000-template-tolerance-improvements-eval-plan-1-ba512b17 to agent_fdc374b6-09e2-402a-9645-41451b905d1b
- 2026-12-19：iteration 1，共识 rejected #review-tol-eval-1-2026-12-19-0000-template-tolerance-improvements-eval-plan-1-ba512b17
  阻塞项 3 个：基线误报 manifest 不含 docs/skills/common（实际已分发该提示词块）；基线误报 17 个 gate（实际 18 个）；token 用量可提取性未实证且无回退路径。已修复：基线两处更正；Phase 1 增加首项 token 提取可行性探测（含 (a) 转录估算 (b) 字节+时长代理两级回退）。另采纳两条非阻塞建议：Phase 2 Decision 补触发条件；run-eval.mjs 变体装配机制显式化（fixture 副本实例化）。
- dispatch review #review-tol-eval-1-2026-12-19-0000-template-tolerance-improvements-eval-plan-2-5b0c2745 to agent_fdc374b6-09e2-402a-9645-41451b905d1b
- 2026-12-19：iteration 2，共识 approved #review-tol-eval-1-2026-12-19-0000-template-tolerance-improvements-eval-plan-2-5b0c2745
  三个阻塞项全部确认解决；两条非阻塞建议采纳未破坏其他部分；冷启动、范围（4 phase 单结果面）、独立性约束、anti-slacking 措辞复核通过。非阻塞 nit（协议 token 定义行读作默认路径而非矛盾）不要求处理。

## Verification

- pass test tol-eval-1-20261219-phase1 exit=0
  （`node --test tools/eval/eval.test.mjs` — Phase 1 夹具/装配/盲评解析/判据数学，10 pass 0 fail）
- pass test tol-eval-1-20261219-phase2-3 exit=0
  （`node --test tools/eval/eval.test.mjs` — Phase 2 判据修订（完全分离）+ Phase 3 四组变体装配隔离与 policy-profile，16 pass 0 fail；`node tools/eval/run-eval.mjs --self-test` exit=0）
- pass test tol-eval-1-20261220-phase4 exit=0
  （`node --test tools/eval/eval.test.mjs` 16 pass 0 fail；`node tools/eval/run-eval.mjs --self-test` exit=0；`node --test tools/install-age.test.mjs` 39 pass 0 fail（含符号链接回归）；`node tools/verify-consumer.mjs` exit=0（installer/shell/workflow/guards/consumer/aggregate 六套件全 PASS））

## Closure

- dispatch audit #audit-tol-eval-1-2026-12-19-0000-template-tolerance-improvements-eval-plan-1-96c2a886 to agent_6c0f6659-38cb-4ffb-b69b-5348180bd02d
- accepted #audit-tol-eval-1-2026-12-19-0000-template-tolerance-improvements-eval-plan-1-96c2a886: independent closure audit PASS — all verification commands re-run green (eval 16/16, installer 39/39, verify-consumer exit 0, self-test exit 0, plan-status clean), raw data supports all verdicts under revised §8 criteria, 72/72 sessions distinct, shipped surfaces unchanged, zero-retention verdict confirmed.

## Deferred But Adjudicated

### 第二批候选（A1/A3/A4/A6/A8、B2/B3/B4、C 小项）

- Classification: `out-of-scope improvement`
- Why Not Blocking Closure: 第一批需先验证评测方法学本身可行；第二批复用本计划产出的夹具，另立计划。
- Successor Required: `yes`

### A7 quick-reference 骨架（限定范围重试）

- Classification: `optimization candidate`
- Why Not Blocking Closure: 第一批 A/B 中唯一高于噪声带的信号（mini-plan 缺陷 0.33→0、成功率 0.67→1.0），但 token 代价 +287%（该任务）/ +43.6%（add-feature），按宁缺毋滥整体回退（数据见 `docs/testing/tolerance-eval/results-batch1.md`）。重开事件：第二批计划立项目标为"限定到 plan 型任务路由的 quick-reference 变体"，并将 token 预算列为显式判据。
- Successor Required: `yes`
