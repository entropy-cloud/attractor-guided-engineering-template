# Spec Conformance Coverage Audit Prompt

Use this skill to prove, mechanically, that a spec-reproduction implementation covers a
normative specification **at the level the coverage claim is actually made at** — not
merely at the level a completed enumeration happens to enumerate. It applies to any
project that implements an external standard/manual/spec (language reference, protocol,
API contract, file-format manual); it is bound to no particular specification.

## Use When

- a coverage claim such as "every clause is implemented" or "no feature is missing" is
  about to be made, accepted, or audited
- an existing clause-level enumeration is complete, yet behavioral findings keep
  surfacing in areas the enumeration already "covered"
- a conformance roadmap is being authored and its acceptance gates must bite at the
  right granularity

## Do Not Use When

- the task is fixing one known defect (use `bug-diagnosis-prompt.md`)
- the task is enumerating a syntax surface against a manual chapter-by-chapter (use
  `manual-syntax-coverage-audit-prompt.md`; this skill assumes clause enumeration is
  done and asks a stronger question)

## The Principle: A Coverage Claim Is Only Valid Relative to Three Declared Things

**枚举单位 × 分母来源 × 现行真值。** Any statement of the form "X is fully covered"
is incomplete — and must be treated as not established — unless it declares:

1. **Enumeration unit**: what one row of the enumeration is. "Clause" and
   "clause × operand form × condition × default/failure branch" are different units;
   a claim valid at the former says nothing at the latter.
2. **Denominator source**: where the full set of rows is derived from. A denominator
   derived from the implementation's own artifacts (its converter, its test tree, its
   earlier ledger) is circular; it can only re-produce what the implementation already
   knows. The denominator must be independently derived from the normative authority
   (the standard/manual itself), then reconciled with the implementation's view — the
   reconciliation delta is itself a finding.
3. **Verification basis**: the current owner docs (normative, maintained as current
   truth). Judgments from dated artifacts (audits, analyses, logs) are historical
   evidence; before any of them is cited as describing the present, the current owner
   doc must be checked. History may be cited only as history, with its timestamp.

## The Blind-Spot Dimensions (each row of a conformance ledger must pass through all five)

Clause presence is necessary, never sufficient. For every enumerated clause, decompose
into these dimensions and give each combination its own ledger row and its own verdict:

- **D1 Operand/input forms**: each operand kind, data type, and syntactic form the
  authority defines for the clause (including group/compound forms and implicit forms).
  A clause implemented for one operand form is not implemented for the clause.
- **D2 Default and failure branches**: behavior when the feature is *absent* (defaults,
  fallbacks, omitted optional phrases) and when it *fails* (error conditions, exception
  paths). Absence paths are first-class enumeration rows, never footnotes.
- **D3 Source-form edges**: the textual shapes the authority permits — continuation,
  case, spacing/signing conventions, terminator rules, encoding of literals. Edge
  shapes belong to the row of the clause they appear in.
- **D4 Value-level oracle**: what observable value/state proves conformance for the
  row. "It runs" / "it is present" is not a verdict; a per-row oracle must be stated
  at the granularity the authority defines (field-by-field, code-by-code, byte-by-byte).
- **D5 Cross-domain projection and ownership**: every externally observable surface
  the clause feeds into (outputs, projections, logs, status channels) must have a
  named owning doc. Any surface that no clause owns — typically projection/formatting
  and channel behavior — is enumerated explicitly, with its owner recorded; unowned
  surfaces are where "everything is covered" hides gaps.

## Execution Pattern

1. **Declare before asserting.** Write the coverage claim as a three-part header
   (unit / denominator source / verification basis). If any part is missing, stop and
   derive it first.
2. **Derive the denominator from the authority**, mechanically (chapter/section sweep
   or machine-readable index), and only then reconcile with the implementation's own
   inventory. Record the delta both ways (authority rows missing from the inventory;
   inventory rows without authority anchors).
3. **Expand rows through D1–D5.** Each final ledger row is
   `clause × form × branch × oracle × owner`. Rows that collapse ("same as above")
   must say so explicitly and inherit the oracle, not just the label.
4. **Verdicts are oracle-executed, not asserted.** A row is conformant only when its
   value-level oracle has been executed against the current build. Presence of code,
   a green gate elsewhere, or a prior audit's pass do not transfer.
5. **Cite current truth.** Every verdict references the current owner doc section.
   Dated artifacts may appear only as historical evidence with timestamps; where a
   dated judgment and a current owner doc disagree, the owner doc wins and the dated
   artifact receives an appended erratum (append-only discipline).
6. **Ledger is append-only and reconciled.** Row counts reconcile with the
   denominator by mechanical check (parity script or checksummed snapshot); any
   denominator drift re-opens reconciliation. A claim of "no gaps" is admissible only
   as: unit + denominator + verification basis + parity result + oracle execution
   receipts.

## Deliverables

- a coverage-claim header (unit / denominator source / verification basis)
- an authority-derived denominator with mechanical parity evidence
- a conformance ledger expanded through D1–D5, each row with oracle + owner + verdict
- reconciliation deltas (both directions) with disposition for each delta row
- erratum entries for any dated artifact whose judgment no longer matches current truth
