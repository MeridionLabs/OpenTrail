import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateAllContent } from "../scripts/validate-content.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceQuestPath = path.join(repoRoot, "content", "quests", "git-basics", "git-basics-001.json");

test("validator rejects duplicate quest id across folders and passes after removal", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "opentrail-duplicate-quest-"));
  try {
    const questDirA = path.join(tmpRoot, "content", "quests", "a", "git-basics");
    const questDirB = path.join(tmpRoot, "content", "quests", "b", "git-basics");
    fs.mkdirSync(questDirA, { recursive: true });
    fs.mkdirSync(questDirB, { recursive: true });

    const questCopyA = path.join(questDirA, "git-basics-001.json");
    const questCopyB = path.join(questDirB, "git-basics-001.json");
    fs.copyFileSync(sourceQuestPath, questCopyA);
    fs.copyFileSync(sourceQuestPath, questCopyB);

    const duplicateResult = validateAllContent(tmpRoot);
    assert.equal(duplicateResult.valid, false);

    const duplicateErrors = duplicateResult.errors.filter((e) => e.includes("duplicate quest id"));
    assert.equal(
      duplicateErrors.length,
      1,
      `Expected 1 duplicate quest id error, got: ${duplicateResult.errors.join("; ")}`
    );
    assert.ok(
      duplicateErrors[0].endsWith(': duplicate quest id "git-basics-001"'),
      `Expected duplicate quest id diagnostic for git-basics-001, got: ${duplicateErrors[0]}`
    );
    assert.equal(
      duplicateResult.errors.some((e) => e.includes("must match filename")),
      false,
      `Expected no filename mismatch error, got: ${duplicateResult.errors.join("; ")}`
    );
    assert.equal(
      duplicateResult.errors.some((e) => e.includes("must match folder")),
      false,
      `Expected no track mismatch error, got: ${duplicateResult.errors.join("; ")}`
    );
    assert.equal(
      duplicateResult.errors.length,
      1,
      `Expected duplicate quest id to be the only error, got: ${duplicateResult.errors.join("; ")}`
    );

    fs.unlinkSync(questCopyB);

    const resolvedResult = validateAllContent(tmpRoot);
    assert.equal(
      resolvedResult.valid,
      true,
      `Expected valid content after removing duplicate, got: ${resolvedResult.errors.join("; ")}`
    );
    assert.deepEqual(resolvedResult.errors, []);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
