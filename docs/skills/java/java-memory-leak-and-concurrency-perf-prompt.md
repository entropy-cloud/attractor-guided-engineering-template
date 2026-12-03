# Java Memory Leak And Concurrency Performance Audit Prompt

Use this skill to audit Java services, batch/streaming engines, caches, shared singletons, and concurrent pipelines for unbounded heap retention, gradual memory leaks, leak-fix performance traps, lock contention, virtual-thread pinning, polling cliffs, and clock bugs.

Use `docs/skills/java/java-performance-profiling-and-iteration-prompt.md` for JFR/JMH harness setup and convergence loops; use `docs/skills/java/java-hotpath-allocation-and-algorithm-prompt.md` for hot-path CPU, allocation, regex, numeric, serialization/DB, and algorithmic optimization.

## Use When

- heap usage grows over time, GC overhead climbs, or large inputs trigger OOM despite "batching"
- introducing or refactoring caches, static registries, shared singletons, trace/audit buffers, or per-key locks
- multi-threaded throughput stalls, tail latency spikes under concurrency, or multi-channel polling degrades under skewed traffic
- reviewing a leak fix before merge to ensure it does not introduce a hidden `O(N^2)` performance regression

## Do Not Use When

- the task is single-threaded hot-loop CPU/allocation tuning with no retention or concurrency surface (use `docs/skills/java/java-hotpath-allocation-and-algorithm-prompt.md`)
- functional correctness is still broken (stabilize correctness first)

## Project Customization Layer

<!-- Customize after copying: concurrency model, lifecycle boundaries, heap/batch envelopes, cache/lock conventions. -->

- Concurrency & thread-confinement model:
- Declared heap / batch / buffer bounds:
- Verification commands & load/soak tests (from `docs/context/project-context.md`):

## Required Inputs

- target modules, diff, or JFR lock/heap/soak evidence
- declared concurrency model, lifecycle boundaries, and heap/batch envelopes
- verification commands, enabled-mode feature tests, and load/soak harnesses

---

## 1. Streaming vs. Fake Batching (Memory Boundedness)

- **Batching is not streaming**: splitting work into parallel chunks while accumulating every chunk's results into an in-memory `List` before persisting still holds 100% of data on heap (OOM at scale).
- **Check**: verify that peak retained heap is bounded by `O(batchSize * concurrency)`, not `O(totalInput)`. Each batch must be persisted, emitted, or reduced and its references released before the next batch is allocated.
- **Unbounded observation & diagnostic buffers**: cap step-by-step trace, audit, and diagnostic lists (with explicit truncation markers so truncation is never silent), and accept a discarding sentinel list when callers ignore intermediate observations.

## 2. Unbounded Maps, Leaks & The Anti-Leak `O(N^2)` Defensive-Copy Trap

- **Unbounded static or concurrent maps**: `static final ConcurrentHashMap<Session, Counter>`, per-request tracking maps, or cooldown `Map<dynamicId, timestamp>` whose keys are unbounded and never evicted leak permanently until OOM.
- **CRITICAL — The Anti-Leak `O(N^2)` Defensive-Copy Trap**:
  - When replacing an external static `Map<Owner, Counter>` with state derived from the owning object, **verify the time and allocation complexity of the owner's accessor**.
  - Calling `owner.events().size()` when `events()` returns a defensive copy (`List.copyOf(internal)` or `new ArrayList<>(internal)`) silently turns an `O(1)` counter into an `O(N^2)` memory-copy bomb that stays invisible whenever the feature is disabled and explodes once enabled.
  - **Safe patterns**:
    1. Prefer an explicit `O(1)` `owner.size()` / `owner.eventCount()` method on the owning class when you control it.
    2. When the owner is an unmodifiable external/shared class that uses **default reference identity** (does *not* override `equals`/`hashCode`), use `Collections.synchronizedMap(new WeakHashMap<Owner, long[]>())` (note: the JDK provides no weak-key `ConcurrentHashMap`). Observe three mandatory invariants:
       - **Equality hazard**: `WeakHashMap` matches keys by `equals()`, *not* `==`. If the owner overrides value-based `equals()`, distinct-but-equal instances silently collide and merge counters — do *not* use `WeakHashMap` for value-equality keys (wrap in a weak-identity key or track on the call context instead).
       - **Atomic check-then-act**: `Collections.synchronizedMap` only synchronizes individual calls; perform first-touch `get == null -> put` initialization inside `synchronized (map)` so concurrent threads cannot install duplicate counters and drop increments.
       - **No back-reference in values**: a `WeakHashMap` entry is only GC-reclaimable when the *value* holds no strong reference back to the key (safe for `long[]`, unsafe if a rich value object retains the key).
- **Terminal-path cleanup**: for explicitly managed per-key state, remove entries on *every* terminal path (success, error, dead-letter, cancel, `finally`).
- **Periodic warning deduplication**: prefer round-diff snapshots (bounded by the current active set) or bounded TTL/LRU caches over forever-growing timestamp maps.
- **Bounded caches & `mtime` caveats**: every cache (AST, regex, lookup, filesystem) must have an explicit upper bound and eviction/clear policy. For static filesystem caches, validate both `lastModifiedTime` and `fileSize`, treat same-granule writes (often 1 s on common filesystems) as suspect or content-hash fallback, and remember directory `mtime` does not change when a file's contents are rewritten in place.

## 3. Stateful Reused Singletons

- Singleton parsers, lexers, formatters, or converters holding an instance `List<Diagnostic>`, `StringBuilder`, or mutable cursor field that is reused across calls cause three failures at once:
  1. Unbounded memory retention if the list is never cleared (and `O(N^2)` copying when callers snapshot it).
  2. Cross-request data contamination on exceptions or partial parses.
  3. Data races under concurrent calls.
- **Fix**: keep shared singletons strictly stateless and pass per-call sinks/buffers as method parameters; confine reusable scratch buffers or in-place call frames strictly to single-call or strictly thread-confined non-shared instances.

## 4. Concurrency, Locking & Polling Discipline

- **Per-key lock-map removal hazard**: never blindly call `locks.remove(key)` on a `ConcurrentHashMap<K, Lock>` while another thread may concurrently acquire or hold the same lock — a third thread can insert a fresh lock object for `key` and enter the critical section simultaneously, breaking single-flight mutual exclusion. Use bounded lock striping (`Lock[]` indexed by hash) or reference-counted cleanup inside a single atomic `compute(...)`.
- **Coarse locks, blocking I/O under locks & virtual-thread pinning**: avoid singleton `synchronized` methods or fair `Semaphore` acquisitions on every record; never perform DB writes, disk I/O, or network/RPC fan-out while holding a monitor or lock. On virtual threads (JDK 21–23 especially), holding a `synchronized` monitor across blocking I/O pins the carrier platform thread -> use `ReentrantLock` for I/O-spanning critical sections or move I/O outside the lock.
- **Skewed multi-channel polling cliffs**: never sleep or block per empty channel inside a multi-channel poll loop — poll all channels non-blocking first, and park once only after a full empty sweep.
- **Unnecessary atomics / synchronization**: prefer plain fields on strictly thread-confined objects; avoid `synchronized` or `AtomicLong` contention inside stateless single-thread loops.

## 5. Clock & Timing Discipline

- **Monotonic clocks only for durations**: use `System.nanoTime()` for elapsed durations, leases, rate-limit windows, and timeouts — never `System.currentTimeMillis()`, which jumps backward/forward on NTP adjustments.
- **Guard hot-path clock reads**: avoid calling `System.nanoTime()` per record when metrics, profiling, or liveness hooks are disabled/no-op.

---

## Fast Static Pre-Scan (`grep` Candidates)

Use these scans only to shortlist suspects (expect noise on legitimately synchronized or snapshot-returning cold paths) — verify retention, contention, or complexity before editing:

```bash
# Unbounded static maps, caches, and potential stateful singletons / coarse locks
grep -rn --include="*.java" -E "static final .*Map|ConcurrentHashMap|WeakHashMap|synchronized" src/main/java

# Potential anti-leak defensive-copy size traps (accessor chain .size() on List.copyOf snapshots)
grep -rn --include="*.java" -E "\)\s*\.size\(\)|List\.copyOf\(|Map\.copyOf\(" src/main/java

# Wall-clock misuse for durations/timeouts
grep -rn --include="*.java" -E "currentTimeMillis" src/main/java

# Potential polling sleeps/parks inside hot or multi-channel loops
grep -rn --include="*.java" -E "Thread\.sleep|LockSupport\.park" src/main/java
```

## Output

Record findings in the analysis report (`docs/analysis/`) or active review/audit record: severity-ordered (`P0`–`P2`) items with exact `file:line` anchors, retention/contention mechanism, reproduction or enabled-mode test trigger, and bounded thread-safe remediation.
