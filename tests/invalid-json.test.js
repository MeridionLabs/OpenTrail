import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateAllContent } from "../scripts/validate-content.js";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceClonePath = path.join(repoRoot, "content", "glossary", "clone.json");

function normalizeDiagnostic(message) {
  return message.replaceAll("\\", "/");
}

test("validator reports multiple invalid JSON files and passes after removal", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "opentrail-invalid-json-"));
  try {
    const glossaryDir = path.join(tmpRoot, "content", "glossary");
    const badgesDir = path.join(tmpRoot, "content", "badges");
    fs.mkdirSync(glossaryDir, { recursive: true });
    fs.mkdirSync(badgesDir, { recursive: true });

    const brokenGlossaryPath = path.join(glossaryDir, "broken.json");
    const brokenBadgePath = path.join(badgesDir, "broken.json");
    const validClonePath = path.join(glossaryDir, "clone.json");

    fs.writeFileSync(brokenGlossaryPath, '{"slug": "broken", "term":', "utf8");
    fs.writeFileSync(brokenBadgePath, '{"id": "broken", "name":', "utf8");
    fs.copyFileSync(sourceClonePath, validClonePath);

    let result;
    assert.doesNotThrow(() => {
      result = validateAllContent(tmpRoot);
    });

    assert.equal(result.valid, false);
    assert.equal(result.counts.glossary, 2);
    assert.equal(result.counts.badges, 1);

    const invalidJsonErrors = result.errors
      .filter((e) => e.includes("invalid JSON"))
      .map(normalizeDiagnostic);

    assert.equal(
      invalidJsonErrors.length,
      2,
      `Expected 2 invalid JSON diagnostics, got: ${result.errors.join("; ")}`
    );
    assert.equal(
      invalidJsonErrors.filter((e) => e.includes("content/glossary/broken.json")).length,
      1,
      `Expected 1 invalid JSON diagnostic for content/glossary/broken.json, got: ${invalidJsonErrors.join("; ")}`
    );
    assert.equal(
      invalidJsonErrors.filter((e) => e.includes("content/badges/broken.json")).length,
      1,
      `Expected 1 invalid JSON diagnostic for content/badges/broken.json, got: ${invalidJsonErrors.join("; ")}`
    );
    assert.equal(
      result.errors.map(normalizeDiagnostic).some((e) => e.includes("content/glossary/clone.json")),
      false,
      `Expected no diagnostic for valid file content/glossary/clone.json, got: ${result.errors.join("; ")}`
    );
    assert.equal(
      result.errors.length,
      2,
      `Expected only the 2 invalid JSON diagnostics, got: ${result.errors.join("; ")}`
    );

    fs.unlinkSync(brokenGlossaryPath);
    fs.unlinkSync(brokenBadgePath);

    let resolvedResult;
    assert.doesNotThrow(() => {
      resolvedResult = validateAllContent(tmpRoot);
    });

    assert.equal(
      resolvedResult.valid,
      true,
      `Expected valid content after removing broken files, got: ${resolvedResult.errors.join("; ")}`
    );
    assert.deepEqual(resolvedResult.errors, []);
    assert.equal(resolvedResult.counts.glossary, 1);
    assert.equal(resolvedResult.counts.badges, 0);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
