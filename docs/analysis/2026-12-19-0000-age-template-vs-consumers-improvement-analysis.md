# AGE 模板值得完善的地方 — 最终清单

- 日期: 2026-12-19
- 依据: 对多组消费项目（`~/app` 下 nop-chaos-flux / nop-chaos-next / nop-app-erp / nop-app-iot / nop-app-kms / nop-entropy 等，及另一组大规模 AI 辅助开发项目群）的实地盘点。
- 筛选原则: 容错优先于严格；内容真实性优先于格式一致性；plugin / mission-driver 引擎相关项不在本期范围。

---

## A. 高价值回流（消费项目已验证、模板缺失）

### A1. `Deferred But Adjudicated` — 结构化的"未完成"出口
无法完成的条目分类后移入该区并写明原因，**不允许模糊地留着 `[ ]`，也不允许假装完成**。这是给 AI 的合法退路：既防造假、又防卡死。建议进入模板的 plan-authoring 指南与 plan-status 状态语义（无需新状态字段，作为 checklist 区块约定即可）。

### A2. 防欺骗验证三查（anti-deception verification）
明确点名三种"构建对 agent 说谎"的方式：`Tests run: 0`（空测试选择）、缓存命中、增量构建产物（`target/` 类）能伪造红也能伪造绿；红不是自己造成的时，在父提交的干净 checkout 上复现并留证。把模板 Hard Rule 8"验证为真"从一句话升级为这三个具名失败模式的检查清单。内容导向、零格式成本。

### A3. 台账轮转（ledger rotation）
append-only 的缺陷台账 / known-good 基线会无限膨胀，超出 AI 上下文窗口。做法：轮转工具把终态行（>7 天）移入 `*-history.md`；**无法识别状态的行保守地留在主台账**——宁可多留不可误删。这是 AGE "lessons/logs 是记忆"主张缺少的运维件。

### A4. 并行快速模式（actor-based independence）
实证结论：AGE 的串行假设是**最大的真实摩擦源**——多个仓库都是先"事实上并行"、再事后补指南，并发生过双重实现事故（数十个共享文件冲突、约 ⅓ 任务成本损失）。模板应提供 opt-in 的并行指南："独立性按角色而非按时间"，角色分离永不放松、串行时序可以放松；配套两个前提：
- **冲突容忍 ID**：lesson/缺陷/特性编号不能假设 max+1 单写者，应支持后缀/hash 型 ID（已出现 lesson 编号双文件并登记为债务的先例——格式纯度让位于内容）。
- **共享文件申报制**：并发计划对共享 hunk "declare and substantify"（nop-git skill 已有雏形，可强化为通用规则）。

### A5. 人工门禁的"可量化 AI 共识"替代档
已有项目实践"AI 完全自动化，不存在人工裁决阻塞点"：两个独立子 agent 分别判定 + 量化一致阈值（如分数 max-delta ≤ 0.03）+ 仲裁机制替代人工裁决。AGE 的 archive-is-human、closure human gate 应改写为"**默认人工，或满足可测量共识条件时允许 AI 自治**"，而不是二选一。这与 autonomy.policy 中 auditor `single-model` 降级问题同解：留痕 + 量化补偿，而非假装独立。

### A6. SSOT 机械检查 + precedence 文档骨架
来源: nop-entropy `check-doc-ssot.mjs` / `check-doc-links.mjs --strict`；nop-chaos-flux `docs/context/source-of-truth-and-precedence.md`。
冲突时哪个文档赢，这是 AGE 第一性问题，模板有理念无工具。flux 的 precedence 文档已被 3+ 项目复制，是事实标准，应进 `template/docs/context/` 成为第 4 件。检查脚本建议默认 **warn 档**（见 B1）。

### A7. quick-reference 模式
来源: nop-chaos-flux `docs/references/quick-reference.md`。
把高频类型/接口/模式压缩成单文件，避免每个会话重读多个源文件。直接省 token、降出错率，模板 `template/docs/` 加一个骨架占位即可。

### A8. 计划门禁 + 豁免登记制（registered exemptions）
来源: nop-app-erp/iot `check-plan-gates.mjs`、exemptions.txt / whitelist.yaml。
门禁产出"红名单"时必须配套登记表：存量红登记为债务可豁免，只拦**新增**红。多个项目独立收敛出同一模式，且与模板 `check-lessons-and-bugs.py` 的 grandfathering 思路同构——统一为模板级 "registered-exemption" 约定。注意这是**增量化严格**（存量容忍、增量把关），正是容错与把关的正确结合点。

## B. 模板自身需放宽或补弱（严格度校准）

### B1. gate 冷启动 warn 档
autonomy.policy 17 个 gate 全 `enforce`，对浅采用项目（kms 型）过陡。建议增加 `starter` profile：gate 降为 warn 并汇总报告，采用曲线两段式——先跑通、再收紧，与 install manifest 的 frontend/java profile 机制对齐。原则：**检查的默认姿态是提示而非阻断，阻断留给写入类破坏性行为**（writer-identity、path-guardrail 这类保持 enforce）。

### B2. provenance 机器降级为 opt-in
实证：`age-drift.mjs` / `consumer-ledger.mjs` / commit-plan 收据索引在所有非直系下游（大批轻量采用项目）都被丢弃；有项目甚至删掉 commit-plan 的一段收据豁免逻辑来简化。结论：溯源/收据机器没有在无上游模板关系的仓库里赚到自己的成本。模板应把它们标记为 opt-in profile（`full` vs `lite`），lite 只含 plan-status + doc guards 基础件。随之而来：这些工具在成为 opt-in 前需补齐基本测试（age-drift 无专属单测、commit-plan 最近仍在修 digest bug）。

### B3. AGENTS.md 规则退役/轮换机制
反例: 有深度采用项目的 AGENTS.md 从 63 行增至 155 行、硬规则 11→14 条，还出现同一段落重复两遍的编辑事故。规则只会增生不会退休，最终淹没 AGE 精髓的路由表。模板需要一条"规则也走生命周期"的元规则：新规则入册时检查是否有可退休的旧规则；AGENTS.md 行数超限时强制提炼而非追加。

### B4. 人工边界之外：模板自身的 app-neutrality 门禁
有模板型仓库实践"根 tools/docs 不得含任何特定应用内容，命中即 ERROR"的机械卫生门禁。AGE 仓库 template/ 是双受众仓（真实项目 + 纯净模板），这条门禁同样适用且成本极低。

## C. 小项（低成本顺手做）

- **模型名单点配置**：`missions/base.json` / manifest 硬编码 `glm-5.2`/`glm-4.6`，抽到单点配置文件，换模型不再散改。
- **auditor 单模型降级留痕**：`requireDistinctModel` 未满足时把事实写进收据，供 closure 审计加权。
- **跨仓权威引用模式**：工作区级共享权威文件（家族地图 + 手册锚点引用格式）、兄弟仓 references 相互引用而非复制——多仓场景模板完全没覆盖，值得写成一节指南。
- **模板 + 章节式本地追加**："整份拷贝 + 章节戳追加"的组合模式，比"改模板文件"更可维护，可作为 install-age 之外的手工路径推荐写法。

## D. 明确不做 / 降级（本期范围外或违反筛选原则）

- **plugin / mission-driver 双头收敛**：plugin 一段时间不需要，整体移出。
- **格式类收敛**（日志文件名统一、`backlog/` vs `roadmaps/` 目录名、收据文法去中文标点、onboarding 目录命名矛盾）：格式重要性远低于内容，全部降为"仅在顺手改到相关文件时一并处理"，不做专项。
- **三份 execute.md 合并**：属引擎资产，随 plugin 一起延后。

---

## 第一批实证结果（2026-12-20 回写）

> 来源: `docs/plans/template-tolerance-eval/2026-12-19-0000-template-tolerance-improvements-eval-plan.md` Phase 4；完整数据见 `docs/testing/tolerance-eval/results-batch1.md`（36+36 独立盲评会话，协议含噪声带修订）。

| 候选 | 每-任务裁决（fix-defect / add-feature / mini-plan） | 结论 |
| --- | --- | --- |
| A2 防欺骗三查 | revert / revert（缺陷回归 0→0.33） / revert（token +86%） | **回退** |
| A5 人工门禁共识措辞 | revert / revert / revert（token +261%） | **回退** |
| A7 quick-reference 骨架 | no-effect / revert（token +43.6%） / **keep**（缺陷 0.33→0，成功率 0.67→1.0，token +287%） | **边界案例，按宁缺毋滥回退**（最强后继候选，建议限定到 plan 型任务路由） |
| B1 starter gate profile | revert（−10.2% 不满足完全分离） / revert / revert | **回退**（fixture 无 gate 运行时，证据弱） |

**第一批零保留**——协议判据下的合法结论。三条超越单批的经验事实：(1) 模板规则增补在 workflow 重任务（mini-plan）上有可测的 token 成本（1.2M→最高 5.6M/次），任何后续候选必须声明 token 预算；(2) 三组实验各出现一次同一根因的"虚假验证声明"（声称更新了 codebase-map.md 但未交付），A2 规则文本未能抑制它——提示词级的"只报告实际写过的产物"可能是更有效的杠杆；(3) A5/B1 的机制在评测夹具中无 gate 运行时承载，其 A/B 数据只测了阅读成本，不构成否定证据。

---

## 第二批实证结果（2026-12-20 回写）

> 来源: `docs/plans/template-tolerance-eval/2026-12-20-0000-template-tolerance-improvements-batch2-plan.md`；协议 v2（n=1 筛选 + A8 新测对照臂）见 `docs/testing/tolerance-eval/protocol.md` §9；完整数据 `docs/testing/tolerance-eval/results-batch2.md`。

| 候选 | 筛选（n=1） | 终审（n=3） | 结论 |
| --- | --- | --- | --- |
| A7 范围化重试（≤30 行索引、仅 mini-plan 装配） | mini-plan **token 3.49× 超预算**（缺陷 0.33→0 仍复现） | 未进终审；其余任务装配与基线零差异（无测量意义） | **回退**——token 崩塌的驱动因素是 mini-plan runner 执行全量模板流程，不是索引内容大小 |
| A8 registered-exemptions 约定 | 3 任务全过（vs 新测债务对照臂） | mini-plan：缺陷 0.33→0、成功率 0.67→1.0、**token −58.6%**（1.13M vs 对照 2.73M）；另两臂零回归 | **保留并落模板面**（AGENTS.md 章节 + debt-register/registered-exemptions 骨架 + manifest） |
| A6 precedence 骨架 + doc-ssot warn | mini-plan token 5.04× 超预算 | 存活两臂：fix-defect 平、add-feature 缺陷回归 0→0.33 | **回退** |

结论与教训：A8 是两批中首个达标候选——其对照臂（含债务无约定）本身 mini-plan 成本升至 2.73M/次、并复现"被存量债务卡死"的失败模式，而约定使其回落到 1.13M 且缺陷清零；"存量红登记豁免、只拦新增红"从推断升级为实证。A7-scoped 的范围化假设被证伪：cost 由流程放大而非内容体积决定。A6 提示 precedence 类元文档在无冲突场景是净负担。
