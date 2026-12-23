import test from "node:test";
import assert from "node:assert/strict";
import { createRepoState, dispatchCommand } from "../src/sim/git-engine.js";
import { evaluateQuestChecks } from "../src/sim/quest-evaluator.js";

test("command-matches passes on matching history, fails otherwise, and handles invalid regex", () => {
  let state = createRepoState();
  state = dispatchCommand(state, "git init").state;

  const pass = evaluateQuestChecks(state, {
    checks: [{ type: "command-matches", pattern: "^git init$" }]
  });
  assert.equal(pass.passed, true);
  assert.equal(pass.results[0].passed, true);

  const miss = evaluateQuestChecks(state, {
    checks: [{ type: "command-matches", pattern: "^git commit" }]
  });
  assert.equal(miss.passed, false);

  const invalid = evaluateQuestChecks(state, {
    checks: [{ type: "command-matches", pattern: "[unclosed" }]
  });
  assert.equal(invalid.passed, false);
});

test("branch-exists checks own branch keys only", () => {
  const state = createRepoState({
    initialized: true,
    branches: { main: null, "feat/login": null }
  });

  assert.equal(
    evaluateQuestChecks(state, { checks: [{ type: "branch-exists", branch: "feat/login" }] }).passed,
    true
  );
  assert.equal(
    evaluateQuestChecks(state, { checks: [{ type: "branch-exists", branch: "missing" }] }).passed,
    false
  );
  assert.equal(
    evaluateQuestChecks(state, { checks: [{ type: "branch-exists", branch: "toString" }] }).passed,
    false
  );
});

test("commit-count defaults min to 1 and supports custom min", () => {
  let state = createRepoState();
  state = dispatchCommand(state, "git init").state;

  assert.equal(
    evaluateQuestChecks(state, { checks: [{ type: "commit-count" }] }).passed,
    false
  );

  state = dispatchCommand(state, 'echo "hi" > README.md').state;
  state = dispatchCommand(state, "git add README.md").state;
  state = dispatchCommand(state, 'git commit -m "first"').state;

  assert.equal(
    evaluateQuestChecks(state, { checks: [{ type: "commit-count" }] }).passed,
    true
  );
  assert.equal(
    evaluateQuestChecks(state, { checks: [{ type: "commit-count", min: 2 }] }).passed,
    false
  );
});

test("head-at requires HEAD pointing to the matching branch", () => {
  const onMain = createRepoState({
    initialized: true,
    head: { type: "branch", ref: "main" }
  });
  assert.equal(
    evaluateQuestChecks(onMain, { checks: [{ type: "head-at", branch: "main" }] }).passed,
    true
  );
  assert.equal(
    evaluateQuestChecks(onMain, { checks: [{ type: "head-at", branch: "dev" }] }).passed,
    false
  );

  const detached = createRepoState({
    initialized: true,
    head: { type: "detached", commitId: "c000001" }
  });
  assert.equal(
    evaluateQuestChecks(detached, { checks: [{ type: "head-at", branch: "main" }] }).passed,
    false
  );
});

test("clean-working-tree detects untracked, staged, and unstaged changes", () => {
  let state = createRepoState();
  state = dispatchCommand(state, "git init").state;
  assert.equal(
    evaluateQuestChecks(state, { checks: [{ type: "clean-working-tree" }] }).passed,
    true
  );

  state = dispatchCommand(state, 'echo "hi" > README.md').state;
  assert.equal(
    evaluateQuestChecks(state, { checks: [{ type: "clean-working-tree" }] }).passed,
    false
  );

  state = dispatchCommand(state, "git add README.md").state;
  assert.equal(
    evaluateQuestChecks(state, { checks: [{ type: "clean-working-tree" }] }).passed,
    false
  );

  state = dispatchCommand(state, 'git commit -m "add readme"').state;
  assert.equal(
    evaluateQuestChecks(state, { checks: [{ type: "clean-working-tree" }] }).passed,
    true
  );

  state = dispatchCommand(state, 'echo "more" >> README.md').state;
  assert.equal(
    evaluateQuestChecks(state, { checks: [{ type: "clean-working-tree" }] }).passed,
    false
  );
});

test("file-staged passes only while file has staged changes and resets after commit", () => {
  let state = createRepoState();
  state = dispatchCommand(state, "git init").state;
  state = dispatchCommand(state, 'echo "hi" > README.md').state;

  assert.equal(
    evaluateQuestChecks(state, { checks: [{ type: "file-staged", path: "README.md" }] }).passed,
    false
  );

  state = dispatchCommand(state, "git add README.md").state;
  assert.equal(
    evaluateQuestChecks(state, { checks: [{ type: "file-staged", path: "README.md" }] }).passed,
    true
  );

  state = dispatchCommand(state, 'git commit -m "add readme"').state;
  assert.equal(
    evaluateQuestChecks(state, { checks: [{ type: "file-staged", path: "README.md" }] }).passed,
    false
  );
});

test("remote-exists handles missing remotes safely", () => {
  const withoutRemotes = createRepoState({ initialized: true });
  assert.equal(
    evaluateQuestChecks(withoutRemotes, { checks: [{ type: "remote-exists", remote: "origin" }] }).passed,
    false
  );

  const withRemotes = { ...withoutRemotes, remotes: { origin: "https://example.com/repo.git" } };
  assert.equal(
    evaluateQuestChecks(withRemotes, { checks: [{ type: "remote-exists", remote: "origin" }] }).passed,
    true
  );
});

test("handles empty checks, unknown check type, and multiple checks", () => {
  const state = createRepoState({ initialized: true });

  const empty = evaluateQuestChecks(state, { checks: [] });
  assert.equal(empty.passed, false);
  assert.deepEqual(empty.results, []);

  const unknown = evaluateQuestChecks(state, { checks: [{ type: "not-a-check" }] });
  assert.equal(unknown.passed, false);
  assert.equal(unknown.results.length, 1);

  const mixed = evaluateQuestChecks(state, {
    checks: [
      { type: "head-at", branch: "main" },
      { type: "commit-count", min: 1 }
    ]
  });
  assert.equal(mixed.passed, false);
  assert.equal(mixed.results[0].passed, true);
  assert.equal(mixed.results[1].passed, false);
});
