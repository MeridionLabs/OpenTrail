import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateAllContent } from "../scripts/validate-content.js";

const sourceBadgePath = fileURLToPath(new URL("../content/badges/first-pr.json", import.meta.url));

function validateBadgeMutation(mutate) {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "opentrail-badge-validation-"));
  try {
    const badgeDir = path.join(tmpRoot, "content", "badges");
    fs.mkdirSync(badgeDir, { recursive: true });
    const badgePath = path.join(badgeDir, "first-pr.json");
    const badge = JSON.parse(fs.readFileSync(sourceBadgePath, "utf8"));
    mutate(badge);
    fs.writeFileSync(badgePath, JSON.stringify(badge));
    return validateAllContent(tmpRoot);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function assertInvalidBadge(mutate, ...errorParts) {
  const result = validateBadgeMutation(mutate);
  assert.equal(result.valid, false);
  assert.ok(
    result.errors.some((error) => errorParts.every((part) => error.includes(part))),
    `Expected an error containing ${errorParts.join(" and ")}, got: ${result.errors.join("; ")}`
  );
}

test("badge validation rejects IDs that do not match the schema pattern", () => {
  assertInvalidBadge((badge) => {
    badge.id = "First_PR";
  }, "first-pr.json", "id", "^[a-z0-9-]+$");
});

test("badge validation rejects categories outside the schema enum", () => {
  assertInvalidBadge((badge) => {
    badge.category = "invalid";
  }, "first-pr.json", "category", "local", "verified");
});

test("badge validation enforces the schema name length", () => {
  for (const name of ["A", "N".repeat(51)]) {
    assertInvalidBadge((badge) => {
      badge.name = name;
    }, "first-pr.json", "name", "2 and 50 characters");
  }
});

test("badge validation rejects descriptions shorter than 8 characters", () => {
  assertInvalidBadge((badge) => {
    badge.description = "short";
  }, "first-pr.json", "description", "at least 8 characters");
});

test("badge validation accepts name and description values at schema boundaries", () => {
  const result = validateBadgeMutation((badge) => {
    badge.name = "AB";
    badge.description = "12345678";
  });
  assert.equal(result.valid, true, result.errors.join("; "));

  const maxNameResult = validateBadgeMutation((badge) => {
    badge.name = "N".repeat(50);
  });
  assert.equal(maxNameResult.valid, true, maxNameResult.errors.join("; "));
});
