# Java Performance Diagnosis And Optimization Prompt

Use this skill for systematic Java/JVM performance profiling, root-cause diagnosis, and iterative optimization — covering backend services, stream/batch engines, parsers, interpreters, static analyzers, and CLI tools.

This skill complements `docs/skills/common/bug-diagnosis-prompt.md` (functional defects) and `docs/skills/java/backend-regression-audit-prompt.md` (closure regression checks). It never replaces owner docs or behavioral invariants: an optimization that alters semantics is a defect.

## Use When

- latency, throughput, CPU utilization, GC pause time, or heap allocation is unacceptable or regressed
- a module handles high-frequency hot paths (per-request, per-record, per-line, per-token) or large inputs and needs proactive performance auditing
- an iterative profile -> plan -> optimize -> re-profile campaign is requested until flamegraphs converge
- a change introduces caches, regexes, serialization, batch pipelines, or concurrency primitives on hot paths

## Do Not Use When

- the change is cold-path configuration, startup-only wiring with negligible cost, or pure feature work with no performance risk
- functional correctness is still broken (stabilize correctness first)

## Project Customization Layer

<!-- Customize after copying: build/package commands, benchmark harness, representative & skewed corpora, scale envelopes, protected areas. -->

- Verification commands (from `docs/context/project-context.md`):
- Benchmark / profiling entry points (JMH, CLI harness, representative corpus):
- Declared scale envelopes (max file size, batch size, concurrency, latency SLA):
- Semantic invariants & golden/digest gates:
- Protected areas / non-goals (wire formats, immutable public APIs, persistence schemas):

## Required Inputs

- target modules, entry points, and realistic + worst-case (skewed/large) workloads
- owner docs defining behavioral invariants, public contracts, and scale envelopes
- current verification commands and test suites

---

## Part 1 — Evidence-First Profiling & Iteration Protocol

Never optimize from static intuition alone. Static reading finds hypotheses; runtime profiling proves where CPU time and heap allocations actually go.

### 1. Build a Trustworthy Measurement Harness

1. **Measure CPU time and heap allocation, not only wall clock**: on shared or loaded machines, wall-clock latency fluctuates wildly. In-process warmed-up benchmarks using `ThreadMXBean.getCurrentThreadCpuTime()`, `com.sun.management.ThreadMXBean.getCurrentThreadAllocatedBytes()`, and `GarbageCollectorMXBean` stay stable under host load.
2. **Attach a zero-drift semantic digest**: every benchmark iteration must compute and print a deterministic digest over observable outputs (exit codes, output hashes, diagnostic/fact counts). Compare the digest before and after every change — any unexpected drift invalidates the round.
3. **Isolate masked downstream stages**: if an upstream stage (e.g., I/O or parsing) takes 85%+ of end-to-end time, build isolated harnesses (pre-loaded / pre-parsed inputs) for downstream stages so their hotspots are visible in JFR rather than hidden in the noise floor.
4. **Include skewed and degenerate inputs**: uniform or single-channel benchmarks hide multi-order-of-magnitude cliffs (e.g., skewed multi-channel polling where one channel is idle/finished, or repetitive inputs that trigger polynomial blowups). Always pair typical workloads with extreme/skewed cases.
5. **Verify artifact freshness before measuring**: in multi-module Maven/Gradle projects, incremental test runners or uber-jar assembly scripts may silently consume stale module jars or stale local-repository snapshots (`~/.m2`). Refresh packaged/installed artifacts whenever cross-module code changes; cross-check line numbers in JFR stack traces against live source to catch stale binaries immediately. Note that a single-module `-pl <module>` test invocation resolves *upstream* modules from the local repository, so timings and JFR stacks may describe stale binaries — use the reactor build (e.g. `-am test-compile` plus the test goal) whenever the measurement must reflect the current tree.
6. **Wall-clock numbers compare only as same-session alternating A/B**: same-machine wall clock can drift by several-fold across sessions, so fixed wall-clock thresholds misfire and cross-session absolute ratios are meaningless. Compare only alternating A/B runs from one session on one machine, use medians of several samples, derive the noise band from a same-session residual pair, and keep end-to-end corpus runs record-only unless that protocol holds.
7. **Disable instrumentation while measuring**: coverage agents, debug probes and assertion hooks distort CPU and allocation profiles — run benchmark probes with coverage disabled, and take a separate capture round only when a JFR profile is needed.

### 2. Collect JFR / Profiler Evidence

- **JDK Flight Recorder (default, zero external deps)**:
  ```bash
  java -XX:StartFlightRecording=filename=profile.jfr,settings=profile -cp ... MainClass ...
  jfr view --width 160 hot-methods profile.jfr
  jfr view --width 160 allocation-by-site profile.jfr
  ```
- **Aggregate inclusive and nearest-project frames**: leaf views (`jfr view hot-methods`) often point at JDK internals (`HashMap.putVal`, `StringLatin1.toUpperCase`, `Pattern$BmpCharPropertyGreedy.match`). Parse `jdk.ExecutionSample` and `jdk.ObjectAllocationSample` / TLAB events via `jdk.jfr.consumer.RecordingFile` to attribute CPU samples and allocated bytes to the **nearest application frame** and **inclusive application frame**.
- **Complementary tools**: use JMH (`-prof gc`, warmup + measurement forks, `@Param` sweeps; on JDK 23+ wire explicit `annotationProcessorPaths` for JMH processors) for nanosecond microbenchmarks; use `async-profiler` or Linux `perf stat` when JNI, safepoints, branch misses, or CPU cache misses matter.

### 3. Iterative Keep / Revert / Convergence Loop

Run bounded rounds: **Profile -> Write Analysis -> Plan -> Optimize -> Verify (tests + digest) -> Re-profile**:

1. **Prioritize by quantified impact**: attack P0 algorithmic blowups ($O(N^2)$–$O(N^4)$) and dominant allocation/CPU centers first; micro-optimizations come only after macro bottlenecks are cleared.
2. **Keep rule**: retain a change only when verified improvement exceeds measurement noise (default threshold: `>= 2%` on the target metric) and untouched benchmarks stay within the noise band with identical semantic digests.
3. **Revert rule**: revert regressions immediately — caching, indirection, or pooling can make hot micro-paths *slower* than recomputation (for example, cache synchronization overhead exceeding live-reference reconstruction, or pre-encode interface dispatch exceeding direct encoding on tiny payloads). Record reverted candidates and why so subsequent rounds do not re-try them.
4. **Sweep siblings, not single call sites**: whenever profiling exposes an anti-pattern (e.g., inline regex compilation or per-line `HashSet` rebuilding), grep the entire codebase for all sibling occurrences and fix the class of problem cleanly.
5. **Convergence stop criterion**: stop iterating when a fresh JFR pass shows no remaining low-risk candidate `>= 2%` and remaining time/allocations are either irreducible domain work (charset decoding, final output/IR construction, required immutable value math) or deferred architectural/format changes (logged with quantified share and re-open conditions).

---

## Part 2 — Java Performance Bottleneck Diagnostic Catalog

Use this catalog during both static source inspection and JFR root-cause attribution.

### 1. Regular Expressions (`java.util.regex`) — Primary Java Bottleneck

Regular expressions are one of the highest-frequency sources of hidden CPU burn and allocation amplification in Java codebases.

- **Hidden compilation on every call**: `String.matches(regex)`, `String.replaceAll(regex, rep)`, `String.replaceFirst(regex, rep)`, multi-character `String.split(regex)`, and inline `Pattern.compile(...)` inside methods/loops compile a fresh `Pattern` (NFA nodes + Boyer-Moore tables) and allocate a `Matcher` + `int[]` group buffers on every invocation.
- **Unnecessary regex for simple lexical checks**: matching fixed shapes (`\d+`, `[+-]?\d+(\.\d+)?`, `PREFIX-\d{4}`, `\s+`, identifier prefixes, trailing delimiters) via regex allocates `Matcher` objects even when `Pattern` is static `final`.
- **Catastrophic backtracking (ReDoS / latency spikes)**: greedy wildcards (`(?s).*...`) or nested quantifiers on long or malformed inputs stall threads exponentially.
- **Missing cheap pre-filters**: invoking a `Pattern` unconditionally on every line/expression when 95%+ of inputs lack the trigger character (e.g., running an `*IN` normalization regex whenever `*` appears, hitting every multiplication `a * b`).

**Fixes**:
- Replace trivial shape checks, whitespace collapsing (`replaceAll("\\s+", " ").trim()`), prefix/head token extraction, and single-delimiter splits with zero-allocation character loops (`charAt`, `indexOf`, `regionMatches`, `Integer.parseInt(s, start, end, 10)`).
- For genuinely complex patterns, hoist to `private static final Pattern` and guard `matcher(s)` behind a cheap `indexOf` / length / first-character check.
- Avoid backtracking wildcards; anchor patterns or use possessive quantifiers and bound input lengths on untrusted text.

```java
// Anti-pattern: compiles regex + allocates Matcher/String on every call
if (code.matches("APP-\\d{4}")) { ... }
String norm = raw.replaceAll("\\s+", " ").trim();

// Preferred: zero-regex char scan & zero-copy fast path when already clean
static boolean isAppCode(String s) {
    if (s == null || s.length() != 8 || !s.startsWith("APP-")) return false;
    for (int i = 4; i < 8; i++) {
        char c = s.charAt(i);
        if (c < '0' || c > '9') return false;
    }
    return true;
}
```

### 2. Heap Allocation Amplification & GC Churn

High allocation rates (e.g., 100×–300× input byte size) dominate both CPU (allocation + copying) and GC latency even when objects die young.

- **Per-item rebuilding of constant structures**: constructing a constant `Set`/`Map` via `entries.stream().map(...).collect(Collectors.toSet())` inside a per-line or per-record loop; calling `MyEnum.values()` inside lookups (clones the enum array on every call); re-parsing immutable classpath YAML/JSON/rule catalogs or re-probing `CharsetEncoder` capabilities on every request -> hoist to `static final` immutable maps/sets/singletons or bounded caches.
- **Non-zero cost of disabled observability**: building trace strings, `LinkedHashMap` event payloads, `String.valueOf(id)`, or `Duration` objects *before* checking whether tracing, logging, metrics, or coverage is enabled. Checking `probe != null` is insufficient when a no-op singleton is attached — check `probe.enabled()` / `recorder == null` / `logger.isDebugEnabled()` *before* formatting arguments.
- **Boxing and wrapper churn in hot loops**:
  - Returning `Optional<V>` from internal hot-path map lookups -> provide a package-private `getOrNull` fast path for internal callers.
  - Using `Objects.hash(a, b, c)` in hot `hashCode()` methods -> allocates an `Object[]` varargs array plus boxed primitives; hand-write `31 * result + ...` (or precompute hash on immutable value objects).
  - Using `List<Boolean>` / boxed `Long` accumulators or `new String[]{...}` / `new int[2]` / `List.of(...)` inside tight loops -> use primitive locals, packed `int`/`long`, or static constants.
  - Allocating fresh stateless outcome records (`new Outcome(true, null, List.of())`) -> share a `static final` singleton.
- **String and buffer waste**:
  - `toUpperCase()` / `stripLeading()` solely to test a prefix -> use index skipping + `regionMatches(true, ...)`.
  - Un-sized `new StringBuilder()` growing repeatedly for large outputs -> estimate initial capacity (`items.size() * avgLen`) or use fixed `char[]` buffers for fixed-width records.
  - `String.format(...)` in hot loops (allocates a `Formatter` and parses the format string every call) -> use prebuilt lookup tables or direct `StringBuilder` appends.
  - Unconditional padding/copying (e.g., `padToFixed`) when length already equals target length -> return the input `String` directly.
  - Exception-driven control flow (`try { parse / tokenize } catch`) on common inputs -> `Throwable.fillInStackTrace()` is orders of magnitude slower than returning `null`/boolean. The same holds for comparator/lookup fallbacks that throw on uncommon values and catch to substitute a default: replace with a prebuilt lookup table (e.g. a 256-entry `int[]` with reserved slots for out-of-table values), which also removes the per-value switch/range cascade.
  - Per-node reflective introspection during tree walks: calling `getClass().getRecordComponents()` clones the component array and accessor invocation adds reflective dispatch on *every* node of *every* pass -> cache a class-keyed accessor plan (`ClassValue` holding cached component/`MethodHandle` arrays) and skip only provably leaf component types (primitives, `String`, enums, boxed valuetypes, `BigDecimal`). Keep interface/collection/record components in the plan so "newly added fields are covered automatically" contracts survive.

### 3. Algorithmic Complexity & Redundant Multi-Pass Processing

- **Hidden polynomial loops ($O(N^2)$ – $O(N^4)$)**:
  - **All-pairs subsumption / maximal-munch deduplication**: comparing every candidate against every other candidate (often while concatenating string keys inside the inner loop!). Exploit strict partial orders: partition by independent keys (e.g., domain pair), sort by descending size, and check each candidate *only* against already-accepted maximal elements.
  - **Linear membership scans inside loops**: `list.contains(item)` (especially on records with deep `equals`) for scope lookup, catalog validation, or label/reference cross-checks -> prebuild `HashMap`/`HashSet` indices once.
  - **Fake-progress fixpoint loops**: setting `progressed = true` whenever a candidate list is non-empty even when every insertion was an idempotent duplicate, while copying full tables (`List.copyOf`) on each pass -> progress only on genuinely new entries and maintain an incremental index.
  - **Repeated whole-collection RMW**: `get` -> append 1 item -> full re-serialize -> `put` (or `List.copyOf` on every read/append) turning an $O(N)$ batch/window into $O(N^2)$.
- **Multi-pass pipeline redundancy**:
  - Splitting text into lines -> normalizing -> re-joining with `StringBuilder` -> re-splitting and re-scanning in the next stage -> pass normalized line arrays directly.
  - Extracting or parsing the same statement/record/AST across N validators or running the same graph/def-use/metadata resolver multiple times inside a composite assembler -> extract/compute once and pass intermediates via overloads; cache immutable parsed ASTs/compiled expressions in bounded caches; lazily cache typed views on immutable IR containers instead of re-streaming and sorting on every call.
- **Over-fetching / over-encoding**: encoding an entire record just to take a key prefix; deserializing full snapshots only to read IDs; repeating metadata/catalog queries (`tableExists()`) on every read/write; running `Files.list` / `Files.isRegularFile` inside nested loops without per-run directory caching.

### 4. Numeric, Finite-Domain & Data-Structure Traps

- **`BigDecimal` / `BigInteger` overhead**:
  - Recomputing bounded powers (`BigInteger.TEN.pow(digits).subtract(ONE)` for fixed digit limits) -> precompute a `static final BigInteger[]` table.
  - Discarding an already-scaled `BigDecimal` to extract `unscaledValue()`, re-check bounds, and construct a duplicate `BigDecimal` -> add a package-private constructor accepting the validated `BigDecimal`.
  - Dividing with an oversized `MathContext` (e.g., 80 digits) only to truncate immediately with `setScale(targetScale, RoundingMode.DOWN)` -> divide directly at `targetScale` when mathematically equivalent under the domain rounding rule.
  - Re-parsing immutable numeric literals (`"0"`, `"1"`, `"100"`) inside loops -> cache in a bounded `ConcurrentHashMap`.
- **Finite domains without Flyweights or bitmasks**: allocating fresh value objects and polling a `HashMap` in a loop over a small fixed set of flags/indicators -> prebuild Flyweight arrays and maintain a primitive `int`/`long` bitmask for $O(1)$ aggregate checks (`mask != 0`).
- **Expensive composite map keys**: concatenating 4–6 strings to build a deduplication/lookup key in inner loops -> intern strings to integer IDs and use compact primitive-field records or packed `long` keys.

### 5. Memory Boundedness, Streaming vs Batching & Leaks

- **Batching is not streaming**: splitting work into parallel batches while accumulating all batch outputs into a single in-memory `List` before persisting still holds 100% of data in heap (OOM at scale). True streaming processes, persists/emits, and releases each batch before starting the next; check whether peak in-memory data stays bounded by one batch.
- **Unbounded static or concurrent maps**: static `ConcurrentHashMap<Session, Counter>`, per-record tracking maps, or rate-limit/cooldown `Map<dynamicId, timestamp>` where keys are unbounded and never removed leak permanently until OOM.
  - Derive sequence numbers from the owning object when possible instead of holding an external static map.
  - Remove entries on *every* terminal path (success, error, dead-letter, cancel, `finally`).
  - For periodic warning deduplication, prefer round-diff snapshots (bounded by current active set) or TTL caches over forever-growing timestamp maps.
  - **Lock-map removal caution**: never blindly `remove()` a per-key lock object from a `ConcurrentHashMap` while another thread may concurrently acquire or hold it (breaks single-flight mutual exclusion); use bounded striping or reference-counted cleanup instead.
- **Stateful reused singletons**: singleton parsers/lexers/formatters keeping an instance `List<Diagnostic>` that is never cleared cause $O(N^2)$ copies, memory retention, and concurrency bugs -> keep them stateless and pass per-call sinks.
- **Unbounded trace/observation logs**: cap diagnostic/observation buffers or pass a discarding sentinel list when the caller ignores step-by-step observations.

### 6. Concurrency, Locking & Clock Discipline

- **Coarse locks & blocking I/O under locks**: avoid singleton `synchronized` methods or fair `Semaphore` acquisitions on every record; never perform DB writes, disk I/O, or RPC fan-out while holding a monitor/lock.
- **Skewed multi-channel polling**: never sleep/block per empty channel inside a multi-channel poll loop — poll all channels non-blocking first, and park once only after a full empty sweep.
- **Clocks**: use monotonic `System.nanoTime()` for elapsed duration, leases, rate-limit windows, and timeouts (never `System.currentTimeMillis()`, which breaks on NTP jumps). Avoid redundant `nanoTime()` reads per record when metrics/liveness hooks are no-op.
- **Unnecessary atomics / synchronization**: prefer plain fields on strictly thread-confined objects; avoid holding locks across stateless work.

### 7. Parser Generators & Grammars

- **Leading predicates in lexer rules defeat DFA start-state caching**: a semantic predicate at the head of a lexer rule makes the start-state closure carry a semantic context, so the simulator never caches the start state (`dfa.s0` stays null) — every token re-runs the full ATN start-state closure, and under parallel parsing every thread serializes on the DFA's monitor. This is frequently the single largest frontend cost while being invisible in naive source review. Fix pattern: move the predicate behind the first consumed character, or replace the toggle with a post-lexical token adjustment that provably preserves token boundaries, position bookkeeping (line/column), and every boundary shape (incomplete exponent, EOF, adjacent separators); verify with a boundary equivalence suite.
- **Per-compilation simulator/DFA rebuilds**: constructing fresh simulator, DFA array and prediction cache per compilation unit pays full ATN-to-DFA construction each time — amortize deliberately, and document why cross-unit sharing is refused when pollution semantics require fresh state. Watch the fast-path→full-path fallback rate: grammar ambiguities that force fallback multiply the same cost again.
- **Parallel frontends serialize on shared DFA caches**: when CPU is idle but wall clock is high, suspect lock contention in the generated lexer/parser cache; the only legitimate fix is to remove the cache-miss cause (typically the leading predicate) — never patch third-party runtime internals.

### 8. Interpreters & VM-Style Execution Engines

- **Per-access re-derivation of static metadata**: re-parsing declarative description strings, re-walking parent chains, or recomputing canonical forms on every field access turns an *inline-cache hit* into a regex-and-allocation storm. Precompute all immutable entry metadata once at construction; cache derived handles tagged with a layout epoch and invalidate on relayout.
- **Cache correctness is a dual-side contract**: gate **both** the read and the write of a cached handle (only when the owning layout is clean and the entry is layout-static); never cache entries whose span derives from mutable runtime state (their diagnostics and values must stay live), and never write while a relayout is pending (a stale cached handle poisons every post-layout read). Program/frame switches must invalidate caches keyed on names alone.
- **Program-level static indexes**: entry/exit ranges, transfer-target tables, body-end sentinels and per-block membership are per-program constants — build them once into an immutable index (size-guard sentinel values such as `-1` and end-of-program) instead of scanning all instructions on every call/return/iteration.
- **Diagnostics on hot instructions must be lazy**: keep ring windows in primitives; render summaries only when a failure actually consumes them; stringify source anchors on first write rather than per step; and once a long-run observation threshold activates, the activated path must itself be allocation-free (primitive key tables, no per-step map building).

### 9. Dataflow / Fixpoint Analytics

- **Sets-of-records state → dense integers + `BitSet` + layered-round worklist**: per-node set unions with `removeIf`/`equals` plus full-map copies per round collapse into gen/kill bit sets over deterministically numbered facts and a dirty-node queue. Pin the equivalence contract **before** rewriting: **Jacobi snapshot reads only** (read the previous round's OUTs — Gauss-Seidel changes the round count, the degraded partial result, and the budget-exhaustion point); convergence requires a changeless confirming round; budget exhaustion returns the last completed round's state; output restoration must reuse the existing canonical ordering.
- **Change detection via string rendering**: building a string key over the whole state per node per round → structural `equals` on the state record (verify first that the key has a single, change-detection-only call site).
- **Fixpoint double-scan**: a stability predicate that internally re-runs the transfer function doubles the cost every round — fold a `changed` flag into the loop carrier instead of switching solver forms, because solver form changes move budget-exhaustion semantics.
- **Accessor copies on read-only stores**: `List.copyOf(set)` inside every accessor of an immutable store → constructor-frozen views (when snapshotting in the constructor, register the theoretical builder-reuse semantics change).

---

## Part 3 — Fast Static Pre-Scan (`grep` Candidates)

Run these quick scans alongside JFR (use them only to shortlist suspects — never report findings without profiling or complexity proof):

```bash
# Inline regex compilation & hidden regex calls
grep -rn --include="*.java" -E "Pattern\.compile|\.matches\(|\.replaceAll\(|\.replaceFirst\(|\.split\(" src/main/java

# Potential hot-path allocations (Stream collect, enum values, String.format, Objects.hash, BigInteger.pow)
grep -rn --include="*.java" -E "Collectors\.to(Set|List|Map)|\.values\(\)|String\.format\(|Objects\.hash\(|TEN\.pow\(" src/main/java

# Potential unbounded maps, stateful static collections, or blocking I/O in loops
grep -rn --include="*.java" -E "static final .*Map|ConcurrentHashMap|readAllBytes|Files\.list|newDirectoryStream" src/main/java

# Per-node reflective record introspection during tree walks
grep -rn --include="*.java" -E "getRecordComponents\(\)|RecordComponent" src/main/java

# Lexer rules that start with a semantic predicate (blocks DFA caching; generated-parser projects)
grep -rn --include="*.g4" -E ":\s*\{\s*!?[A-Za-z_]" src/main/antlr4
```

---

## Output & Deliverables

1. **Analysis report** (stored under `docs/analysis/`):
   - Environment & measurement protocol (JDK, host load, warmup/measure iterations, CPU/alloc/GC metrics, semantic digest).
   - Baseline table across representative + isolated + extreme/skewed workloads.
   - JFR CPU & allocation hotspot breakdown with exact `file:line` anchors and root causes.
   - Prioritized P0–P3 optimization matrix (separate low-risk zero-drift wins from format/architecture changes).
2. **Execution plan** (under `docs/plans/<roadmap-slug>/`):
   - Phased edits grouped by module/surface, with exact test, packaging/install, and digest-parity gates.
3. **Iteration ledger & convergence verdict** (appended to the analysis report):
   - Per-round before/after metrics (CPU, allocated MB, GC, digest parity) and keep/revert/deferred dispositions.
   - Final JFR convergence evidence proving no `>= 2%` low-risk hotspot remains, plus deferred candidates with re-open triggers.
