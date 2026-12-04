# Java Performance Profiling And Iteration Prompt

Use this skill to run an evidence-first Java/JVM performance campaign — building a trustworthy measurement harness, collecting JFR/JMH profiles, planning prioritized optimizations, and iterating until flamegraphs converge.

Pair this skill with the matching diagnostic catalog when analyzing hotspots:
- Hot-path CPU, allocation amplification, regex, numeric math, serialization/DB, or algorithmic bottlenecks: `docs/skills/java/java-hotpath-allocation-and-algorithm-prompt.md`
- Memory boundedness, gradual leaks, shared singletons, locking, virtual-thread pinning, polling cliffs, or clocks: `docs/skills/java/java-memory-leak-and-concurrency-perf-prompt.md`

This skill complements `docs/skills/common/bug-diagnosis-prompt.md` (functional defects) and `docs/skills/java/backend-regression-audit-prompt.md` (closure regression checks). It never replaces owner docs or behavioral invariants: an optimization that alters semantics is a defect.

## Use When

- latency, throughput, CPU utilization, GC pause time, or heap allocation is unacceptable or regressed
- a full-codebase iterative `profile -> analyze -> plan -> optimize -> re-profile` campaign is requested until flamegraphs converge
- a change alters hot paths and requires before/after JFR proof without semantic drift

## Do Not Use When

- functional correctness is still broken (stabilize correctness first)
- the change is cold-path configuration or startup-only wiring with negligible runtime cost
- you only need a targeted static review of a hot loop or leak/lock surface without running a campaign (route directly to the specialized catalog prompt above)

## Project Customization Layer

<!-- Customize after copying: build/package commands, benchmark harness, subsystem matrix, corpora, scale envelopes, protected areas. -->

- Verification commands (from `docs/context/project-context.md`):
- Benchmark / profiling entry points (JMH, CLI harness, representative + skewed corpora):
- Subsystem coverage matrix (API/handler, service layer, DB/repository, queue/stream consumer, batch job, serializer, cache layer, parser/engine, CLI):
- Optional feature flags requiring enabled-mode benchmarks (tracing, coverage, profiling, audit logging):
- Declared scale envelopes (max input size, batch size, concurrency, latency SLA):
- Semantic invariants & golden/digest gates:
- Protected areas / non-goals (wire formats, immutable public APIs, persistence schemas):

## Required Inputs

- target modules, entry points, and realistic + worst-case (skewed/large) workloads
- owner docs defining behavioral invariants, public contracts, and scale envelopes
- current verification commands and test suites

---

## Step 1 — Build a Trustworthy Measurement Harness

Never optimize from static intuition alone. Static reading generates hypotheses; runtime profiling proves where CPU time and heap allocations actually go.

1. **Measure thread CPU time and heap allocations, not only wall clock**: on shared or loaded machines, wall-clock latency fluctuates wildly. Warmed-up in-process benchmarks using `ThreadMXBean.getCurrentThreadCpuTime()`, `com.sun.management.ThreadMXBean.getCurrentThreadAllocatedBytes()`, and `GarbageCollectorMXBean` stay stable under host load.
2. **Attach a zero-drift semantic digest**: every benchmark iteration must compute and print a deterministic digest over observable outputs (exit codes, output hashes, diagnostic/fact counts). Compare the digest before and after every change — any unexpected drift invalidates the round.
3. **Isolate masked downstream stages**: when an upstream stage (e.g., I/O or parsing) takes 80%+ of end-to-end time, build isolated harnesses (pre-loaded / pre-parsed inputs) for downstream stages so their hotspots surface in JFR instead of hiding in the noise floor.
4. **Enforce subsystem coverage before claiming convergence**: inventory every runtime subsystem in the codebase (e.g., API/handler, service layer, DB/repository, queue/stream consumer, batch job, serializer, cache layer, parser/engine, CLI) and verify each has a dedicated workload. Unprofiled subsystems regularly hide polynomial regressions; never declare full-repo convergence while subsystems remain unprofiled.
5. **Benchmark optional features in both disabled AND enabled modes**: verifying near-zero overhead when tracing, coverage, or audit logging is off does not protect enabled-mode execution. Always include an enabled-mode benchmark (`trace=on`, `coverage=on`, `audit=on`) to catch hidden `O(N^2)` snapshot copies or unbounded buffer growth.
6. **Include skewed and degenerate inputs**: uniform or single-channel benchmarks hide multi-order-of-magnitude cliffs (e.g., skewed multi-channel polling where one channel is idle, deeply nested includes, or repetitive inputs triggering polynomial blowups). Always pair typical workloads with extreme/skewed cases.
7. **Verify artifact freshness before measuring**: in multi-module Maven/Gradle projects, incremental test runners or uber-jar assembly scripts may silently consume stale module jars or stale local-repository snapshots (`~/.m2`). Refresh packaged/installed artifacts whenever cross-module code changes, and cross-check line numbers in JFR stack traces against live source to detect stale binaries immediately.
8. **Baseline comparability**: never compare a new measurement against a recorded number from another day or another machine state. Re-measure the old code under the identical protocol, alternating old/new runs (A-B-A) so drift from background host load cancels; when an unloaded machine is unavailable, alternation plus thread CPU time is the fallback, not a lower bar. For cross-round wall-clock tables, normalize against an anchor workload whose code path the round did not touch.
9. **Record steady state, not startup**: profile after warm-up inside one JVM. Starting a fresh JVM per recording over-represents class loading, interpretation, and first-execution work, and the distortion grows as each recording gets shorter.
10. **Match the metric to the optimization**: before planning a change, name the measurement that can observe it. Removing a guard check, a field read, or a method dispatch may save real time while producing no samples in a profiler view that attributes cost to the callee body; such a change needs wall-clock or thread CPU time as its criterion, not a profile share.
11. **Exhaust in-repo measurement channels and real corpora before building synthetic workloads**: a repository that already ships a sanctioned timing harness and real test corpora (a dedicated benchmark/batch-run script plus the application's own test suites) has solved workload realism, input contracts, and case-count assertions already. Synthetic self-written loads (hand-rolled compute loops, generated big files) amplify the one dimension their author designed for — in one real campaign, a synthetic compute loop made an arithmetic codec look like the dominant cost while the real workload attributed most CPU samples to front-end parsing. Route: real-workload end-to-end numbers are the primary evidence; synthetic microbenches answer only the isolated sub-question they were designed for (e.g., single-statement dispatch throughput) and are never extrapolated to whole-system conclusions.
12. **Defeat process-level memoization in benchmark protocols**: engines that memoize expensive derived artifacts (parsed units, loaded modules, compiled forms) keyed by `(path, content-digest)` turn every iteration after the first into a cache hit — you end up measuring cache lookup plus digesting, not parsing. Detect this by a size sweep (time must scale with input size; a flat line across 4x file growth means you are timing the cache) and defeat it by rotating byte-identical copies across distinct paths per iteration. The same trap applies across harness runs: a first run pays cold caches and JIT, later runs are warm steady state — report which one you measured and never mix them in one table.

---

## Step 2 — Collect JFR / Profiler Evidence

- **JDK Flight Recorder (default, zero external deps)**:
  ```bash
  java -XX:StartFlightRecording=filename=profile.jfr,settings=profile -cp ... MainClass ...
  jfr view --width 160 hot-methods profile.jfr
  jfr view --width 160 allocation-by-site profile.jfr
  ```
- **Aggregate inclusive and nearest-application frames**: leaf views (`jfr view hot-methods`) often point inside JDK internals (`HashMap.putVal`, `StringLatin1.toUpperCase`, `Pattern$BmpCharPropertyGreedy.match`). Parse `jdk.ExecutionSample` and `jdk.ObjectAllocationSample` / TLAB events via `jdk.jfr.consumer.RecordingFile` to attribute CPU samples and allocated bytes to the **nearest application frame**, **inclusive application frame**, and **top collapsed stacks**.
- **Account for blocked and waiting time (JFR CPU sampling blind spot)**: `jdk.ExecutionSample` samples *running* threads only — lock contention, connection-pool starvation, and blocking I/O waits are invisible in CPU `hot-methods` flamegraphs. Whenever wall-clock time greatly exceeds CPU time or concurrency stalls, inspect `jfr view lock-events profile.jfr` (`jdk.JavaMonitorEnter` / `jdk.ThreadPark`), `jcmd <pid> Thread.print`, or `async-profiler -e wall`, and consult `docs/skills/java/java-memory-leak-and-concurrency-perf-prompt.md`.
- **Complementary tools**: use JMH (`-prof gc`, warmup + measurement forks, `@Param` sweeps; note JDK 23+ disables implicit annotation processing by default and recent `maven-compiler-plugin` configurations require explicit `annotationProcessorPaths` for JMH processors) for nanosecond microbenchmarks; use `async-profiler` or Linux `perf stat` when JNI, safepoints, branch misses, or CPU cache misses matter.
- **State the unit of every share, and keep it across rounds**: report leaf (self) and inclusive shares separately and never switch between them when comparing rounds. Do not count one sample once per frame depth (a callee frame and the caller frame directly above it are the same sample). When a share moves, attribute it to source lines (`line: N` of the top frames) before drawing conclusions; a method name alone hides which of its branches grew.
- **Respect JIT inlining**: C2 inlines hot callees into their callers, so a frame can vanish from the stack and its samples fold into the caller. A share that looks unchanged after a fix may be the sum of two formerly separate frames; re-derive frame boundaries before comparing.
- **Enforce a sample floor**: below roughly 30 execution samples per workload, a single sample is several percent and a share cannot be ruled on. Collect more iterations in the same JVM instead of concluding.
- **Cross-check with static pre-scans**: combine JFR attribution with the targeted static `grep` checks in the hot-path and leak/concurrency companion prompts to uncover cold-in-current-bench hazards (e.g., rare-path regexes, unbounded maps, or leak-fix regressions).

---

## Step 3 — Iterative Keep / Revert / Convergence Loop

Run bounded rounds: **Profile -> Write Analysis -> Plan -> Optimize -> Verify (tests + full build + digest) -> Re-profile**.

1. **Prioritize by quantified impact**: attack P0 algorithmic blowups (`O(N^2)`–`O(N^4)`), enabled-mode cliffs, and dominant allocation/CPU centers first; micro-optimizations come only after macro bottlenecks are cleared.
2. **Keep rule**: retain a change only when verified improvement exceeds measurement noise (default threshold: `>= 2%` on the target metric), untouched benchmarks stay within the noise band, and all semantic digests match byte-for-byte. The improvement must also be explainable by the mechanism: the measured workload has to execute the changed path, and the moved metric has to be one that path can affect. An unexplained gain is treated as noise until reproduced. For caches and pre-computation, check the hit rate on the target workload first; a cache that never hits is pure overhead (lookup plus probe) and must be reverted.
   - **Classify the change before applying the threshold**: the `>= 2%` rule governs changes whose claim is a measurable speedup on the target workload. Structural-hygiene changes — cross-consumer static sharing of read-only derived artifacts, memoizing regex/spec compilation, hoisting per-call compiles to constants — have gains that are functions of corpus size, unit count, and process lifetime, not of one snapshot. Admit those on **mechanism correctness + zero behavioral regression** (value immutability proof, concurrent container for parallel consumers, eviction-coupling so freshness contracts hold, guard tests green), record the expected-gain model, and treat a single unchanged wall-clock snapshot as insufficient grounds to reject. Conversely, never promote a hygiene change into a claimed speedup without the measured evidence the claim implies.
3. **Revert rule**: revert regressions immediately — caching, indirection, or pooling can make hot micro-paths *slower* than recomputation (for example, cache synchronization or composite-key allocation exceeding recomputation, or pre-encode interface dispatch exceeding direct encoding on tiny payloads). Record reverted candidates and why so later rounds do not re-try them.
4. **Sweep siblings, not single call sites**: whenever profiling exposes an anti-pattern (e.g., inline `String.matches`, per-line `HashSet` rebuilding, or `TreeSet<Integer>` line counting), grep the entire codebase for all sibling occurrences and fix the class of problem cleanly.
5. **Re-profile after every major layer peels off**: removing an 80%–99% dominant bottleneck exposes secondary 20%–50% bottlenecks previously buried in the noise floor (for example, after eliminating a `BigDecimal` arithmetic sink, `compareTo` on loop conditions or cache-key boxing often surfaces at 20%+). Keep iterating until the peeled flamegraph itself flattens.
6. **Convergence stop criterion**: stop iterating only when:
   - every in-scope subsystem (including enabled-mode optional features) has been profiled,
   - a fresh JFR pass shows no remaining low-risk candidate `>= 2%` on CPU or allocation (and no unexplained wall-clock vs CPU gap), and
   - remaining cost is either irreducible domain work (charset decoding, final result/output construction, required immutable value semantics, external runtime/DB engines) or deferred architectural/format changes (logged with quantified share and re-open triggers).
7. **Adjudicate through an exemption ledger, not a raw threshold**: in interpreters, compilers, rule engines, and other dispatch-heavy code, structural frames (the main dispatch switch, the statement/production loop, AST node lookups) and semantic frames (the numeric model, required encoding) stay far above any percentage threshold no matter how much is optimized. A flat `>= 2%` stop rule can therefore never be met. Judge convergence per workload as follows:
   - subtract the frames/source-line regions that are exempt, then require no **non-exempt** region at or above the threshold;
   - list every exemption explicitly with its anchor (`file:line` or frame) and its reason (architecturally inherent under the current design, or required by the language/format semantics), so a reviewer can challenge each one;
   - admit an exemption only after the cheaper alternatives are ruled out (hoisting loop-invariants, collapsing repeated calls, removing dead branches); a hot frame is not "inherent" merely because its work is needed once per element, if it is currently done more than once;
   - record what would reopen it (a design change, a numeric-model change) with the quantified share.

---

## Output & Deliverables

1. **Analysis report** (stored under `docs/analysis/`):
   - Environment & measurement protocol (JDK, host load, warmup/measure iterations, CPU/alloc/GC metrics, semantic digests).
   - Subsystem coverage matrix + baseline table across representative, isolated, enabled-mode, and extreme/skewed workloads.
   - JFR CPU, allocation, and (where applicable) wall/lock hotspot breakdown with exact `file:line` anchors and root causes.
   - Prioritized P0–P3 optimization matrix separating zero-drift wins from architectural/format changes.
2. **Execution plan** (under `docs/plans/<roadmap-slug>/`):
   - Phased edits grouped by module/surface, with exact unit-test, artifact-refresh (`mvn install`/uber-jar), full verification gate, and digest-parity criteria.
3. **Iteration ledger & convergence verdict** (appended to the analysis report):
   - Per-round before/after metrics (CPU, allocated MB, GC, digest parity) and keep/revert/deferred dispositions.
   - Final JFR convergence evidence across all covered subsystems proving no `>= 2%` low-risk hotspot remains, plus deferred candidates with explicit re-open triggers.
   - The exemption ledger with anchors and reasons, and the per-workload non-exempt maximum that the verdict rests on.
