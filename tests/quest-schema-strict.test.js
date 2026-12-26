import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateAllContent } from "../scripts/validate-content.js";

const sourceQuestPath = fileURLToPath(
  new URL("../content/quests/git-basics/git-basics-001.json", import.meta.url)
);

function validateQuestMutation(mutate) {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "opentrail-quest-schema-"));
  try {
    const questDir = path.join(tmpRoot, "content", "quests", "git-basics");
    fs.mkdirSync(questDir, { recursive: true });
    const questPath = path.join(questDir, "git-basics-001.json");
    const quest = JSON.parse(fs.readFileSync(sourceQuestPath, "utf8"));
    mutate(quest);
    fs.writeFileSync(questPath, JSON.stringify(quest));
    return validateAllContent(tmpRoot);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function assertInvalidQuest(mutate, ...errorParts) {
  const result = validateQuestMutation(mutate);
  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some((error) => errorParts.every((part) => error.includes(part))),
    `Expected an error containing ${errorParts.join(" and ")}, got: ${result.errors.join("; ")}`
  );
}

test("quest validation rejects unexpected root properties", () => {
  assertInvalidQuest((quest) => {
    quest.extraField = true;
  }, "git-basics-001.json", "unexpected quest property", "extraField");
});

test("quest validation rejects unexpected step properties", () => {
  assertInvalidQuest((quest) => {
    quest.steps[0].extraField = true;
  }, "git-basics-001.json", "steps[0]", "extraField");
});

test("quest validation rejects command-matches checks with invalid RegExp patterns", () => {
  assertInvalidQuest((quest) => {
    quest.checks[0].pattern = "[";
  }, "git-basics-001.json", "checks[0].pattern", "valid RegExp");
});

test("quest validation requires a non-empty command-matches RegExp pattern", () => {
  for (const pattern of [undefined, ""]) {
    assertInvalidQuest((quest) => {
      quest.checks[0].pattern = pattern;
    }, "git-basics-001.json", "checks[0].pattern", "non-empty RegExp");
  }
});
