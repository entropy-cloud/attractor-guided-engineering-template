# Evidence Registries (machine-readable authoritative data)

Normative, project-independent. This guide standardizes how a repo holds
**machine-readable authoritative registry data** — feature lists, issue
ledgers, test/annotation anchors, decision registers, interface inventories —
so that scaling, placement, ID syntax, code linkage, and derived outputs follow
one pattern instead of per-directory improvisation. Placement rules live here
and in `doc-organization.md`; schema specifics live per kind under
`tools/` + a registered README.

## 1. What counts as an evidence registry

A file (or file set) is an evidence registry when ALL of these hold:

- machine-readable format (YAML/JSON), hand-maintained (or AI-drafted +
  human-reviewed) as the **authoritative** record — not a copy of another
  registry, not a report;
- entries carry stable identity (registered IDs) and a **schema id**
  `<kind>/vN` (`^[a-z][a-z0-9-]*/v[1-9]\d*$`, one current id per kind);
- a **validator** under `tools/` gates it ("human edits must pass the
  validator" is stated in the file header), run before any consumer trusts it.

Status ledgers, task lists, and anything duplicating roadmap/plan state are
NOT registries (see `doc-organization.md` bookkeeping rule 7).

## 2. Placement: two legal homes, chosen by audience

| Home | Use when | Examples |
|---|---|---|
| `docs/registries/<topic>/` | the registry's audience is **machine evidence** — the entries exist to be consumed by validators/reports/other repos; no requirement semantics | issue ledgers, decision registers, interface inventories |
| `docs/requirements/<topic>/` | entries **are simultaneously requirement baseline**: each entry carries requirement semantics (owner doc, acceptance statement, lifecycle status) governed by the requirements process | feature registries with per-entry acceptance + status |

Rules:

- Choose ONE home per registry kind and never split one kind across both. The
  deciding question: *after finishing an entry change, who consumes it — the
  requirements governance process (→ requirements/) or machines/reports only
  (→ registries/)?*
- A `docs/features/`-style ad-hoc top-level directory is a violation: unknown
  top-level dirs under `docs/` are not allowed, and framing a registry as a
  "ledger" (台账) hides that it is authoritative schema-governed data.
- Whichever home is used: register the directory in `docs/index.md` Directory
  Roles with one ownership line, and register the owning schema/validator
  README next to the data.
- The registry stays in its home repo as SSOT. Cross-repo consumers read it
  through an adapter and MUST NOT copy it as their own source.

## 3. ID grammar and lifecycle

- ID syntax: `<DOMAIN>-<TOPIC>[-<SUBTOPIC>]-<NNN>`, uppercase, fixed-width
  numeric tail (3+ digits, zero-padded). The DOMAIN/TOPIC tokens come from a
  **prefix table that is itself the SSOT** (one doc or registry listing legal
  module tokens); the validator derives legal prefixes from it.
- Identity is permanent: assigned IDs are never renamed, renumbered, reordered,
  or deleted. Retired IDs leave a **tombstone** record inside the registry;
  legacy IDs resolve through an **alias** record. Both are envelope-reserved
  keys, written explicitly even when empty.
- One fact, one surface: the ID grammar/lifecycle spec lives in exactly one
  doc (e.g. `docs/context/id-namespaces.md`); registries and validators link
  to it.

## 4. Scaling: one file per module, one contract per kind

- **Split axis is module/domain — never team, time, or organization.** One
  file per module (`<mod>.<kind>.yaml`), filename = module key.
- Each file carries the full envelope (reserved keys written even when empty).
  Envelope semantics are additive top-level keys; payload shape is unchanged.
- A **global validator** enforces cross-file invariants (global ID uniqueness,
  legal prefixes, envelope completeness) — splitting files never weakens the
  contract. Entry order is deterministic (sort by ID) so parallel edits keep
  diffs stable.
- **No aggregate master file.** Machine consumers that need a cross-module
  view read a generated index (§6), not a hand-maintained rollup. If module
  count grows past ~50, add domain-group subdirectories; the contract and
  validator do not change.

## 5. Code linkage: annotate the hand-maintained source layer

Implementation evidence links a registry ID to code. The anchor MUST live on
the **hand-maintained generation source layer** (model/DSL/service interface
files) — NEVER on generated artifacts (regeneration would silently drop it;
scanners already exclude generated paths).

Decision tree:

1. The platform has a model/DSL layer (xbiz, FSM, schema files) → annotate
   there via namespaced extension attributes / declaration fields (two
   granularities work well: entity/root level for generated CRUD, action node
   level for hand-written operations; multiple IDs per anchor allowed).
2. Code is hand-written Java/TS/etc. → source annotations: a purpose-built
   marker annotation (`@FeatureId("X-Y-001")`), `CLASS` (or RUNTIME) retention,
   `String[]` value for multi-feature, class level + explicit method level,
   never field/line level. An annotation processor or unit-style scanner fails
   the build when an annotated ID is absent from the registry.
3. Code cannot be annotated → an external anchor registry
   (`<id> → {file, symbol}`) with existence validation (missing file/symbol →
   FAIL) plus fingerprint freshness checks. Highest drift risk; use only when
   (2) is impossible.
4. Naming/path-convention inference is at most a hint signal, never evidence.

## 6. Derived outputs and automation boundary

- Everything **derived** (global indexes, feat→code maps, feat→test maps,
  coverage projections, reports) goes to `docs/generated/`: marked generated,
  regenerable, never hand-edited. Generators live under `tools/` with a
  `--check` mode.
- **Ownership is a semantic judgment — it is never generated.** Machines (or
  AI drafts with `provenance` + human-review status in the registry) may
  propose entries; un-reviewed drafts are not reconciliation evidence.
- The closed loop needs three gates: existence (anchor target missing →
  FAIL), freshness (target fingerprint changed since last reconciliation →
  stale), and duty (entries whose status carries reconciliation obligation
  but lack evidence surface in the explicit gap list — gaps are first-class
  output, never silenced to look green).

## 7. Three-side reconciliation

Registry (what is required) / implementation evidence (§5) / test evidence
(TC IDs registered in test sources, aggregated by a generator) are kept as
separate surfaces; one reconciliation tool does set operations over them and
emits per-entry coverage classes (e.g. full / impl-only / test-only / none)
plus a gap list. The reconciler performs set arithmetic only — it never
re-implements the upstream validators. When a reconciliation caliber replaces
an older one, the supersession (what becomes authoritative, for which scope,
what happens to the old generator/gates, reopen trigger and owner) is
declared in the owning docs — never two live authoritative reports.

## 8. Checklist for introducing a new registry kind

1. Write the schema id + envelope decision (does it need tombstones/aliases?).
2. Choose the home (§2) and register it in `docs/index.md`.
3. Validator under `tools/` with self-test; validator-first stated in the
   file header; validator reads source files, never derived outputs.
4. ID grammar: check the prefix table covers your tokens; extend the table,
   not the validator's hard-coded list.
5. Split files per module from day one; add the generated global index when
   the second consumer appears.
6. Define the three-side reconciliation duty (which sides, which statuses are
   obligated, what the gap list is) before the first entries land.
