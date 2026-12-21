import test from "node:test";
import assert from "node:assert/strict";
import {
  COMMAND_REGISTRY,
  cloneRepoState,
  createRepoState,
  dispatchCommand
} from "../src/sim/git-engine.js";

function run(state, command) {
  const outcome = dispatchCommand(state, command);
  assert.equal(outcome.ok, true, `${command}: ${outcome.output}`);
  return outcome;
}

function createCommittedRepo() {
  let state = createRepoState();
  state = run(state, "git init").state;
  state = run(state, "touch README.md").state;
  state = run(state, "git add README.md").state;
  state = run(state, 'git commit -m "Add README"').state;
  return state;
}

test("createRepoState creates independent deterministic maps and ignores malformed entries", () => {
  const state = createRepoState({
    workingTree: { "README.md": "hello" },
    commits: {
      c000001: { message: "Init", parents: ["c000000", 42], snapshot: { "b.txt": "2", "a.txt": "1" } },
      bad: null
    },
    stash: [null, { head: { type: "branch", ref: "main" }, workingTree: { "a.txt": "1" } }],
    head: { type: "invalid" },
    history: ["git status", 123]
  });
  const copy = cloneRepoState(state);

  assert.equal(state.initialized, false);
  assert.ok(state.workingTree instanceof Map);
  assert.deepEqual(state.head, { type: "branch", ref: "main" });
  assert.deepEqual(state.history, ["git status"]);
  assert.equal(state.commits.has("bad"), false);
  assert.equal(state.commits.get("c000001").id, "c000001");
  assert.deepEqual(state.commits.get("c000001").parents, ["c000000"]);
  assert.deepEqual([...state.commits.get("c000001").snapshot.keys()], ["a.txt", "b.txt"]);
  assert.equal(state.stash.length, 1);

  copy.workingTree.set("new.txt", "contents");
  copy.history.push("git add .");
  assert.equal(state.workingTree.has("new.txt"), false);
  assert.deepEqual(state.history, ["git status"]);
});

test("init, add, and commit create deterministic snapshots and IDs", () => {
  const first = createCommittedRepo();
  const second = createCommittedRepo();

  assert.deepEqual([...first.commits.keys()], ["c000001"]);
  assert.deepEqual([...second.commits.keys()], ["c000001"]);
  assert.equal(first.commits.get("c000001").id, "c000001");
  assert.equal(first.branches.get("main"), "c000001");
  assert.deepEqual(first.commits.get("c000001").parents, []);
  assert.deepEqual([...first.commits.get("c000001").snapshot], [["README.md", ""]]);
  assert.equal(first.index.get("README.md"), "");
  assert.equal(first.workingTree.get("README.md"), "");
});

test("commit snapshots keep deterministic sorted key order regardless of staging order", () => {
  let repoA = run(createRepoState(), "git init").state;
  repoA = run(repoA, "touch b.txt").state;
  repoA = run(repoA, "touch a.txt").state;
  repoA = run(repoA, "git add b.txt a.txt").state;
  repoA = run(repoA, 'git commit -m "Add files"').state;

  let repoB = run(createRepoState(), "git init").state;
  repoB = run(repoB, "touch a.txt").state;
  repoB = run(repoB, "touch b.txt").state;
  repoB = run(repoB, "git add a.txt b.txt").state;
  repoB = run(repoB, 'git commit -m "Add files"').state;

  assert.deepEqual(
    [...repoA.commits.get("c000001").snapshot.entries()],
    [...repoB.commits.get("c000001").snapshot.entries()]
  );
  assert.deepEqual([...repoA.commits.get("c000001").snapshot.keys()], ["a.txt", "b.txt"]);
});

test("status distinguishes untracked, staged, modified, deleted, and no-commit states", () => {
  let state = run(createRepoState(), "git init").state;

  const emptyStatus = run(state, "git status");
  assert.match(emptyStatus.output, /No commits yet/);
  assert.match(emptyStatus.output, /nothing to commit/);

  state = run(state, "touch notes.txt").state;
  const untrackedStatus = run(state, "git status");
  assert.match(untrackedStatus.output, /Untracked files:[\s\S]*notes\.txt/);
  assert.doesNotMatch(untrackedStatus.output, /Changes not staged for commit/);

  state = run(state, "git add notes.txt").state;
  const stagedStatus = run(state, "git status");
  assert.match(stagedStatus.output, /Changes to be committed:[\s\S]*new file:\s+notes\.txt/);

  state = run(state, "echo 'First update' > notes.txt").state;
  const bothStatus = run(state, "git status");
  assert.match(bothStatus.output, /Changes to be committed:[\s\S]*new file:\s+notes\.txt/);
  assert.match(bothStatus.output, /Changes not staged for commit:[\s\S]*modified:\s+notes\.txt/);

  state = run(state, "git add ./notes.txt").state;
  state = run(state, 'git commit -m "Add notes"').state;
  const cleanStatus = run(state, "git status");
  assert.match(cleanStatus.output, /nothing to commit, working tree clean/);
  assert.doesNotMatch(cleanStatus.output, /No commits yet/);

  state.workingTree.delete("notes.txt");
  const deletedUnstaged = run(state, "git status");
  assert.match(deletedUnstaged.output, /Changes not staged for commit:[\s\S]*deleted:\s+notes\.txt/);

  state = run(state, "git add notes.txt").state;
  const deletedStaged = run(state, "git status");
  assert.match(deletedStaged.output, /Changes to be committed:[\s\S]*deleted:\s+notes\.txt/);
});

test("echo and add distinguish working-tree edits from staged snapshots", () => {
  let state = createCommittedRepo();
  state = run(state, 'echo "First update" > README.md').state;
  assert.equal(state.commits.get("c000001").snapshot.get("README.md"), "");
  assert.equal(state.workingTree.get("README.md"), "First update");
  assert.equal(state.index.get("README.md"), "");

  const staged = run(state, "git add README.md");
  state = staged.state;
  assert.equal(staged.output, "Staged 1 path(s).");
  assert.equal(state.index.get("README.md"), "First update");
  const status = run(state, "git status");
  assert.match(status.output, /Changes to be committed:[\s\S]*README\.md/);

  const repeatAdd = run(state, "git add .");
  assert.equal(repeatAdd.changed, false);
  assert.equal(repeatAdd.output, "No changes added to the index.");

  const missingAdd = dispatchCommand(state, "git add missing.txt");
  assert.equal(missingAdd.ok, false);
  assert.match(missingAdd.output, /did not match any files/);
});

test("commits advance only the current branch and switch restores its snapshot", () => {
  let state = createCommittedRepo();
  state = run(state, "git switch -c feature/docs").state;
  state = run(state, 'echo "feature" > README.md').state;
  state = run(state, "git add .").state;
  state = run(state, 'git commit -m "Feature update"').state;

  assert.equal(state.branches.get("main"), "c000001");
  assert.equal(state.branches.get("feature/docs"), "c000002");
  assert.deepEqual(state.commits.get("c000002").parents, ["c000001"]);

  state = run(state, "git switch main").state;
  assert.equal(state.workingTree.get("README.md"), "");
  assert.equal(state.head.ref, "main");
});

test("creating a branch preserves staged, unstaged, and untracked changes", () => {
  let state = createCommittedRepo();
  state = run(state, 'echo "staged" > README.md').state;
  state = run(state, "git add README.md").state;
  state = run(state, 'echo "unstaged" > README.md').state;
  state = run(state, "touch local.txt").state;

  state = run(state, "git switch -c feature/local-work").state;

  assert.equal(state.head.ref, "feature/local-work");
  assert.equal(state.branches.get("feature/local-work"), "c000001");
  assert.equal(state.index.get("README.md"), "staged");
  assert.equal(state.workingTree.get("README.md"), "unstaged");
  assert.equal(state.workingTree.get("local.txt"), "");
});

test("switching branches preserves non-conflicting local changes", () => {
  let state = createCommittedRepo();
  state = run(state, "touch notes.txt").state;
  state = run(state, "git add notes.txt").state;
  state = run(state, 'git commit -m "Add notes"').state;
  state = run(state, "git switch -c feature/docs").state;
  state = run(state, 'echo "feature" > README.md').state;
  state = run(state, "git add README.md").state;
  state = run(state, 'git commit -m "Feature update"').state;
  state = run(state, "git switch main").state;
  state = run(state, 'echo "local notes" > notes.txt').state;
  state = run(state, "touch untracked.txt").state;

  state = run(state, "git switch feature/docs").state;

  assert.equal(state.workingTree.get("README.md"), "feature");
  assert.equal(state.index.get("README.md"), "feature");
  assert.equal(state.workingTree.get("notes.txt"), "local notes");
  assert.equal(state.index.get("notes.txt"), "");
  assert.equal(state.workingTree.get("untracked.txt"), "");
});

test("switching branches rejects only when a dirty path would be overwritten", () => {
  let state = createCommittedRepo();
  state = run(state, "git switch -c feature/docs").state;
  state = run(state, 'echo "feature" > README.md').state;
  state = run(state, "git add README.md").state;
  state = run(state, 'git commit -m "Feature update"').state;
  state = run(state, "git switch main").state;
  state = run(state, 'echo "local" > README.md').state;

  const outcome = dispatchCommand(state, "git switch feature/docs");
  assert.equal(outcome.ok, false);
  assert.match(outcome.output, /would be overwritten/);
  assert.equal(outcome.state.head.ref, "main");
  assert.equal(outcome.state.workingTree.get("README.md"), "local");
});

test("history tracks executed allowlisted commands and log displays decorations and parent links", () => {
  const state = createCommittedRepo();
  const loggedOneline = run(state, "git log --oneline");
  assert.match(loggedOneline.output, /^c000001 Add README$/);
  assert.deepEqual(loggedOneline.state.history.slice(-1), ["git log --oneline"]);
  assert.equal(
    loggedOneline.state.history.filter((command) => command.startsWith("git commit")).length,
    1
  );

  const loggedFull = run(state, "git log");
  assert.match(loggedFull.output, /^commit c000001 \(HEAD -> main\)\n    Add README$/);

  const mergeSeeded = createRepoState({
    initialized: true,
    commits: {
      c000001: { id: "c000001", message: "Base", parents: [], snapshot: {} },
      c000002: { id: "c000002", message: "Main work", parents: ["c000001"], snapshot: {} },
      c000003: { id: "c000003", message: "Feature work", parents: ["c000001"], snapshot: {} },
      c000004: { id: "c000004", message: "Merge feature", parents: ["c000002", "c000003"], snapshot: {} }
    },
    branches: { main: "c000004" },
    head: { type: "branch", ref: "main" }
  });
  const mergeLog = run(mergeSeeded, "git log --oneline");
  assert.deepEqual(mergeLog.output.split("\n"), [
    "c000004 Merge feature",
    "c000002 Main work",
    "c000003 Feature work",
    "c000001 Base"
  ]);
});

test("stash round-trips snapshots and refuses to overwrite dirty working tree on pop", () => {
  let state = createCommittedRepo();
  state = run(state, 'echo "temporary" > README.md').state;
  state = run(state, "git stash").state;
  assert.equal(state.workingTree.get("README.md"), "");
  assert.equal(state.stash.length, 1);

  const listed = run(state, "git stash list");
  assert.match(listed.output, /^stash@\{0\}: WIP on main$/);

  const dirtyState = run(state, 'echo "new work" > README.md').state;
  const blockedPop = dispatchCommand(dirtyState, "git stash pop");
  assert.equal(blockedPop.ok, false);
  assert.equal(blockedPop.state.stash.length, 1);
  assert.equal(blockedPop.state.workingTree.get("README.md"), "new work");

  state = run(state, "git stash pop").state;
  assert.equal(state.workingTree.get("README.md"), "temporary");
  assert.equal(state.stash.length, 0);
});

test("remotes, sparse commit IDs, and soft reset behave deterministically", () => {
  let state = createCommittedRepo();
  state = run(state, 'git remote add origin "https://example.test/repo.git"').state;
  assert.equal(state.remotes.get("origin"), "https://example.test/repo.git");
  assert.equal(run(state, "git remote").output, "origin");
  assert.match(
    run(state, "git remote -v").output,
    /^origin\thttps:\/\/example\.test\/repo\.git \(fetch\)\norigin\thttps:\/\/example\.test\/repo\.git \(push\)$/
  );

  state = run(state, 'echo "second" > README.md').state;
  state = run(state, "git add README.md").state;
  state = run(state, 'git commit -m "Second commit"').state;
  state = run(state, "git reset --soft HEAD~1").state;

  assert.equal(state.branches.get("main"), "c000001");
  assert.equal(state.workingTree.get("README.md"), "second");
  assert.equal(state.index.get("README.md"), "second");

  const reCommitted = run(state, 'git commit -m "Replacement commit"').state;
  assert.equal(reCommitted.branches.get("main"), "c000003");
  assert.equal(reCommitted.commits.has("c000002"), true);

  const sparse = createRepoState({
    initialized: true,
    commits: { c000005: { id: "c000005", message: "Seed", parents: [], snapshot: { "a.txt": "1" } } },
    branches: { main: "c000005" },
    index: { "a.txt": "2" },
    workingTree: { "a.txt": "2" },
    head: { type: "branch", ref: "main" }
  });
  const afterSparseCommit = run(sparse, 'git commit -m "Next"').state;
  assert.equal(afterSparseCommit.branches.get("main"), "c000006");
});

test("unknown, prototype, and shell/OS commands are rejected without throwing or history pollution", () => {
  const state = createRepoState();
  const rejectedCommands = [
    "whoami",
    "curl https://example.test",
    "git nonsense",
    "git status; whoami",
    "toString",
    "constructor",
    "__proto__",
    "valueOf",
    "hasOwnProperty",
    "git toString",
    "git constructor",
    "git __proto__",
    'echo "hi" > a.txt; whoami',
    'echo "hi" > a.txt && ls',
    'echo "hi" > $(whoami).txt',
    'echo "hi" > a.txt > b.txt'
  ];

  for (const command of rejectedCommands) {
    const outcome = dispatchCommand(state, command);
    assert.equal(outcome.ok, false, command);
    assert.equal(outcome.changed, false, command);
    assert.equal(outcome.state.initialized, false, command);
    assert.equal(outcome.state.history.length, 0, command);
  }
  assert.equal(Object.hasOwn(COMMAND_REGISTRY, "curl"), false);
  assert.equal(Object.getPrototypeOf(COMMAND_REGISTRY), null);
  assert.equal(Object.getPrototypeOf(COMMAND_REGISTRY.git), null);
});

test("shell operators are rejected outside quotes but allowed inside commit messages", () => {
  let state = createRepoState();
  state = run(state, "git init").state;
  state = run(state, "touch README.md").state;
  state = run(state, "git add README.md").state;
  state = run(state, 'git commit -m "Fix $5 price"').state;

  assert.equal(state.commits.get("c000001").message, "Fix $5 price");
  const rejected = dispatchCommand(state, 'git commit -m "Another message"; ls');
  assert.equal(rejected.ok, false);
  assert.match(rejected.output, /Command rejected/);
});

test("invalid paths, branch names, and failed commands return atomic failures without recording history", () => {
  const state = run(createRepoState(), "git init").state;
  const initialHistoryLength = state.history.length;

  const invalidCases = [
    "touch ../outside.txt",
    "touch C:/Windows/win.ini",
    "touch .",
    "touch ./",
    "touch dir/",
    'git commit -m "unclosed',
    "git branch HEAD",
    "git branch a..b",
    "git branch foo.lock",
    "git branch a//b",
    "git branch .hidden",
    "git branch foo/",
    "git remote add bad..name https://example.test/repo.git",
    "git commit -m \"Empty\""
  ];

  for (const command of invalidCases) {
    const outcome = dispatchCommand(state, command);
    assert.deepEqual(
      Object.keys(outcome).sort(),
      ["changed", "explanation", "ok", "output", "state"]
    );
    assert.equal(outcome.ok, false, command);
    assert.equal(outcome.changed, false, command);
    assert.equal(outcome.state.history.length, initialHistoryLength, command);
  }
  assert.equal(state.history.length, initialHistoryLength);
});
