import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { validateAllContent } from "../scripts/validate-content.js";

function withGlossaryEntry(entry, callback) {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "opentrail-glossary-validation-"));
  const filePath = path.join("content", "glossary", `${entry.slug}.json`);
  try {
    const glossaryDir = path.join(tmpRoot, "content", "glossary");
    fs.mkdirSync(glossaryDir, { recursive: true });
    fs.writeFileSync(path.join(glossaryDir, `${entry.slug}.json`), JSON.stringify(entry));
    callback(validateAllContent(tmpRoot), filePath);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function validEntry(slug = "valid-slug") {
  return {
    slug,
    term: "Valid term",
    definition: "A definition with enough characters.",
    author: "tester"
  };
}

test("rejects invalid glossary slug, short term, and short definition with file-specific errors", () => {
  const entry = {
    ...validEntry("Bad_Slug"),
    term: "X",
    definition: "short"
  };

  withGlossaryEntry(entry, (result, filePath) => {
    assert.equal(result.valid, false);
    for (const field of ["slug", "term", "definition"]) {
      assert.ok(
        result.errors.some((error) => error.includes(filePath) && error.includes(field)),
        `Expected a file-specific error for ${field}; got: ${result.errors.join("; ")}`
      );
    }
  });
});

test("accepts glossary field values at the schema length boundaries", () => {
  for (const term of ["OK", "T".repeat(80)]) {
    withGlossaryEntry({ ...validEntry(), term, definition: "1234567890" }, (result) => {
      assert.equal(result.valid, true, `Expected valid content, got: ${result.errors.join("; ")}`);
    });
  }
});

test("rejects glossary terms longer than 80 characters", () => {
  withGlossaryEntry({ ...validEntry(), term: "T".repeat(81) }, (result, filePath) => {
    assert.equal(result.valid, false);
    assert.ok(
      result.errors.some((error) => error.includes(filePath) && error.includes("term")),
      `Expected a file-specific term error; got: ${result.errors.join("; ")}`
    );
  });
});
