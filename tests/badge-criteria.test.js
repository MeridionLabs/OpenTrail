import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { validateAllContent } from "../scripts/validate-content.js";

const BADGE_REL_PATH = path.join("content", "badges", "first-pr.json");
const BASE_BADGE = JSON.parse(fs.readFileSync(path.join(process.cwd(), BADGE_REL_PATH), "utf8"));

function withBadgeWorkspace(badgeData, fn) {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "opentrail-badge-criteria-"));
  try {
    const filePath = path.join(tmpRoot, BADGE_REL_PATH);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(badgeData, null, 2));
    return fn(tmpRoot, filePath);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

test("validator accepts badge criteria object with string type and extra keys", () => {
  const badgeWithExtra = {
    ...BASE_BADGE,
    criteria: {
      type: "merged-prs",
      count: 3,
      repo: "OpenTrail"
    }
  };

  withBadgeWorkspace(badgeWithExtra, (tmpRoot, filePath) => {
    const result = validateAllContent(tmpRoot);
    assert.equal(result.valid, true, `Expected valid content, got: ${result.errors.join("; ")}`);
    assert.equal(result.counts.badges, 1);

    const stored = JSON.parse(fs.readFileSync(filePath, "utf8"));
    assert.deepEqual(stored.criteria, badgeWithExtra.criteria);
  });
});

test("validator accepts badge criteria object with only string type", () => {
  const badge = {
    ...BASE_BADGE,
    criteria: {
      type: "first-commit"
    }
  };

  withBadgeWorkspace(badge, (tmpRoot) => {
    const result = validateAllContent(tmpRoot);
    assert.equal(result.valid, true, `Expected valid content, got: ${result.errors.join("; ")}`);
    assert.equal(result.counts.badges, 1);
  });
});

for (const [label, modify] of [
  ["missing criteria", (badge) => delete badge.criteria],
  ["null criteria", (badge) => (badge.criteria = null)],
  ["array criteria", (badge) => (badge.criteria = ["merged-prs"])],
  ["string criteria", (badge) => (badge.criteria = "merged-prs")],
  ["empty criteria object", (badge) => (badge.criteria = {})],
  ["numeric criteria.type", (badge) => (badge.criteria = { type: 42 })],
  ["empty string criteria.type", (badge) => (badge.criteria = { type: "   " })]
]) {
  test(`validator rejects ${label} with file path and field diagnostic`, () => {
    const badge = structuredClone(BASE_BADGE);
    modify(badge);

    withBadgeWorkspace(badge, (tmpRoot) => {
      const result = validateAllContent(tmpRoot);
      assert.equal(result.valid, false, `Expected invalid result for ${label}`);
      assert.ok(
        result.errors.some((err) => err.includes(BADGE_REL_PATH) && err.includes("criteria")),
        `Expected error mentioning ${BADGE_REL_PATH} and criteria, got: ${result.errors.join("; ")}`
      );
    });
  });
}
