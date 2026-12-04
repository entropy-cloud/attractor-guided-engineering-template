# Java Hot-Path Allocation And Algorithm Audit Prompt

Use this skill to diagnose and eliminate hot-path CPU burn, heap allocation amplification, regex compilation, numeric boxing, serialization/DB amplification, and polynomial algorithmic bottlenecks in Java codebases — covering Java backend services, stream/batch pipelines, JVM engines, and CLI tools.

Use `docs/skills/java/java-performance-profiling-and-iteration-prompt.md` for the JFR/JMH measurement harness and keep/revert convergence protocol; use `docs/skills/java/java-memory-leak-and-concurrency-perf-prompt.md` for memory boundedness, leaks, locks, and clock hazards.

## Use When

- JFR profiling attributes high CPU or allocation share to parsing, analysis, expression evaluation, serialization, DB/HTTP adapters, codegen, or tight per-request/per-record/per-line/per-token loops
- conducting a proactive hot-path source audit across modules before or alongside JFR profiling
- reviewing a PR that adds regexes, streams, caches, numeric conversions, DB queries, or collection transformations inside high-frequency loops

## Do Not Use When

- the issue is OOM, gradual heap growth, thread contention, or polling stalls (use `docs/skills/java/java-memory-leak-and-concurrency-perf-prompt.md`)
- the code is cold-path startup/config with negligible call frequency

## Project Customization Layer

<!-- Customize after copying: hot-path modules, immutable value contracts, scale envelopes, digest/golden verification gates. -->

- Hot-path modules & entry points:
- Immutable value / public API invariants that must stay untouched:
- Verification commands & digest gates (from `docs/context/project-context.md`):

## Required Inputs

- hot-path modules or JFR hotspot attribution (`file:line` stacks)
- owner docs defining value semantics, rounding rules, and public API invariants
- current verification commands and semantic digest / golden gates

---

## 1. Regular Expressions (`java.util.regex`) — Primary Java Bottleneck

- **Hidden compilation per call**: `String.matches`, `String.replaceAll`, `String.replaceFirst`, multi-char `String.split`, and inline `Pattern.compile` compile a fresh NFA graph and allocate `Matcher` buffers on every invocation.
- **Regex for trivial lexical checks**: matching `\d+`, `[+-]?\d+(\.\d+)?`, `PREFIX-\d{4}`, `\s+`, fixed code sets, or head tokens via regex allocates `Matcher` objects even when `Pattern` is `static final`.
- **Catastrophic backtracking (ReDoS)**: greedy wildcards (`(?s).*...`) or nested quantifiers stall exponentially on long/malformed inputs.
- **Missing cheap pre-filters**: invoking a `Pattern` unconditionally when 95%+ of inputs lack the trigger token (e.g., running a template/special-token regex on a single punctuation char that also appears in ordinary arithmetic or prose).

**Fixes**:
- Replace trivial shape checks, whitespace collapsing, single-delimiter splits, and head-token extraction with zero-allocation character loops (`charAt`, `indexOf`, `regionMatches`, `Integer.parseInt(s, start, end, 10)`).
- Hoist genuinely complex patterns to `private static final Pattern` and guard `matcher(s)` behind a cheap `indexOf` / length / first-char check.
- **Thread-safety warning**: `Pattern` is immutable and thread-safe, but `Matcher` is *not* — never share a `static Matcher` with `reset()` across threads.

## 2. Heap Allocation Amplification & GC Churn

High allocation rates (50x–300x input byte size) dominate both CPU and GC pauses even when objects die young.

- **Per-item rebuilding of constant structures**: `entries.stream().map(...).collect(Collectors.toSet())` inside loops; `MyEnum.values()` cloning arrays on every lookup; re-parsing immutable YAML/JSON catalogs or re-probing `CharsetEncoder` per request -> hoist to `static final` immutable collections/singletons or bounded caches.
- **Disabled observability with non-zero cost**: formatting trace strings, building `LinkedHashMap` payloads, or stringifying IDs *before* checking switches. `probe != null` is insufficient when a no-op singleton is attached -> guard with `probe.enabled()` / `recorder == null` / `logger.isDebugEnabled()` *before* formatting arguments.
- **Unconditional evaluation of unused call arguments**: calling `pass.run(items, buildHeavyIndex(lines))` when `run()` short-circuits on `items.isEmpty()` still pays the full index build -> place emptiness/feature guards *before* evaluating expensive arguments.
- **Cache-key boxing & string-key concatenation traps**:
  - Constructing `new CompositeKey(a, b, c)` or `"SCOPE|" + name.toUpperCase()` on every cache/map lookup turns cache hits into major allocation sites.
  - Fix: add direct single-key fast paths for common single-slot shapes; split multi-part string keys into nested maps (e.g., `globalByKey` + `localByScope`) or compact primitive-field records / packed `long` keys; index both exact uppercase and lowercase keywords when inputs mix case.
- **Collection, builder & wrapper churn**:
  - Calling `list.addAll(validate(...))` on every line when 99.9% of calls return empty `List.of()` still invokes `toArray()` -> inline the check, pass a sink, or guard `if (!diags.isEmpty())`.
  - Pre-allocating multiple default `ArrayList` fields in high-frequency DTO/record builders when most remain empty -> lazily allocate scarce lists and pass `List.of()` on build.
  - Returning `Optional<V>` from internal hot-path lookups -> add package-private `getOrNull` fast paths; use `List.of(arg0)` instead of `new ArrayList<>()` for 1-element lists; replace `Objects.hash(a, b, c)` varargs boxing with hand-written `31 * h + ...` (or precomputed hash on immutable value objects); reuse `static final` singletons for stateless outcomes.
- **String, buffer & mutation waste**:
  - `toUpperCase()` / `stripLeading()` solely to test a prefix -> index skip + `regionMatches(true, ...)`.
  - Read-only tokenizers/splitters appending every char into a `StringBuilder` -> track `[segStart, i)` indices and slice directly with `text.substring(segStart, i)`.
  - Un-sized `StringBuilder` growing repeatedly for large outputs -> estimate capacity (`items.size() * avgLen`) or reuse a single thread-confined `StringBuilder` / fixed `char[]` buffer across lines.
  - `String.format(...)` in hot loops -> prebuilt lookup tables or direct char/builder formatting.
  - **No-op mutation fast path**: before allocating a new buffer/immutable value in padding, trimming, or move operations, check whether the result already equals the target content; if unchanged, return the existing immutable instance and skip `map.put`.
  - Exception-driven control flow (`try { parse } catch`) on common inputs -> `Throwable.fillInStackTrace()` is orders of magnitude slower than returning `null`/boolean.
- **In-place call-frame reuse (thread-confined walkers only)**: if a nested-block or subroutine walker allocates a fresh cursor/frame object per call solely to vary 3–5 scalar fields while sharing all other references, save/restore those fields on the Java call stack inside `try / finally` and reuse the same instance. Restrict strictly to thread-confined instances (see `docs/skills/java/java-memory-leak-and-concurrency-perf-prompt.md` §3).

## 3. Algorithmic Complexity & Multi-Pass Redundancy

- **Hidden polynomial loops (`O(N^2)` – `O(N^4)`)**:
  - **All-pairs subsumption / longest-match deduplication**: partition by independent keys, sort by descending length/size, and check each candidate only against already-accepted maximal elements.
  - **Linear scans inside loops**: `list.contains(item)` (especially on records with deep `equals`) -> prebuild `HashMap`/`HashSet` indices once.
  - **Fake-progress fixpoint loops**: setting `progressed = true` on idempotent duplicate writes while copying full tables (`List.copyOf`) each pass -> advance only on genuinely new entries.
  - **Write-rarely, read-often immutable snapshots**: calling `List.copyOf(history)` on every read event turns a batch into `O(D * U)` copying -> wrap the mutable list in a tracker that caches its immutable snapshot and invalidates it only on writes.
  - **Nested redundant deduplication**: running `LinkedHashSet` dedup per group *and* again across the combined collection -> deduplicate in a single pass with one `HashSet` while populating both views.
- **Ordered-structure misuse**:
  - `TreeMap.entrySet().stream().filter(Entry::getValue).findFirst()` is an `O(N)` linear scan, not `O(log N)` -> maintain an active-keys `TreeSet` and call `pollFirst()`.
  - Using `TreeSet` solely for membership tests where order is unused -> use `HashSet`.
  - Counting union size of integer ranges (e.g., numeric ID ranges, time buckets, or line spans) with `TreeSet<Integer>` boxes every integer -> when bounds satisfy `0 <= start <= end <= Integer.MAX_VALUE` (validated at pack time), pack `((long) start << 32) | (end & 0xFFFFFFFFL)` into a `long[]`, sort, merge overlapping intervals, and sum lengths as `long` (`(long) end - start + 1`).
- **Multi-pass pipeline & I/O redundancy**:
  - Splitting lines -> normalizing -> re-joining -> re-splitting -> pass normalized line arrays directly.
  - Re-extracting/re-parsing the same payload, routing key, schema/AST, or intermediate graph across multiple passes/validators -> extract once and pass via overloads or bounded caches; prune prefix/key extraction by first character and token length before allocating `substring()`.
  - Over-encoding/over-fetching (e.g., encoding an entire record only to slice a key prefix, or `Arrays.copyOfRange` per field on decode) -> encode only the key prefix and decode in place from `(byte[], offset, length)`.
  - **Filesystem probing inside loops**: never call `Files.list`, `Files.newDirectoryStream`, or `Files.isRegularFile` repeatedly inside nested loops. Cache directory snapshots and parsed files per run or in a bounded cache validated by `(mtime, fileSize)` — see `docs/skills/java/java-memory-leak-and-concurrency-perf-prompt.md` §2 for filesystem `mtime` granularity and directory-update caveats.

## 4. Numeric & Finite-Domain Fast Paths

- **Native `long` unscaled fast path for fixed-point decimals (`digits <= 18`)**:
  - Exact decimals with up to 18 digits fit losslessly in a signed 64-bit `long` (`10^18 - 1 < Long.MAX_VALUE`).
  - Store `boolean usesLong`, `long unscaledLong`, and a lazily materialized `volatile BigDecimal value`; execute add, subtract, multiply, assign/round, and `toChar` directly in `long` using precomputed `POW10[0..18]` and `MAX_LONG_FOR_DIGITS[0..18]` tables, falling back seamlessly to `BigDecimal` when outside safe bounds.
  - **Operation-shrunk overflow budgets (mandatory correctness rule)**: the safe `long` budget shrinks per operation — addition needs `max(intDigits(a), intDigits(b)) + 1 + max(scale(a), scale(b)) <= 18`, multiplication needs `digits(a) + digits(b) <= 18` (two 18-digit values require 36 digits and overflow `long` immediately). Always guard with explicit pre-op digit/division bounds, `Math.addExact`, or `Math.multiplyHigh` — never rely on negative-wraparound checks.
  - **Close every exit point**: also provide native `long` `compareToNumeric`, `signum`, `equals`/`hashCode`, and truncated integer conversion — a single unoptimized `decimalValue().compareTo(...)` inside a loop condition will force lazy `BigDecimal` allocation on every iteration. For direct truncated division-to-target, prove equivalence under the domain's exact rounding mode (e.g., `RoundingMode.DOWN` vs `HALF_UP`) and pin it with semantic digests.
- **`BigDecimal` / `BigInteger` fallback hygiene**: precompute `static final BigInteger[]` power tables for bounded digit widths; pass already-validated `BigDecimal` instances via package-private constructors to skip duplicate bounds checks; divide directly at target scale when rounding rules allow instead of oversized `MathContext`; cache parsed immutable numeric literals in a bounded map.
- **Finite domains**: replace per-step object construction and `HashMap` polling over small closed flag/indicator sets with static Flyweight arrays and primitive `int`/`long` bitmasks for `O(1)` aggregate checks.

## 5. Backend Persistence, Serialization & Remote I/O Amplification

- **DB / JDBC / JPA hot paths**:
  - N+1 queries (lazy entity collections loaded per parent row) -> use `JOIN FETCH`, `@EntityGraph`, or batch `IN (...)` queries.
  - Row-by-row `INSERT`/`UPDATE` in loops -> use JDBC `addBatch()`/`executeBatch()` (with bounded batch sizes and rewrite-batched-inserts where supported) and reuse `PreparedStatement`.
  - Re-parsing or re-rewriting identical SQL/query templates on every fetch/row -> cache parsed AST/rewritten SQL in a bounded cache.
  - Unbounded `SELECT *` or full-row hydration when only IDs/projections are needed -> project narrow columns; verify connection-pool sizing matches concurrency envelopes.
- **JSON / Serialization & HTTP clients**:
  - Constructing a new Jackson `ObjectMapper`, `XmlMapper`, or `HttpClient` per request (heavy initialization + metadata cache loss) -> share a configured singleton instance (`ObjectMapper` is thread-safe after configuration).
  - Intermediate `JsonNode` / `Map<String, Object>` tree churn on high-throughput endpoints -> stream directly via `JsonParser`/`JsonGenerator` or bind directly to typed DTOs/records; reuse `ObjectReader`/`ObjectWriter`.

## 6. JIT Compilation Boundaries

- **Oversized methods are never JIT-compiled**: HotSpot refuses to compile any method whose bytecode exceeds `HugeMethodLimit` (8,000 bytes by default). A single large `switch` or dispatch method silently stays interpreted, which multiplies the cost of everything it calls. JFR shows this only indirectly, as a hot method with no compiled frames.
- **Check, do not assume**: after splitting hot methods or adding inlined helper bodies, scan the packaged class files for any method whose `Code` attribute exceeds the limit, and keep that scan as a routine gate.
- **Fix shape**: keep one small dispatch `switch` (or table) per operation family and move each branch body into a per-family private helper; avoid duplicating the bodies across callers. Bloat sources to watch: string-keyed `switch` over many names, long argument lists with boxed values, and lambda-heavy bodies.
- **Dispatch on a discriminator, not a type chain**: a long `instanceof` chain or a name `switch` evaluated per node costs a hash or series of type checks every visit. A sealed type with an integer tag (or a pre-resolved per-node kind) turns dispatch into a table jump.
- **Per-node caches on immutable trees**: memoizing per-node results (a resolved reference, a pre-parsed literal, a dispatch kind) in an identity-keyed map is safe only while the node is immutable and the cached value cannot change meaning. Gate reads and writes with the **same** validity condition (binding phase, active local scopes, instantiation); a write-side gate alone lets a cached global be read inside a scope that shadows it. Never cache misses, and clear the cache with the owner's reset.

## 7. Generated-Parser & Grammar-Engine Fast Paths (ANTLR-style ALL(*) adaptive prediction)

- **Reuse prediction caches only through public injection surfaces**: thread-confined DFA/ATN-simulator reuse is safe when the parser exposes setters/constructors for the simulator and its DFA arrays — never reflect into library internals. A failed fast-mode prediction must drop the pooled state entirely and rebuild it on the next parse; slow-path (full-context) prediction must always run on a fresh simulator, never share pooled state.
- **Bound every prediction-context cache**: context caches grow monotonically on recursive grammars; wrap them in a bounded cache with a size cap and documented eviction, and verify the bound with a dedicated over-threshold insertion test.
- **Grammar restructuring can flip prediction semantics**: left-factoring or reordering alternatives may fix a CPU hotspot yet create prediction blind spots (`no viable alternative` on previously accepted inputs such as nested parenthesized suffix/refinement forms). Every grammar restructure requires a full-corpus negative gate: parse the entire corpus before and after and diff the accept/diagnostic surface byte-for-byte.
- **Register falsified candidates**: when a promising grammar transformation measurably breaks acceptance or cannot be made safe without touching library internals, revert it and record the candidate, the falsifying evidence, and a reopen trigger (library upgrade, grammar redesign) so later rounds do not silently retry it.

## 8. Registry & Frame-Structured Workload Semantics

- **Deduplication must replicate registry `put` semantics, not "clean" set semantics**: registries keyed by normalized names are typically last-write-wins (`map.put` keeps the first insertion position but the later value). Replacing repeated registration with a dedup pass that keeps the *first* value silently changes resolution. Preserve first-position/last-value, and anchor the equivalence with a bidirectional probe test (deduped path reaches the same CALL/target resolution; a deliberate marker on the surviving entry proves coverage rather than stale first-wins residue).
- **Comparison keys narrower than `equals` need first-inserted-wins dedup**: when replacing per-insert ordered sets with collect-then-sort, replicate the comparator's duplicate collapse (first insertion retained) and truncation/rejection counting, and pin it with a reference-implementation equivalence test including boundary and random-input sweeps.
- **Per-frame invariants belong to the frame, not the view**: in frame-structured workloads (renderers, per-tick processors, request/response exchanges), derived data consumed by multiple views (digests, serializations, hex encodings) must be computed once per frame and shared; recomputing it per view multiplies both CPU and short-lived allocation by the view count.

---

## Fast Static Pre-Scan (`grep` Candidates)

Use these scans only to shortlist suspects (expect noise on cold paths; `.values()` also matches innocent `Map.values()`, and `addAll(` / `split(` must be filtered to hot loops) — confirm priority via JFR or complexity proof before editing:

```bash
# Hidden regex compilation & hot-path prefix/whitespace churn
grep -rn --include="*.java" -E "Pattern\.compile|\.matches\(|\.replaceAll\(|\.replaceFirst\(|\.split\(|stripLeading\(\)" src/main/java

# Allocation & boxing suspects (Stream collect, enum values, String.format, Objects.hash, BigInteger.pow, empty addAll)
grep -rn --include="*.java" -E "Collectors\.to(Set|List|Map)|\.values\(\)|String\.format\(|Objects\.hash\(|TEN\.pow\(|addAll\(" src/main/java

# Ordered-structure misuse, uncached filesystem probing, and per-call serializer/client construction
grep -rn --include="*.java" -E "new TreeSet<|entrySet\(\)\.stream\(\)|Files\.list|newDirectoryStream|Files\.isRegularFile|new ObjectMapper\(" src/main/java
```

## Output

Record findings in the analysis report (`docs/analysis/`) or active review/plan record: prioritized `P0`–`P2` items with exact `file:line` anchors, JFR share or asymptotic complexity proof, zero-drift fix strategy, and sibling sweep list.
