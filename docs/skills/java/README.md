# Java Shelf

Skills for Java backend systems, JVM engines, and CLI tools. Starter set — extend from the project's real recurring audit needs, and prune what you do not use.

| Skill | One-liner |
| --- | --- |
| `api-and-transaction-design-review-prompt.md` | challenge an API/transaction design on contract, consistency, and compatibility before implementation |
| `backend-regression-audit-prompt.md` | audit a backend change for behavioral and data regressions before closure |
| `java-performance-profiling-and-iteration-prompt.md` | run a JFR/JMH profiling and keep/revert optimization campaign across all subsystems and enabled feature modes until convergence |
| `java-hotpath-allocation-and-algorithm-prompt.md` | audit and optimize Java hot-path CPU, allocation churn, regexes, fixed-point numeric math, DB/serialization, and polynomial loops |
| `java-memory-leak-and-concurrency-perf-prompt.md` | audit Java streaming memory bounds, leaks (including anti-leak defensive-copy traps), stateful singletons, locks/pinning, polling, and clocks |

## Project Customization Layer

Before first use, add to each prompt's customization section: framework/stack versions, transaction and isolation conventions, error-taxonomy doc, API compatibility policy, data-migration rules, and the project's known backend failure modes.
