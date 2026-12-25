import test from "node:test";
import assert from "node:assert/strict";
import {
  COMMAND_REGISTRY,
  cloneRepoState,
  createRepoState,
  dispatchCommand,
  isAllowlistedCommand,
  parseCommand
} from "../src/sim/git-engine.js";

test("repository state initializes every deterministic field and deep-clones stash data", () => {
  assert.deepEqual(createRepoState(), {
    initialized: false,
    workingTree: {},
    index: {},
    commits: {},
    branches: {},
    head: { type: "branch", ref: "main" },
    stash: [],
    remotes: {},
    history: []
  });

  const state = createRepoState({
    initialized: true,
    stash: [{ workingTree: { "file.txt": "saved" }, parents: ["c000001"] }],
    remotes: { origin: "https://example.test/repo.git" }
  });
  const clone = cloneRepoState(state);

  assert.deepEqual(state.stash, [{ workingTree: { "file.txt": "saved" }, parents: ["c000001"] }]);
  assert.deepEqual(state.remotes, { origin: "https://example.test/repo.git" });
  assert.deepEqual(createRepoState().stash, []);
  assert.deepEqual(createRepoState().remotes, {});

  clone.stash[0].workingTree["file.txt"] = "changed";
  clone.stash[0].parents.push("c000002");
  clone.remotes.origin = "https://example.test/other.git";

  assert.equal(state.stash[0].workingTree["file.txt"], "saved");
  assert.deepEqual(state.stash[0].parents, ["c000001"]);
  assert.equal(state.remotes.origin, "https://example.test/repo.git");
});

test("repeated command sequences produce identical commit IDs and snapshots", () => {
  function runSequence() {
    let state = createRepoState();
    for (const command of [
      "git init",
      'echo "first" > file.txt',
      "git add file.txt",
      'git commit -m "first commit"',
      'echo "second" > file.txt',
      "git add file.txt",
      'git commit -m "second commit"'
    ]) {
      const result = dispatchCommand(state, command);
      assert.equal(result.ok, true, result.output);
      state = result.state;
    }
    return state;
  }

  const first = runSequence();
  const second = runSequence();

  assert.deepEqual(first, second);
  assert.deepEqual(Object.keys(first.commits), ["c000001", "c000002"]);
  assert.deepEqual(first.commits.c000001.parents, []);
  assert.deepEqual(first.commits.c000002.parents, ["c000001"]);
  assert.equal(first.commits.c000001.snapshot["file.txt"], "first\n");
  assert.equal(first.commits.c000002.snapshot["file.txt"], "second\n");
  assert.equal(first.branches.main, "c000002");
  assert.equal(first.head.ref, "main");
  assert.deepEqual(first.history, [
    "git init",
    'echo "first" > file.txt',
    "git add file.txt",
    'git commit -m "first commit"',
    'echo "second" > file.txt',
    "git add file.txt",
    'git commit -m "second commit"'
  ]);
});

test("registered command handlers extend the exact allowlist", () => {
  const command = "sim-test-command";
  COMMAND_REGISTRY.register(command, (state) => ({
    state,
    ok: true,
    output: "handled",
    explanation: "Executed a registered simulator command.",
    changed: false
  }));

  assert.equal(COMMAND_REGISTRY.has(command), true);
  assert.equal(isAllowlistedCommand(command), true);
  assert.equal(isAllowlistedCommand("sim-test-command; whoami"), false);
  assert.throws(() => COMMAND_REGISTRY.register(command, () => ({})), /already registered/);
  assert.throws(() => COMMAND_REGISTRY.register("whoami && curl", () => ({})), /Command names/);
  assert.throws(() => COMMAND_REGISTRY.register("git", () => ({})), /Command names/);

  const result = dispatchCommand(createRepoState(), command);
  assert.equal(result.ok, true);
  assert.equal(result.output, "handled");
  assert.deepEqual(result.state.history, [command]);

  const help = dispatchCommand(createRepoState(), "help");
  assert.match(help.output, /Supported Git subcommands: init, add, commit, status, log/);
  assert.match(help.output, /Sandbox helpers: touch, echo, ls, clear, help, sim-test-command/);
});

test("unknown, OS, and shell-chain commands fail without mutating repository state", () => {
  const state = createRepoState();
  for (const command of ["git push origin main", "rm -rf /", "curl https://example.test", "git status && ls"]) {
    assert.equal(isAllowlistedCommand(command), false, command);
    const result = dispatchCommand(state, command);
    assert.equal(result.ok, false, command);
    assert.equal(result.changed, false, command);
    assert.deepEqual(result.state, state, command);
  }
});

test("git switch -c carries staged, unstaged, and untracked changes", () => {
  let state = createRepoState();
  for (const command of [
    "git init",
    'echo "base" > tracked.txt',
    "git add tracked.txt",
    'git commit -m "base"',
    'echo "staged" > tracked.txt',
    "git add tracked.txt",
    'echo "unstaged" > tracked.txt',
    'echo "leftover" > leftover.txt',
    "git switch -c feature"
  ]) {
    const result = dispatchCommand(state, command);
    assert.equal(result.ok, true, `${command}: ${result.output}`);
    state = result.state;
  }

  assert.equal(state.head.type, "branch");
  assert.equal(state.head.ref, "feature");
  assert.equal(state.branches.feature, "c000001");
  assert.equal(state.index["tracked.txt"], "staged\n");
  assert.equal(state.workingTree["tracked.txt"], "unstaged\n");
  assert.equal(state.workingTree["leftover.txt"], "leftover\n");
});

test("plain git switch carries safe changes but refuses files overwritten by the target", () => {
  let state = createRepoState();
  for (const command of [
    "git init",
    'echo "base" > shared.txt',
    'echo "base" > changed.txt',
    "git add .",
    'git commit -m "base"',
    "git switch -c feature",
    'echo "feature" > changed.txt',
    "git add changed.txt",
    'git commit -m "feature change"',
    "git switch main",
    'echo "local" > shared.txt',
    'echo "untracked" > notes.txt'
  ]) {
    const result = dispatchCommand(state, command);
    assert.equal(result.ok, true, `${command}: ${result.output}`);
    state = result.state;
  }

  const safeSwitch = dispatchCommand(state, "git switch feature");
  assert.equal(safeSwitch.ok, true, safeSwitch.output);
  assert.equal(safeSwitch.state.workingTree["shared.txt"], "local\n");
  assert.equal(safeSwitch.state.workingTree["changed.txt"], "feature\n");
  assert.equal(safeSwitch.state.workingTree["notes.txt"], "untracked\n");

  const conflictingState = dispatchCommand(state, 'echo "local change" > changed.txt').state;
  const conflict = dispatchCommand(conflictingState, "git switch feature");
  assert.equal(conflict.ok, false);
  assert.match(conflict.output, /changed\.txt/);
  assert.deepEqual(conflict.state, conflictingState);
});

test("shell operators are rejected outside quotes but accepted as quoted commit text", () => {
  const parsed = parseCommand('git commit -m "Fix $5 price"');
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.tokens.map((token) => token.value), ["git", "commit", "-m", "Fix $5 price"]);
  assert.equal(parseCommand("git status && ls").ok, false);

  let state = createRepoState();
  for (const command of ["git init", "touch price.txt", "git add price.txt"]) {
    state = dispatchCommand(state, command).state;
  }
  const commit = dispatchCommand(state, 'git commit -m "Fix $5 price"');
  assert.equal(commit.ok, true, commit.output);
  assert.equal(commit.state.commits.c000001.message, "Fix $5 price");
});
