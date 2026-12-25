#!/usr/bin/env python3
"""Lesson / bug-note registration guard (AGENTS.md rules 6 and 12).

Rule 12 says a reusable lesson lands in `docs/lessons/NN-<slug>.md` and must be
listed in the index. Rule 6 says a fixed non-obvious regression gets a note in
`docs/bugs/`. Both are easy to satisfy by hand and easy to forget entirely — the
failure mode observed on 2026-12-06 was a full session of findings that lived only
in chat. This check makes the omission visible instead of trusting discipline.

Checks (incremental-only: the guard judges NEW files, not the existing corpus)
  1. Every `docs/lessons/NN-*.md` appears in `docs/lessons/README.md` —
     a lesson nobody can find is not recorded.
  2. No NEW duplicate numeric prefix. Existing duplicates (10-, 21-, plus the
     dated `2026-*` style) are `GRANDFATHERED`: renaming churns inbound
     references for no benefit. Adding a third is an error.
  3. NEW files in `docs/bugs/` carry the dated filename shape and the
     attribution header block (`- 日期：` / `- 归属：` / `- 关联：`).

Why incremental rather than absolute: on introduction (2026-12-06) the corpus
already held 10 unindexed lessons, 3 dated-number "collisions" and **542** bug
notes with no header block — the header requirement arrived after most notes were
written. A guard that starts red teaches people to disable it. `BASELINE_*` paths
below pin the debt; the guard fires on anything new.

Exit 0 = clean; exit 1 = findings. `--self-test` proves each face can go red.
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LESSONS = ROOT / "docs" / "lessons"
BUGS = ROOT / "docs" / "bugs"
INDEX = LESSONS / "README.md"

# Pre-existing duplicate numbers (rule 12 debt, deliberately not renumbered).
GRANDFATHERED = {"10", "21"}

DATE_PREFIX = re.compile(r"^\d{4}-\d{2}-\d{2}-.+\.md$")
NUM_PREFIX = re.compile(r"^(\d+)-.+\.md$")

# Lessons that predate the index requirement. Pinned so the guard does not start
# red; a NEW unindexed lesson still fires.
BASELINE_UNINDEXED = {
    "05-real-console-verification-rig-pitfalls.md",
    "11-verify-the-tree-not-the-remediation-message.md",
    "12-cl-target-name-parameter-substitution-recurrence.md",
    "13-guard-must-scan-the-real-carrier.md",
    "14-h2-alias-registration-constraints.md",
    "15-multi-row-values-do-not-cross-the-session-protocol.md",
    "16-verification-hygiene-stale-jars-write-readback-concurrent-sessions.md",
    "2026-11-24-count-claims-must-track-final-artifact.md",
    "2026-11-26-cache-eviction-phantom-path.md",
    "2026-11-26-mutation-channel-cache-bypass.md",
}

# Bug notes written before the header requirement (all files present on
# 2026-12-06 when this guard landed). Only newer files are judged.
BASELINE_BUG_NOTES_CUTOFF = "2026-12-06"


def check_index_listing(lessons_dir, index_text):
    findings = []
    for p in sorted(lessons_dir.glob("*.md")):
        if p.name == "README.md" or not NUM_PREFIX.match(p.name):
            continue
        if p.name in BASELINE_UNINDEXED:
            continue
        if p.name not in index_text:
            findings.append(
                f"lesson not listed in docs/lessons/README.md: {p.name} "
                f"(rule 12: an unindexed lesson is not recorded)"
            )
    return findings


def check_duplicate_numbers(lessons_dir, grandfathered):
    findings = []
    seen = {}
    for p in sorted(lessons_dir.glob("*.md")):
        m = NUM_PREFIX.match(p.name)
        if not m:
            continue
        seen.setdefault(m.group(1), []).append(p.name)
    for num, names in sorted(seen.items(), key=lambda kv: int(kv[0])):
        if len(names) > 1 and num not in grandfathered and not num.startswith("2026"):
            findings.append(
                f"duplicate lesson number {num}: {names} "
                f"(rule 12: new numbers must be max existing + 1)"
            )
    return findings


def check_bug_notes(bugs_dir):
    findings = []
    for p in sorted(bugs_dir.glob("*.md")):
        if p.name == "README.md":
            continue
        # Only judge notes newer than the baseline cutoff (header rule postdates most).
        if p.name[:10] <= BASELINE_BUG_NOTES_CUTOFF:
            continue
        if not DATE_PREFIX.match(p.name):
            findings.append(
                f"bug note filename is not dated: {p.name} "
                f"(expected YYYY-MM-DD-<slug>.md)"
            )
        head = "\n".join(p.read_text(encoding="utf-8").splitlines()[:12])
        for field in ("- 日期：", "- 归属：", "- 关联："):
            if field not in head:
                findings.append(
                    f"bug note missing header field '{field}': {p.name} "
                    f"(format = docs/age-guides/bug-fix-note.md)"
                )
    return findings


def run_all(lessons_dir=LESSONS, bugs_dir=BUGS, index=INDEX, grandfathered=GRANDFATHERED):
    index_text = index.read_text(encoding="utf-8") if index.exists() else ""
    out = []
    out += check_index_listing(lessons_dir, index_text)
    out += check_duplicate_numbers(lessons_dir, grandfathered)
    out += check_bug_notes(bugs_dir)
    return out


def self_test(tmp_root):
    cases = []

    # face 1: unindexed lesson goes red
    d = tmp_root / "f1" / "lessons"
    d.mkdir(parents=True)
    (d / "99-unindexed.md").write_text("x", encoding="utf-8")
    (d / "README.md").write_text("nothing here", encoding="utf-8")
    cases.append(("unindexed lesson", bool(check_index_listing(d, "nothing here"))))

    # face 2: new duplicate goes red, grandfathered one does not
    d2 = tmp_root / "f2" / "lessons"
    d2.mkdir(parents=True)
    for n in ("10-a.md", "10-b.md", "30-c.md", "30-d.md"):
        (d2 / n).write_text("x", encoding="utf-8")
    f2 = check_duplicate_numbers(d2, {"10"})
    cases.append(
        (
            "new duplicate red / grandfathered silent",
            len(f2) == 1 and "30" in f2[0] and "10" not in f2[0],
        )
    )

    # face 3: bug note missing header goes red
    d3 = tmp_root / "f3" / "bugs"
    d3.mkdir(parents=True)
    (d3 / "2026-12-31-no-header.md").write_text("# t\n\nbody\n", encoding="utf-8")
    cases.append(("bug note missing header", bool(check_bug_notes(d3))))

    # face 4: a correct bug note stays green
    d4 = tmp_root / "f4" / "bugs"
    d4.mkdir(parents=True)
    (d4 / "2026-12-31-good.md").write_text(
        "# t\n\n- 日期：2026-01-01\n- 归属：x\n- 关联：y\n", encoding="utf-8"
    )
    cases.append(("well-formed bug note green", check_bug_notes(d4) == []))

    ok = all(flag for _, flag in cases)
    for name, flag in cases:
        print(f"self-test {name}: {'PASS' if flag else 'FAIL'}")
    return ok


def main(argv):
    if "--self-test" in argv:
        import tempfile

        with tempfile.TemporaryDirectory() as td:
            return 0 if self_test(Path(td)) else 1
    findings = run_all()
    for f in findings:
        print(f)
    print(f"findings: {len(findings)}")
    return 1 if findings else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
