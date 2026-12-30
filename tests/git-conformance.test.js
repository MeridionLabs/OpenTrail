import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createRepoState,
  dispatchCommand,
  getHeadCommitId,
  getRepoDiffSummary,
  normalizeFilePath,
  parseCommand
} from "../src/sim/git-engine.js";

const FIXED_AUTHOR_NAME = "OpenTrail Test";
const FIXED_AUTHOR_EMAIL = "test@opentrail.dev";
const BASE_TIMESTAMP_MS = Date.UTC(2026, 0, 1, 0, 0, 0);

function compareByteOrder(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Conformance scenarios executed identically against both the pure-JS simulator
 * and real Git in an isolated temporary directory.
 *
 * Each step is either:
 * - a command string: `"git init"`, `"git add ."`, `"git commit -m \"msg\""`, `"git status"`, `"git log"`, `"touch ..."`, `"echo \"...\" > ..."`
 * - or a workspace file operation:
 *   `{ op: "write" | "append", path: string, content: string }`
 *   `{ op: "delete", path: string }`
 *
 * @type {Array<{ name: string, steps: Array<string | { op: "write" | "append", path: string, content: string } | { op: "delete", path: string }> }>}
 */
export const CONFORMANCE_SCENARIOS = [
  {
    name: "uninitialized errors, git init, idempotent re-init, and unborn status/log",
    steps: [
      "git status",
      "git add README.md",
      'git commit -m "Too early"',
      "git log",
      "git init",
      "git status",
      "git init",
      "git status",
      "git log"
    ]
  },
  {
    name: "single-file lifecycle: create, stage, commit, clean status, and log",
    steps: [
      "git init",
      "touch README.md",
      "git status",
      "git add README.md",
      "git status",
      'git commit -m "Initial commit"',
      "git status",
      "git log",
      "git log --oneline",
      "git log --oneline --decorate"
    ]
  },
  {
    name: "staged vs unstaged edits and untracked files simultaneously",
    steps: [
      "git init",
      { op: "write", path: "app.js", content: "console.log('v1');\n" },
      "git add app.js",
      'git commit -m "Add app.js"',
      { op: "write", path: "app.js", content: "console.log('v2');\n" },
      "git status",
      "git add app.js",
      { op: "write", path: "app.js", content: "console.log('v3');\n" },
      { op: "write", path: "notes.txt", content: "scratchpad\n" },
      "git status",
      "git status -s",
      'git commit -m "Commit staged v2 edit"',
      "git status",
      "git add .",
      'git commit -m "Commit remaining v3 and notes"',
      "git status",
      "git log",
      "git log --oneline"
    ]
  },
  {
    name: "nested directories, deletions, commit -am, and log -n",
    steps: [
      "git init",
      { op: "write", path: "docs/a.md", content: "# A\n" },
      { op: "write", path: "docs/b.md", content: "# B\n" },
      "git status",
      "git status -uall",
      "git add docs/a.md",
      "git status",
      "git add .",
      'git commit -m "Add docs"',
      { op: "delete", path: "docs/a.md" },
      "git status",
      "git add docs/a.md",
      "git status",
      'git commit -m "Remove docs/a.md"',
      { op: "write", path: "docs/b.md", content: "# B updated\n" },
      { op: "write", path: "untracked.txt", content: "ignore me\n" },
      'git commit -am "Update docs/b.md via -am"',
      "git status",
      "git log -n 2",
      "git log --oneline -n 2"
    ]
  },
  {
    name: "add and commit validation failures leave state intact",
    steps: [
      "git init",
      "git add",
      { op: "write", path: "real.txt", content: "hello\n" },
      "git add real.txt missing.txt",
      "git status",
      'git commit -m "Nothing staged yet"',
      "git add real.txt",
      'git commit -m ""',
      "git status",
      'git commit -m "Commit real.txt"',
      'git commit -m "Nothing changed"',
      "git log --oneline"
    ]
  },
  {
    name: "sandbox helpers (touch, echo >, echo >>) match working tree and commits",
    steps: [
      "git init",
      "touch todo.txt",
      'echo "first line" > todo.txt',
      'echo "second line" >> todo.txt',
      "git status",
      "git add todo.txt",
      'git commit -m "Add todo list"',
      "git log --oneline"
    ]
  },
  {
    name: "failed commands do not mutate working tree or index (touch a ../b, refused commit -am)",
    steps: [
      "git init",
      { op: "write", path: "f.txt", content: "v1\n" },
      "git add f.txt",
      'git commit -m "one"',
      "touch a ../b",
      "git status -s",
      { op: "write", path: "f.txt", content: "v2\n" },
      "git add f.txt",
      { op: "write", path: "f.txt", content: "v1\n" },
      "git status -s",
      'git commit -am "two"',
      "git status -s"
    ]
  },
  {
    name: "multiple -m flags join paragraphs and git log indents every line",
    steps: [
      "git init",
      { op: "write", path: "notes.md", content: "hello\n" },
      "git add notes.md",
      'git commit -m "first" -m "second"',
      "git log",
      "git log --oneline",
      { op: "write", path: "notes.md", content: "world\n" },
      'git commit -a --message="alpha" -m "beta" -m "gamma"',
      "git log",
      "git log --oneline"
    ]
  },
  {
    name: "git status -s matches -u modes and trailing slash in git add",
    steps: [
      "git init",
      { op: "write", path: "README.md", content: "# Root\n" },
      { op: "write", path: "docs/a", content: "doc a\n" },
      "git status -s",
      "git status -s -uall",
      "git status -s -uno",
      "git add missing/",
      "git add docs/",
      "git status -s",
      'git commit -m "Add docs via trailing slash"'
    ]
  },
  {
    name: "staged deletion plus recreated file in git status -s and byte-order path sorting",
    steps: [
      "git init",
      { op: "write", path: "README.md", content: "readme\n" },
      { op: "write", path: "a", content: "1\n" },
      { op: "write", path: "app.js", content: "app\n" },
      "git add README.md a app.js",
      'git commit -m "Initial files"',
      { op: "delete", path: "a" },
      "git add a",
      { op: "write", path: "a", content: "2\n" },
      { op: "write", path: "README.md", content: "readme v2\n" },
      { op: "write", path: "app.js", content: "app v2\n" },
      "git status -s",
      "git status",
      "git add README.md app.js",
      "git status -s",
      "git status"
    ]
  },
  {
    name: "git init invalid branch and option failures leave repo uninitialized",
    steps: [
      'git init -b "bad branch"',
      "git init --initial-branch=",
      "git init --badopt",
      "git status",
      "git init",
      "git status -s"
    ]
  },
  {
    name: "add, commit, status, and log invalid flag/argument failures leave state intact",
    steps: [
      "git init",
      { op: "write", path: "a.txt", content: "v1\n" },
      "git add --badopt",
      "git status -s",
      "git add a.txt",
      "git commit -m",
      "git commit -am",
      "git commit --badopt",
      "git status -s",
      'git commit -m "Commit a"',
      "git status --badopt",
      "git log -n abc",
      "git log --max-count=abc",
      "git log -n 1x",
      "git log --badopt",
      "git log --oneline"
    ]
  },
  {
    name: "sandbox helper invalid invocations leave workspace untouched",
    steps: [
      "git init",
      "touch",
      "touch docs/",
      'echo "bad" > a b',
      'echo "bad" > ../outside.txt',
      'echo "bad" > docs/',
      "git status -s",
      "touch ok.txt",
      "git add ok.txt",
      'git commit -m "Only ok.txt"',
      "git log --oneline"
    ]
  }
];

/**
 * Formats a clear, structured conformance failure message identifying the scenario,
 * step, mismatched dimension, and both Simulator and Real Git values.
 *
 * @param {{ scenario: string, stepIndex: number, stepLabel: string }} ctx
 * @param {string} dimension
 * @param {unknown} simValue
 * @param {unknown} realValue
 * @param {string} [detail]
 */
export function assertConformanceEqual(ctx, dimension, simValue, realValue, detail = "") {
  try {
    assert.deepEqual(simValue, realValue);
  } catch {
    const header = `Conformance mismatch in scenario "${ctx.scenario}" at step ${ctx.stepIndex} (${ctx.stepLabel}) [${dimension}]`;
    const extra = detail ? `\nDetail: ${detail}` : "";
    assert.fail(
      `${header}${extra}\n  Simulator: ${JSON.stringify(simValue, null, 2)}\n  Real Git:  ${JSON.stringify(realValue, null, 2)}`
    );
  }
}

/**
 * Creates deterministic environment variables and isolated gitconfig for real Git.
 * @param {string} tmpRoot
 */
function createGitEnvFactory(tmpRoot) {
  const gitConfigPath = path.join(tmpRoot, ".gitconfig");
  fs.writeFileSync(
    gitConfigPath,
    [
      "[init]",
      "\tdefaultBranch = main",
      "[core]",
      "\tautocrlf = false",
      "\tquotepath = false",
      "[user]",
      `\tname = ${FIXED_AUTHOR_NAME}`,
      `\temail = ${FIXED_AUTHOR_EMAIL}`,
      ""
    ].join("\n"),
    "utf8"
  );

  const cleanBaseEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    const upper = key.toUpperCase();
    if (!upper.startsWith("GIT_") || upper === "GIT_EXEC_PATH") {
      cleanBaseEnv[key] = value;
    }
  }

  return (stepIndex) => {
    const isoDate = new Date(BASE_TIMESTAMP_MS + stepIndex * 1000).toISOString();
    return {
      ...cleanBaseEnv,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: gitConfigPath,
      GIT_CEILING_DIRECTORIES: os.tmpdir(),
      GIT_AUTHOR_NAME: FIXED_AUTHOR_NAME,
      GIT_AUTHOR_EMAIL: FIXED_AUTHOR_EMAIL,
      GIT_AUTHOR_DATE: isoDate,
      GIT_COMMITTER_NAME: FIXED_AUTHOR_NAME,
      GIT_COMMITTER_EMAIL: FIXED_AUTHOR_EMAIL,
      GIT_COMMITTER_DATE: isoDate,
      LC_ALL: "C",
      LANG: "C"
    };
  };
}

/**
 * Executes real `git` with exact parsed arguments (no shell interpolation).
 * @param {string} repoDir
 * @param {string[]} args
 * @param {Record<string, string | undefined>} env
 */
function runRealGit(repoDir, args, env) {
  const res = spawnSync("git", args, {
    cwd: repoDir,
    env,
    encoding: "utf8"
  });
  if (res.error) {
    throw res.error;
  }
  return {
    exitCode: res.status ?? 1,
    stdout: (res.stdout ?? "").replace(/\r\n/g, "\n"),
    stderr: (res.stderr ?? "").replace(/\r\n/g, "\n")
  };
}

/**
 * Reads the real working tree recursively (excluding `.git/`).
 * @param {string} repoDir
 * @returns {Record<string, string>}
 */
function readRealWorkingTree(repoDir) {
  /** @type {Record<string, string>} */
  const files = {};

  function walk(currentDir, prefix) {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true });
    entries.sort((a, b) => compareByteOrder(a.name, b.name));
    for (const entry of entries) {
      if (entry.name === ".git") continue;
      const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
      const fullPath = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, relPath);
      } else if (entry.isFile()) {
        files[relPath] = fs.readFileSync(fullPath, "utf8").replace(/\r\n/g, "\n");
      }
    }
  }

  walk(repoDir, "");
  return files;
}

/**
 * Reads staged file snapshots from real Git's index via `git ls-files --stage -z`.
 * @param {string} repoDir
 * @param {Record<string, string | undefined>} env
 * @returns {Record<string, string>}
 */
function readRealIndexSnapshot(repoDir, env) {
  const lsRes = runRealGit(repoDir, ["ls-files", "--stage", "-z"], env);
  assert.equal(lsRes.exitCode, 0, `git ls-files failed: ${lsRes.stderr}`);

  /** @type {Record<string, string>} */
  const index = {};
  const records = lsRes.stdout.split("\0").filter(Boolean);
  for (const record of records) {
    const tabIdx = record.indexOf("\t");
    if (tabIdx === -1) continue;
    const meta = record.slice(0, tabIdx).trim().split(/\s+/);
    const filePath = record.slice(tabIdx + 1);
    const blobHash = meta[1];
    const catRes = runRealGit(repoDir, ["cat-file", "-p", blobHash], env);
    assert.equal(catRes.exitCode, 0, `git cat-file failed for ${filePath}: ${catRes.stderr}`);
    index[filePath] = catRes.stdout;
  }

  return Object.fromEntries(Object.entries(index).sort(([a], [b]) => compareByteOrder(a, b)));
}

/**
 * Reads staged / unstaged / untracked classification from `git status --porcelain=v1 --no-renames -uall`.
 * @param {string} repoDir
 * @param {Record<string, string | undefined>} env
 */
function readRealDiffSummary(repoDir, env) {
  const res = runRealGit(repoDir, ["status", "--porcelain=v1", "--no-renames", "-uall"], env);
  assert.equal(res.exitCode, 0, `git status --porcelain failed: ${res.stderr}`);

  const staged = [];
  const unstaged = [];
  const untracked = [];

  for (const line of res.stdout.split("\n")) {
    if (!line) continue;
    const x = line[0];
    const y = line[1];
    const filePath = line.slice(3);

    if (x === "?" && y === "?") {
      untracked.push(filePath);
      continue;
    }
    if (x !== " ") {
      const statusMap = { A: "new file", M: "modified", D: "deleted" };
      staged.push({ status: statusMap[x] ?? x, code: x, path: filePath });
    }
    if (y !== " ") {
      const statusMap = { M: "modified", D: "deleted" };
      unstaged.push({ status: statusMap[y] ?? y, code: y, path: filePath });
    }
  }

  staged.sort((a, b) => compareByteOrder(a.path, b.path));
  unstaged.sort((a, b) => compareByteOrder(a.path, b.path));
  untracked.sort(compareByteOrder);

  return { staged, unstaged, untracked };
}

/**
 * Reads a tree snapshot for a real commit hash via `git ls-tree -r -z`.
 * @param {string} repoDir
 * @param {string} commitHash
 * @param {Record<string, string | undefined>} env
 * @returns {Record<string, string>}
 */
function readRealCommitSnapshot(repoDir, commitHash, env) {
  const treeRes = runRealGit(repoDir, ["ls-tree", "-r", "-z", commitHash], env);
  assert.equal(treeRes.exitCode, 0, `git ls-tree failed for ${commitHash}: ${treeRes.stderr}`);

  /** @type {Record<string, string>} */
  const snapshot = {};
  for (const record of treeRes.stdout.split("\0").filter(Boolean)) {
    const tabIdx = record.indexOf("\t");
    if (tabIdx === -1) continue;
    const meta = record.slice(0, tabIdx).trim().split(/\s+/);
    const filePath = record.slice(tabIdx + 1);
    const blobHash = meta[2];
    const catRes = runRealGit(repoDir, ["cat-file", "-p", blobHash], env);
    assert.equal(catRes.exitCode, 0, `git cat-file failed for ${filePath}: ${catRes.stderr}`);
    snapshot[filePath] = catRes.stdout;
  }

  return Object.fromEntries(Object.entries(snapshot).sort(([a], [b]) => compareByteOrder(a, b)));
}

/**
 * Canonicalizes a commit DAG (excluding raw commit hashes) so parent links,
 * commit count, commit snapshots, branch pointers, and HEAD can be compared
 * directly between the simulator and real Git.
 *
 * @param {{
 *   initialized: boolean,
 *   commits: Array<{ rawId: string, parents: string[], message: string, snapshot: Record<string, string> }>,
 *   branches: Record<string, string | null>,
 *   head: { type: "branch", ref: string, rawCommitId: string | null } | { type: "detached", rawCommitId: string | null }
 * }} dagInput
 */
function canonicalizeDag(dagInput) {
  if (!dagInput.initialized) {
    return { initialized: false, commitCount: 0, commits: [], branches: {}, head: null };
  }

  const byId = new Map(dagInput.commits.map((c) => [c.rawId, c]));
  const idMap = new Map();
  const remaining = new Set(byId.keys());
  const canonicalCommits = [];

  while (remaining.size > 0) {
    const ready = [...remaining]
      .filter((id) => byId.get(id).parents.every((p) => idMap.has(p)))
      .map((id) => {
        const node = byId.get(id);
        const canonicalParents = node.parents.map((p) => idMap.get(p));
        return {
          rawId: id,
          parents: canonicalParents,
          message: node.message,
          snapshot: node.snapshot,
          sortKey: `${canonicalParents.join(",")}|${node.message}`
        };
      })
      .sort((a, b) => compareByteOrder(a.sortKey, b.sortKey));

    assert.ok(ready.length > 0, "Cycle detected while canonicalizing commit DAG");

    for (const item of ready) {
      const canonicalId = `commit#${canonicalCommits.length + 1}`;
      idMap.set(item.rawId, canonicalId);
      remaining.delete(item.rawId);
      canonicalCommits.push({
        id: canonicalId,
        parents: item.parents,
        message: item.message,
        snapshot: item.snapshot
      });
    }
  }

  const branches = {};
  for (const name of Object.keys(dagInput.branches).sort(compareByteOrder)) {
    const rawTarget = dagInput.branches[name];
    branches[name] = rawTarget ? idMap.get(rawTarget) ?? null : null;
  }

  const headCommit = dagInput.head.rawCommitId ? idMap.get(dagInput.head.rawCommitId) ?? null : null;
  const head =
    dagInput.head.type === "branch"
      ? { type: "branch", ref: dagInput.head.ref, commit: headCommit }
      : { type: "detached", commit: headCommit };

  return {
    initialized: true,
    commitCount: canonicalCommits.length,
    commits: canonicalCommits,
    branches,
    head
  };
}

function readSimDag(simState) {
  const commits = Object.values(simState.commits).map((c) => ({
    rawId: c.id,
    parents: [...c.parents],
    message: c.message,
    snapshot: c.snapshot
  }));
  const rawHeadId = getHeadCommitId(simState);
  return canonicalizeDag({
    initialized: simState.initialized,
    commits,
    branches: simState.branches,
    head:
      simState.head.type === "branch"
        ? { type: "branch", ref: simState.head.ref, rawCommitId: rawHeadId }
        : { type: "detached", rawCommitId: rawHeadId }
  });
}

function readRealDag(repoDir, env) {
  const initialized = fs.existsSync(path.join(repoDir, ".git", "HEAD"));
  if (!initialized) {
    return canonicalizeDag({
      initialized: false,
      commits: [],
      branches: {},
      head: { type: "branch", ref: "main", rawCommitId: null }
    });
  }

  const logRes = runRealGit(
    repoDir,
    ["log", "--all", "--topo-order", "--reverse", "-z", "--format=%H%x1f%P%x1f%B"],
    env
  );
  assert.equal(logRes.exitCode, 0, `git log --all failed: ${logRes.stderr}`);

  const commits = [];
  for (const record of logRes.stdout.split("\0")) {
    if (!record) continue;
    const [rawId, rawParents, rawMessage = ""] = record.split("\x1f");
    const parents = rawParents ? rawParents.split(" ").filter(Boolean) : [];
    commits.push({
      rawId,
      parents,
      message: rawMessage.replace(/\r?\n$/, ""),
      snapshot: readRealCommitSnapshot(repoDir, rawId, env)
    });
  }

  const refsRes = runRealGit(repoDir, ["show-ref", "--heads"], env);
  /** @type {Record<string, string | null>} */
  const branches = {};
  if (refsRes.exitCode === 0) {
    for (const line of refsRes.stdout.split("\n")) {
      if (!line.trim()) continue;
      const [hash, fullRef] = line.trim().split(/\s+/);
      const branchName = fullRef.replace(/^refs\/heads\//, "");
      branches[branchName] = hash;
    }
  } else {
    assert.equal(refsRes.stdout, "", `git show-ref failed unexpectedly: ${refsRes.stderr}`);
  }

  const symRes = runRealGit(repoDir, ["symbolic-ref", "--short", "HEAD"], env);
  const headRevRes = runRealGit(repoDir, ["rev-parse", "--verify", "HEAD"], env);
  const rawHeadId = headRevRes.exitCode === 0 ? headRevRes.stdout.trim() : null;

  let head;
  if (symRes.exitCode === 0) {
    const branchRef = symRes.stdout.trim();
    if (!Object.hasOwn(branches, branchRef)) {
      branches[branchRef] = rawHeadId;
    }
    head = { type: "branch", ref: branchRef, rawCommitId: rawHeadId };
  } else {
    head = { type: "detached", rawCommitId: rawHeadId };
  }

  return canonicalizeDag({ initialized: true, commits, branches, head });
}

/**
 * Parses `git status` long output into semantic sections (ignoring Git's parenthesized hints).
 * @param {string} output
 */
function parseLongGitStatus(output) {
  const result = {
    branch: null,
    noCommitsYet: false,
    staged: [],
    unstaged: [],
    untracked: [],
    summary: null
  };

  let section = null;
  for (const rawLine of output.split("\n")) {
    const line = rawLine.trimEnd();
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith("On branch ") || trimmed.startsWith("HEAD detached at ")) {
      result.branch = trimmed;
      section = null;
      continue;
    }
    if (trimmed === "No commits yet") {
      result.noCommitsYet = true;
      section = null;
      continue;
    }
    if (trimmed === "Changes to be committed:") {
      section = "staged";
      continue;
    }
    if (trimmed === "Changes not staged for commit:") {
      section = "unstaged";
      continue;
    }
    if (trimmed === "Untracked files:") {
      section = "untracked";
      continue;
    }
    if (trimmed.startsWith("(use \"git ")) {
      continue;
    }
    if (
      trimmed.startsWith("nothing to commit") ||
      trimmed.startsWith("no changes added to commit") ||
      trimmed.startsWith("nothing added to commit")
    ) {
      result.summary = trimmed;
      section = null;
      continue;
    }

    if (section === "staged") {
      result.staged.push(trimmed.replace(/\s+/g, " "));
    } else if (section === "unstaged") {
      result.unstaged.push(trimmed.replace(/\s+/g, " "));
    } else if (section === "untracked") {
      result.untracked.push(trimmed);
    }
  }

  return result;
}

/**
 * Parses `git log` output into hash-independent commit entries.
 * @param {string} output
 * @param {boolean} oneline
 * @param {boolean} decorate
 */
function parseGitLogOutput(output, oneline, decorate) {
  const entries = [];
  if (oneline) {
    for (const line of output.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (decorate) {
        const match = /^\S+\s+(?:\(([^)]+)\)\s+)?(.*)$/.exec(trimmed);
        assert.ok(match, `Could not parse --oneline --decorate log line: "${trimmed}"`);
        entries.push({ refs: match[1] ?? null, message: match[2] });
      } else {
        const match = /^\S+\s+(.*)$/.exec(trimmed);
        assert.ok(match, `Could not parse --oneline log line: "${trimmed}"`);
        entries.push({ message: match[1] });
      }
    }
    return entries;
  }

  let currentEntry = null;
  for (const rawLine of output.split("\n")) {
    const commitMatch = /^commit\s+\S+(?:\s+\(([^)]+)\))?$/.exec(rawLine.trim());
    if (commitMatch) {
      if (currentEntry) {
        entries.push({
          message: currentEntry.lines.join("\n"),
          ...(decorate ? { refs: currentEntry.refs } : {})
        });
      }
      currentEntry = {
        refs: commitMatch[1] ?? null,
        lines: []
      };
      continue;
    }
    if (currentEntry && rawLine.startsWith("    ")) {
      currentEntry.lines.push(rawLine.slice(4));
    }
  }

  if (currentEntry) {
    entries.push({
      message: currentEntry.lines.join("\n"),
      ...(decorate ? { refs: currentEntry.refs } : {})
    });
  }

  return entries;
}

function classifyErrorMeaning(text) {
  const lower = text.toLowerCase();
  if (lower.includes("not a git repository")) return "not-a-git-repo";
  if (lower.includes("does not have any commits yet")) return "no-commits-yet";
  if (lower.includes("invalid initial branch name") || lower.includes("is not a valid branch name")) {
    return "invalid-branch-name";
  }
  if (lower.includes("unknown option") || lower.includes("unsupported init argument") || lower.includes("unsupported option")) {
    return "unknown-option";
  }
  if (lower.includes("unrecognized argument")) return "unrecognized-argument";
  if (lower.includes("not an integer") || lower.includes("invalid count")) return "invalid-count";
  if (lower.includes("nothing specified, nothing added")) return "nothing-specified";
  if (lower.includes("did not match any files")) return "pathspec-unmatched";
  if (lower.includes("empty commit message")) return "empty-commit-message";
  if (lower.includes("switch `m' requires a value")) return "missing-m-value";
  if (lower.includes("nothing to commit, working tree clean")) return "working-tree-clean";
  if (lower.includes("nothing to commit")) return "nothing-to-commit";
  if (lower.includes("no changes added to commit")) return "no-changes-added";
  if (lower.includes("nothing added to commit")) return "untracked-only";
  return lower.trim();
}

/**
 * Compares exit status and core Git output meaning for a Git command step.
 * @param {{ scenario: string, stepIndex: number, stepLabel: string }} ctx
 * @param {string[]} args
 * @param {{ ok: boolean, output: string }} simRes
 * @param {{ exitCode: number, stdout: string, stderr: string }} realRes
 */
function compareGitCommandResult(ctx, args, simRes, realRes) {
  const realOk = realRes.exitCode === 0;
  assertConformanceEqual(
    ctx,
    "exitStatus",
    simRes.ok,
    realOk,
    `Simulator output: ${simRes.output}\nReal stdout: ${realRes.stdout}\nReal stderr: ${realRes.stderr}`
  );

  const subcommand = args[0];
  const combinedReal = [realRes.stdout.trim(), realRes.stderr.trim()].filter(Boolean).join("\n");

  if (!simRes.ok) {
    assertConformanceEqual(
      ctx,
      `errorMeaning(${subcommand})`,
      classifyErrorMeaning(simRes.output),
      classifyErrorMeaning(combinedReal)
    );
    return;
  }

  if (subcommand === "init") {
    const simKind = simRes.output.startsWith("Reinitialized") ? "reinit" : "init";
    const realKind = combinedReal.startsWith("Reinitialized") ? "reinit" : "init";
    assertConformanceEqual(ctx, "initOutput", simKind, realKind);
    return;
  }

  if (subcommand === "add") {
    if (args.length === 1) {
      assertConformanceEqual(
        ctx,
        "addNoArgsOutput",
        simRes.output.includes("Nothing specified, nothing added."),
        combinedReal.includes("Nothing specified, nothing added.")
      );
    }
    return;
  }

  if (subcommand === "commit") {
    const pattern = /^\[([^\s\]]+)(?:\s+\((root-commit)\))?\s+\S+\]\s+(.+)$/m;
    const simMatch = pattern.exec(simRes.output);
    const realMatch = pattern.exec(realRes.stdout);
    assertConformanceEqual(
      ctx,
      "commitOutput",
      simMatch ? { branch: simMatch[1], root: Boolean(simMatch[2]), message: simMatch[3] } : simRes.output,
      realMatch ? { branch: realMatch[1], root: Boolean(realMatch[2]), message: realMatch[3] } : realRes.stdout
    );
    return;
  }

  if (subcommand === "status") {
    const shortMode =
      args.includes("-s") ||
      args.includes("--short") ||
      args.includes("--porcelain") ||
      args.includes("--porcelain=v1");
    if (shortMode) {
      assertConformanceEqual(
        ctx,
        "statusShortOutput",
        simRes.output.trimEnd(),
        realRes.stdout.trimEnd()
      );
    } else {
      assertConformanceEqual(
        ctx,
        "statusCoreOutput",
        parseLongGitStatus(simRes.output),
        parseLongGitStatus(realRes.stdout)
      );
    }
    return;
  }

  if (subcommand === "log") {
    const oneline = args.includes("--oneline");
    const decorate = args.includes("--decorate") || args.includes("--decorate=short");
    assertConformanceEqual(
      ctx,
      "logCoreOutput",
      parseGitLogOutput(simRes.output, oneline, decorate),
      parseGitLogOutput(realRes.stdout, oneline, decorate)
    );
  }
}

/**
 * Applies a declarative workspace file step (`write`, `append`, `delete`) to both
 * the simulator state and the real temporary directory.
 */
function applyWorkspaceOp(simState, repoDir, step) {
  const relPath = normalizeFilePath(step.path);
  assert.ok(relPath, `Invalid scenario file path: ${step.path}`);
  const absPath = path.join(repoDir, ...relPath.split("/"));
  const nextState = createRepoState(simState);

  if (step.op === "write") {
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, step.content, "utf8");
    nextState.workingTree[relPath] = step.content;
  } else if (step.op === "append") {
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.appendFileSync(absPath, step.content, "utf8");
    nextState.workingTree[relPath] = `${nextState.workingTree[relPath] ?? ""}${step.content}`;
  } else if (step.op === "delete") {
    fs.rmSync(absPath, { force: true });
    delete nextState.workingTree[relPath];
  } else {
    assert.fail(`Unsupported workspace step op: ${String(step.op)}`);
  }

  return createRepoState(nextState);
}

/**
 * Checks independently whether a sandbox helper command (`touch`, `echo`) has valid paths.
 * @param {Array<{ value: string, quoted: boolean }>} tokens
 */
function areSandboxHelperArgsValid(tokens) {
  const cmd = tokens[0].value;
  if (cmd === "touch") {
    const args = tokens.slice(1);
    return args.length > 0 && args.every((t) => Boolean(normalizeFilePath(t.value)));
  }
  if (cmd === "echo") {
    const opIndex = tokens.findIndex(
      (t, idx) => idx > 0 && !t.quoted && (t.value === ">" || t.value === ">>")
    );
    if (opIndex === -1) return true;
    const targets = tokens.slice(opIndex + 1);
    return targets.length === 1 && Boolean(normalizeFilePath(targets[0].value));
  }
  return true;
}

/**
 * Applies a sandbox helper command (`touch`, `echo`) to the real temporary directory
 * so non-OS-specific helpers execute identically on Windows, macOS, and Linux.
 */
function applySandboxHelperToRealDir(repoDir, tokens) {
  const cmd = tokens[0].value;
  if (cmd === "touch") {
    for (const token of tokens.slice(1)) {
      const relPath = normalizeFilePath(token.value);
      assert.ok(relPath, `Invalid touch path: ${token.value}`);
      const absPath = path.join(repoDir, ...relPath.split("/"));
      fs.mkdirSync(path.dirname(absPath), { recursive: true });
      if (!fs.existsSync(absPath)) {
        fs.writeFileSync(absPath, "", "utf8");
      }
    }
    return;
  }

  if (cmd === "echo") {
    const opIndex = tokens.findIndex(
      (t, idx) => idx > 0 && !t.quoted && (t.value === ">" || t.value === ">>")
    );
    if (opIndex === -1) return;
    const op = tokens[opIndex].value;
    const target = normalizeFilePath(tokens[opIndex + 1]?.value ?? "");
    assert.ok(target, "Invalid echo target path");
    const absPath = path.join(repoDir, ...target.split("/"));
    const line = `${tokens
      .slice(1, opIndex)
      .map((t) => t.value)
      .join(" ")}\n`;
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    if (op === ">>") {
      fs.appendFileSync(absPath, line, "utf8");
    } else {
      fs.writeFileSync(absPath, line, "utf8");
    }
  }
}

/**
 * Runs a single conformance scenario end-to-end against both the simulator and real Git.
 * @param {{ name: string, steps: Array<any> }} scenario
 */
export function runConformanceScenario(scenario) {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "opentrail-conformance-"));
  const repoDir = path.join(tmpRoot, "repo");
  fs.mkdirSync(repoDir, { recursive: true });
  const envForStep = createGitEnvFactory(tmpRoot);

  try {
    let simState = createRepoState();

    scenario.steps.forEach((step, stepIndex) => {
      const stepLabel = typeof step === "string" ? step : `${step.op} ${step.path}`;
      const ctx = { scenario: scenario.name, stepIndex, stepLabel };
      const env = envForStep(stepIndex);

      if (typeof step !== "string") {
        simState = applyWorkspaceOp(simState, repoDir, step);
      } else {
        const parsed = parseCommand(step);
        assert.equal(parsed.ok, true, `Scenario command failed to parse: ${step}`);
        const simRes = dispatchCommand(simState, step);
        simState = simRes.state;

        if (parsed.tokens[0].value === "git") {
          const gitArgs = parsed.tokens.slice(1).map((t) => t.value);
          const realRes = runRealGit(repoDir, gitArgs, env);
          compareGitCommandResult(ctx, gitArgs, simRes, realRes);
        } else {
          const expectedOk = areSandboxHelperArgsValid(parsed.tokens);
          assertConformanceEqual(
            ctx,
            "sandboxHelperExitStatus",
            simRes.ok,
            expectedOk,
            simRes.output
          );
          if (expectedOk) {
            applySandboxHelperToRealDir(repoDir, parsed.tokens);
          }
        }
      }

      // 1. Working tree parity
      assertConformanceEqual(ctx, "workingTree", simState.workingTree, readRealWorkingTree(repoDir));

      // 2. Initialization parity + Index (staged / unstaged state & staged contents) parity
      const realInitialized = fs.existsSync(path.join(repoDir, ".git", "HEAD"));
      assertConformanceEqual(ctx, "initialized", simState.initialized, realInitialized);
      if (realInitialized) {
        assertConformanceEqual(ctx, "index", simState.index, readRealIndexSnapshot(repoDir, env));
        assertConformanceEqual(
          ctx,
          "stagedAndUnstagedState",
          getRepoDiffSummary(simState),
          readRealDiffSummary(repoDir, env)
        );
      }

      // 3. Commit DAG parity (excluding commit hashes)
      assertConformanceEqual(ctx, "commitDAG", readSimDag(simState), readRealDag(repoDir, env));
    });
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

test("src/sim/git-engine.js has zero DOM and zero Node/OS execution dependencies", () => {
  const source = fs.readFileSync(path.join(process.cwd(), "src", "sim", "git-engine.js"), "utf8");
  assert.equal(/\bfrom\s+["']node:/.test(source), false);
  assert.equal(/\b(window|document|localStorage|child_process|process)\b/.test(source), false);
});

for (const scenario of CONFORMANCE_SCENARIOS) {
  test(`conformance: ${scenario.name}`, () => {
    runConformanceScenario(scenario);
  });
}

test("conformance harness strips inherited GIT_* repo-location overrides", () => {
  const saved = {
    GIT_DIR: process.env.GIT_DIR,
    GIT_WORK_TREE: process.env.GIT_WORK_TREE,
    GIT_INDEX_FILE: process.env.GIT_INDEX_FILE
  };
  process.env.GIT_DIR = path.join(os.tmpdir(), "nonexistent-git-dir");
  process.env.GIT_WORK_TREE = path.join(os.tmpdir(), "nonexistent-work-tree");
  process.env.GIT_INDEX_FILE = path.join(os.tmpdir(), "nonexistent-index-file");

  try {
    runConformanceScenario({
      name: "isolated GIT_* environment",
      steps: [
        "git init",
        { op: "write", path: "file.txt", content: "ok\n" },
        "git add file.txt",
        'git commit -m "Isolated commit"',
        "git status -s",
        "git log --oneline"
      ]
    });
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
});

test("simulator-only rejections fail cleanly without mutating repository state", () => {
  const { state: base } = (() => {
    let s = createRepoState();
    for (const cmd of ["git init", 'echo "v1" > f.txt', "git add f.txt"]) {
      s = dispatchCommand(s, cmd).state;
    }
    return { state: s };
  })();

  const rejectedCommands = [
    "",
    "   ",
    "git",
    "git push origin main",
    "git status && ls",
    'git commit -m "unterminated',
    "git commit",
    "git add . extra.txt"
  ];

  for (const cmd of rejectedCommands) {
    const res = dispatchCommand(base, cmd);
    assert.equal(res.ok, false, `Expected failure for "${cmd}"`);
    assert.equal(res.changed, false, `Expected changed=false for "${cmd}"`);
    assert.deepEqual(res.state, base, `Expected state to remain untouched for "${cmd}"`);
  }
});

test("conformance failure reports a clear diagnostic message identifying scenario, step, and dimension", () => {
  assert.throws(
    () =>
      assertConformanceEqual(
        { scenario: "sample mismatch", stepIndex: 2, stepLabel: "git status" },
        "workingTree",
        { "README.md": "sim" },
        { "README.md": "real" }
      ),
    (err) => {
      assert.match(err.message, /Conformance mismatch in scenario "sample mismatch"/);
      assert.match(err.message, /at step 2 \(git status\) \[workingTree\]/);
      assert.match(err.message, /Simulator:/);
      assert.match(err.message, /Real Git:/);
      return true;
    }
  );
});
