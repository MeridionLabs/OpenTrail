import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { buildAllIndexes } from "../scripts/build-index.js";

test("buildAllIndexes writes sorted tips with title fallback in a temp workspace", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "opentrail-tips-index-"));
  try {
    const tipsDir = path.join(tmpRoot, "content", "tips");
    fs.mkdirSync(tipsDir, { recursive: true });
    fs.writeFileSync(path.join(tipsDir, "z.md"), "# Z tip title\nTip content.\n");
    fs.writeFileSync(path.join(tipsDir, "a.md"), "Tip content without a heading.\n");
    fs.writeFileSync(path.join(tipsDir, "_draft.md"), "# Draft tip\n");
    fs.writeFileSync(path.join(tipsDir, "control.json"), JSON.stringify({ title: "Not a tip" }));

    const counts = buildAllIndexes(tmpRoot);
    const index = JSON.parse(
      fs.readFileSync(path.join(tmpRoot, "generated", "tips-index.json"), "utf8")
    );

    assert.equal(counts.tips, 2);
    assert.equal(index.count, 2);
    assert.deepEqual(index.tips, [
      { slug: "a", title: "a", path: "content/tips/a.md" },
      { slug: "z", title: "Z tip title", path: "content/tips/z.md" }
    ]);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
