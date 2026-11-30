import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findLogPathDrift } from "../../check-doc-references.mjs";

// Log path shape guard: the project has ONE log path convention,
// `docs/logs/{year}/{month}-{day}.md` (AGENTS.md rule 7 +
// docs/logs/00-log-writing-guide.md). Logs are date-keyed and never
// partitioned per roadmap. Spelling a different shape (the old
// `docs/logs/YYYY/MM-DD.md` in docs/logs/index.md was a live contradiction
// that no existence check could catch, because such paths carry no extension
// and were skipped by looksLikeFilePath) is consistency drift.

describe("log path shape guard — findLogPathDrift", () => {
  it("accepts the canonical placeholder forms", () => {
    const cases = [
      "docs/logs/{year}/{month}-{day}.md",
      "docs/logs/{year}/",
      "docs/logs/index.md",
      "docs/logs/00-log-writing-guide.md",
    ];
    for (const path of cases) {
      assert.deepEqual(findLogPathDrift(`see \`${path}\` and more`), [], path);
    }
  });

  it("accepts a concrete dated file", () => {
    assert.deepEqual(findLogPathDrift("`docs/logs/2026/11-30.md`"), []);
  });

  it("flags the legacy YYYY/MM-DD shape", () => {
    const drift = findLogPathDrift("Update `docs/logs/YYYY/MM-DD.md` at closure.");
    assert.equal(drift.length, 1);
    assert.equal(drift[0].ref, "docs/logs/YYYY/MM-DD.md");
    assert.equal(drift[0].line, 1);
  });

  it("flags per-roadmap partitioning", () => {
    const drift = findLogPathDrift("write to `docs/logs/coverage-80/11-30.md`");
    assert.equal(drift.length, 1);
  });

  it("de-duplicates repeated mentions of the same drifted path", () => {
    const drift = findLogPathDrift(
      "`docs/logs/YYYY/MM-DD.md` ... `docs/logs/YYYY/MM-DD.md`",
    );
    assert.equal(drift.length, 1);
  });
});
