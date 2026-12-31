import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildAllIndexes } from "../scripts/build-index.js";

const EXPECTED_INDEXES = [
  { file: "quests-index.json", arrayKey: "quests" },
  { file: "badges-index.json", arrayKey: "badges" },
  { file: "glossary-index.json", arrayKey: "terms" },
  { file: "tips-index.json", arrayKey: "tips" },
  { file: "contributors.json", arrayKey: "contributors" }
];

const EXPECTED_COUNTS = {
  quests: 0,
  badges: 0,
  glossary: 0,
  contributors: 0,
  tips: 0
};

function readAndAssertEmptyIndexes(rootDir) {
  const generatedDir = path.join(rootDir, "generated");
  const rawByFile = new Map();

  for (const { file, arrayKey } of EXPECTED_INDEXES) {
    const filePath = path.join(generatedDir, file);
    assert.equal(fs.existsSync(filePath), true, `Expected generated/${file} to exist`);

    const rawBytes = fs.readFileSync(filePath);
    let parsed;
    assert.doesNotThrow(() => {
      parsed = JSON.parse(rawBytes.toString("utf8"));
    }, `Expected generated/${file} to contain valid JSON`);

    assert.equal(parsed.count, 0, `Expected generated/${file} count to be 0`);
    assert.deepEqual(parsed[arrayKey], [], `Expected generated/${file} ${arrayKey} to be empty`);

    rawByFile.set(file, rawBytes);
  }

  return rawByFile;
}

test("buildAllIndexes generates deterministic empty indexes in an empty workspace", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "opentrail-empty-index-"));
  try {
    assert.deepEqual(fs.readdirSync(tmpRoot), [], "Expected temporary workspace to start empty");

    const firstCounts = buildAllIndexes(tmpRoot);
    assert.deepEqual(firstCounts, EXPECTED_COUNTS);
    const firstRunBytes = readAndAssertEmptyIndexes(tmpRoot);

    const secondCounts = buildAllIndexes(tmpRoot);
    assert.deepEqual(secondCounts, EXPECTED_COUNTS);
    const secondRunBytes = readAndAssertEmptyIndexes(tmpRoot);

    for (const { file } of EXPECTED_INDEXES) {
      assert.deepEqual(
        secondRunBytes.get(file),
        firstRunBytes.get(file),
        `Expected generated/${file} to be byte-for-byte identical across runs`
      );
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
