import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { validateAllContent } from "../scripts/validate-content.js";

const CLONE_FIXTURE = path.join(process.cwd(), "content", "glossary", "clone.json");
const REL_CLONE_PATH = path.join("content", "glossary", "clone.json");

function withGlossaryFixture(mutate, fn) {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "opentrail-glossary-"));
  try {
    const glossaryDir = path.join(tmpRoot, "content", "glossary");
    fs.mkdirSync(glossaryDir, { recursive: true });
    const data = JSON.parse(fs.readFileSync(CLONE_FIXTURE, "utf8"));
    mutate(data);
    fs.writeFileSync(path.join(glossaryDir, "clone.json"), JSON.stringify(data));
    fn(validateAllContent(tmpRoot));
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

test("rejects related containing a non-string", () => {
  withGlossaryFixture(
    (data) => {
      data.related = [1];
    },
    (result) => {
      assert.equal(result.valid, false);
      assert.ok(
        result.errors.some((e) => e.includes(REL_CLONE_PATH) && e.includes("related")),
        `Expected path-specific error for related, got: ${result.errors.join("; ")}`
      );
    }
  );
});

test("rejects bare string, null, and mixed arrays for related", () => {
  for (const invalidValue of ["fork", null, ["fork", 1], ["fork", null]]) {
    withGlossaryFixture(
      (data) => {
        data.related = invalidValue;
      },
      (result) => {
        assert.equal(result.valid, false, `Expected invalid for related=${JSON.stringify(invalidValue)}`);
        assert.ok(
          result.errors.some((e) => e.includes(REL_CLONE_PATH) && e.includes("related")),
          `Expected path-specific error for related=${JSON.stringify(invalidValue)}, got: ${result.errors.join("; ")}`
        );
      }
    );
  }
});

test("accepts omitted, empty array, and string array for related", () => {
  const validCases = [
    (data) => {
      delete data.related;
    },
    (data) => {
      data.related = [];
    },
    (data) => {
      data.related = ["fork", "nonexistent-term"];
    }
  ];

  for (const mutate of validCases) {
    withGlossaryFixture(mutate, (result) => {
      assert.equal(result.valid, true, `Expected valid content, got: ${result.errors.join("; ")}`);
    });
  }
});