import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { validateAllContent, isAllowlistedCommand } from "../scripts/validate-content.js";
import { buildAllIndexes } from "../scripts/build-index.js";

test("repository starter content passes validation", () => {
  const result = validateAllContent(process.cwd());
  assert.equal(result.valid, true, `Expected valid content, got: ${result.errors.join("; ")}`);
  assert.ok(result.counts.quests >= 3, "Expected starter quests to be present");
});

test("command allowlist permits safe Git commands and blocks shell commands", () => {
  assert.equal(isAllowlistedCommand("git reset --soft HEAD~1"), true);
  assert.equal(isAllowlistedCommand("git switch -c feat/test"), true);
  assert.equal(isAllowlistedCommand("rm -rf /"), false);
  assert.equal(isAllowlistedCommand("curl https://example.com"), false);
});

test("validator rejects disallowed command in a quest file", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "opentrail-test-"));
  try {
    const questDir = path.join(tmpRoot, "content", "quests", "git-basics");
    fs.mkdirSync(questDir, { recursive: true });
    fs.writeFileSync(
      path.join(questDir, "git-basics-999.json"),
      JSON.stringify({
        id: "git-basics-999",
        track: "git-basics",
        title: "Invalid test quest",
        difficulty: "easy",
        points: 10,
        steps: [
          {
            instruction: "Run a disallowed OS command.",
            command: "bash -c whoami",
            explain: "This should be rejected by the validator."
          }
        ],
        checks: [{ type: "command-matches", pattern: "^git" }],
        author: "tester"
      })
    );
    const result = validateAllContent(tmpRoot);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes("not allowlisted")));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("buildAllIndexes writes sorted quests-index.json in temp workspace", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "opentrail-index-"));
  try {
    const questDir = path.join(tmpRoot, "content", "quests", "git-basics");
    fs.mkdirSync(questDir, { recursive: true });
    fs.writeFileSync(path.join(questDir, "git-basics-002.json"), JSON.stringify({ id: "git-basics-002" }));
    fs.writeFileSync(path.join(questDir, "git-basics-001.json"), JSON.stringify({ id: "git-basics-001" }));

    const counts = buildAllIndexes(tmpRoot);
    assert.equal(counts.quests, 2);

    const index = JSON.parse(fs.readFileSync(path.join(tmpRoot, "generated", "quests-index.json"), "utf8"));
    assert.deepEqual(
      index.quests.map((q) => q.id),
      ["git-basics-001", "git-basics-002"]
    );
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
