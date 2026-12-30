/**
 * Pure ES module in-memory Git simulator engine for OpenTrail.
 * Zero DOM and zero Node/OS execution dependencies so it runs identically in
 * browser sandboxes and Node.js conformance tests.
 *
 * Implements the core Git Basics command set: `init`, `add`, `commit`,
 * `status`, and `log`, plus allowlisted sandbox file helpers (`touch`, `echo`,
 * `ls`, `clear`, `help`).
 */

/** @type {readonly string[]} */
export const SUPPORTED_GIT_SUBCOMMANDS = Object.freeze([
  "init",
  "add",
  "commit",
  "status",
  "log",
  "switch"
]);

/** @type {readonly string[]} */
export const ALLOWED_SANDBOX_HELPERS = Object.freeze(["touch", "echo", "ls", "clear", "help"]);

const INVALID_BRANCH_RE = /[\s~^:?*[\]\\]|\.\.|^\/|\/$|^@\{|\.$|\.lock$/;
const COMMAND_HANDLERS = new Map();

/**
 * Registers an exact command name and its simulator handler.
 * Command names are either a single helper name or `git <subcommand>`.
 * @param {string} command
 * @param {(state: ReturnType<typeof createRepoState>, args: string[], tokens: Array<{ value: string, quoted: boolean }>) => { state: ReturnType<typeof createRepoState>, ok: boolean, output: string, explanation: string, changed: boolean }} handler
 */
export function registerCommandHandler(command, handler) {
  if (
    typeof command !== "string" ||
    !(
      (command !== "git" && /^[a-z][a-z0-9-]*$/.test(command)) ||
      /^git [a-z][a-z0-9-]*$/.test(command)
    )
  ) {
    throw new TypeError("Command names must be a helper or 'git <subcommand>'.");
  }
  if (typeof handler !== "function") {
    throw new TypeError(`A handler function is required for '${command}'.`);
  }
  if (COMMAND_HANDLERS.has(command)) {
    throw new Error(`A handler is already registered for '${command}'.`);
  }
  COMMAND_HANDLERS.set(command, handler);
}

/** Registry API used by individual simulator command modules. */
export const COMMAND_REGISTRY = Object.freeze({
  register: registerCommandHandler,
  has: (command) => COMMAND_HANDLERS.has(command),
  list: () => [...COMMAND_HANDLERS.keys()].sort()
});

/**
 * Returns a sorted shallow copy of a string-to-string map.
 * @param {Record<string, string> | undefined | null} map
 * @returns {Record<string, string>}
 */
function cloneStringMap(map) {
  const result = {};
  if (!map || typeof map !== "object") return result;
  for (const key of Object.keys(map).sort()) {
    const value = map[key];
    if (typeof value === "string") {
      result[key] = value;
    }
  }
  return result;
}

/**
 * @param {Record<string, string | null> | undefined | null} branches
 * @returns {Record<string, string | null>}
 */
function cloneBranchesMap(branches) {
  const result = {};
  if (!branches || typeof branches !== "object") return result;
  for (const name of Object.keys(branches).sort()) {
    const commitId = branches[name];
    result[name] = typeof commitId === "string" ? commitId : null;
  }
  return result;
}

/**
 * @param {Record<string, { id?: string, message?: string, parents?: string[], snapshot?: Record<string, string> }> | undefined | null} commits
 * @returns {Record<string, { id: string, message: string, parents: string[], snapshot: Record<string, string> }>}
 */
function cloneCommitsMap(commits) {
  const result = {};
  if (!commits || typeof commits !== "object") return result;
  for (const id of Object.keys(commits)) {
    const commit = commits[id];
    if (!commit || typeof commit !== "object") continue;
    result[id] = {
      id: typeof commit.id === "string" ? commit.id : id,
      message: typeof commit.message === "string" ? commit.message : "",
      parents: Array.isArray(commit.parents)
        ? commit.parents.filter((p) => typeof p === "string")
        : [],
      snapshot: cloneStringMap(commit.snapshot)
    };
  }
  return result;
}

/**
 * Deep-clones JSON-like stash entries so cloned repository states are independent.
 * @param {unknown} value
 * @returns {unknown}
 */
function cloneStateValue(value) {
  if (Array.isArray(value)) {
    return value.map(cloneStateValue);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, cloneStateValue(value[key])])
    );
  }
  return value;
}

/**
 * @param {{ type?: string, ref?: string, commitId?: string | null } | undefined | null} head
 * @returns {{ type: "branch", ref: string } | { type: "detached", commitId: string | null }}
 */
function cloneHead(head) {
  if (head && typeof head === "object" && head.type === "detached") {
    return {
      type: "detached",
      commitId: typeof head.commitId === "string" ? head.commitId : null
    };
  }
  return {
    type: "branch",
    ref: head && typeof head === "object" && typeof head.ref === "string" ? head.ref : "main"
  };
}

/**
 * @param {Record<string, string>} a
 * @param {Record<string, string>} b
 * @returns {boolean}
 */
function mapsEqual(a, b) {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (!Object.hasOwn(b, key) || a[key] !== b[key]) {
      return false;
    }
  }
  return true;
}

/**
 * Creates a normalized, deterministic repository state.
 * @param {Partial<ReturnType<typeof createRepoState>>} [initialState]
 */
export function createRepoState(initialState = {}) {
  const src = initialState && typeof initialState === "object" ? initialState : {};
  const initialized = Boolean(src.initialized);
  const head = cloneHead(src.head);

  let branches = cloneBranchesMap(src.branches);
  if (initialized && Object.keys(branches).length === 0 && head.type === "branch") {
    branches = { [head.ref]: null };
  }

  return {
    initialized,
    workingTree: cloneStringMap(src.workingTree),
    index: cloneStringMap(src.index),
    commits: cloneCommitsMap(src.commits),
    branches,
    head,
    stash: Array.isArray(src.stash) ? src.stash.map(cloneStateValue) : [],
    remotes: cloneStringMap(src.remotes),
    history: Array.isArray(src.history) ? src.history.filter((cmd) => typeof cmd === "string") : []
  };
}

/**
 * Returns an independent deep clone of a repository state.
 * @param {ReturnType<typeof createRepoState>} state
 */
export function cloneRepoState(state) {
  return createRepoState(state);
}

/**
 * Returns the commit ID currently referenced by HEAD, or null on an unborn branch.
 * @param {ReturnType<typeof createRepoState>} state
 * @returns {string | null}
 */
export function getHeadCommitId(state) {
  if (!state || !state.initialized) return null;
  if (state.head.type === "detached") {
    return state.head.commitId ?? null;
  }
  return state.branches[state.head.ref] ?? null;
}

/**
 * Generates the next deterministic commit ID (`c000001`, `c000002`, ...).
 * @param {ReturnType<typeof createRepoState>} state
 * @returns {string}
 */
function nextCommitId(state) {
  const keys = Object.keys(state?.commits ?? {});
  let maxNum = keys.length;
  for (const id of keys) {
    const match = /^c(\d+)$/.exec(id);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (parsed > maxNum) maxNum = parsed;
    }
  }
  return `c${String(maxNum + 1).padStart(6, "0")}`;
}

/**
 * @param {ReturnType<typeof createRepoState>} state
 * @returns {Record<string, string>}
 */
function getHeadSnapshot(state) {
  const commitId = getHeadCommitId(state);
  if (!commitId || !state.commits[commitId]) return {};
  return cloneStringMap(state.commits[commitId].snapshot);
}

/**
 * Normalizes a workspace-relative file path and rejects path traversal.
 * @param {string} rawPath
 * @returns {string | null}
 */
export function normalizeFilePath(rawPath) {
  if (typeof rawPath !== "string") return null;
  let cleaned = rawPath.trim().replace(/\\/g, "/");
  while (cleaned.startsWith("./")) {
    cleaned = cleaned.slice(2);
  }
  if (!cleaned || cleaned.startsWith("/") || cleaned.endsWith("/")) return null;
  const segments = cleaned.split("/");
  if (segments.some((seg) => !seg || seg === "." || seg === ".." || seg === ".git")) {
    return null;
  }
  return cleaned;
}

/**
 * Tokenizes a command string, preserving quoted values and flagging unquoted shell operators.
 * @param {string} rawInput
 * @returns {{ ok: true, tokens: Array<{ value: string, quoted: boolean }>, raw: string } | { ok: false, error: string, explanation: string }}
 */
export function parseCommand(rawInput) {
  if (typeof rawInput !== "string") {
    return {
      ok: false,
      error: "Invalid command input.",
      explanation: "Provide a command string such as 'git status' or 'help'."
    };
  }

  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "No command entered.",
      explanation: "Type a Git command or sandbox helper such as 'help' or 'git status'."
    };
  }

  /** @type {Array<{ value: string, quoted: boolean }>} */
  const tokens = [];
  let current = "";
  let inToken = false;
  let tokenQuoted = false;
  let quoteChar = null;

  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    const next = trimmed[i + 1] ?? "";

    if (quoteChar !== null) {
      if (ch === "\\" && quoteChar === '"' && i + 1 < trimmed.length) {
        current += trimmed[i + 1];
        i += 1;
        continue;
      }
      if (ch === quoteChar) {
        quoteChar = null;
        continue;
      }
      current += ch;
      continue;
    }

    if (ch === "'" || ch === '"') {
      quoteChar = ch;
      inToken = true;
      tokenQuoted = true;
      continue;
    }

    if (/\s/.test(ch)) {
      if (inToken) {
        tokens.push({ value: current, quoted: tokenQuoted });
        current = "";
        inToken = false;
        tokenQuoted = false;
      }
      continue;
    }

    if (
      ch === ";" ||
      ch === "|" ||
      ch === "&" ||
      ch === "`" ||
      ch === "<" ||
      (ch === "$" && next === "(")
    ) {
      return {
        ok: false,
        error: `Unsupported shell syntax near '${ch === "$" ? "$(" : ch}'.`,
        explanation:
          "The simulator executes one allowlisted command at a time and does not run shell chaining or subshells."
      };
    }

    if (ch === ">") {
      if (inToken) {
        tokens.push({ value: current, quoted: tokenQuoted });
        current = "";
        inToken = false;
        tokenQuoted = false;
      }
      if (next === ">") {
        tokens.push({ value: ">>", quoted: false });
        i += 1;
      } else {
        tokens.push({ value: ">", quoted: false });
      }
      continue;
    }

    current += ch;
    inToken = true;
  }

  if (quoteChar !== null) {
    return {
      ok: false,
      error: "Syntax error: unterminated quote.",
      explanation: "Close all single or double quotes before running the command."
    };
  }

  if (inToken) {
    tokens.push({ value: current, quoted: tokenQuoted });
  }

  return { ok: true, tokens, raw: trimmed };
}

/**
 * Checks whether a command string belongs to the simulator's supported allowlist.
 * @param {string} rawInput
 * @returns {boolean}
 */
export function isAllowlistedCommand(rawInput) {
  const parsed = parseCommand(rawInput);
  if (!parsed.ok || parsed.tokens.length === 0) return false;
  const cmd = parsed.tokens[0].value;
  const key = cmd === "git" ? `git ${parsed.tokens[1]?.value ?? ""}` : cmd;
  return COMMAND_REGISTRY.has(key);
}

function failResult(state, output, explanation) {
  return { state, ok: false, output, explanation, changed: false };
}

function okResult(state, output, explanation, changed) {
  return { state, ok: true, output, explanation, changed };
}

function requireInitialized(state) {
  if (state.initialized) return null;
  return failResult(
    state,
    "fatal: not a git repository (or any of the parent directories): .git",
    "Initialize a repository with 'git init' before running other Git commands."
  );
}

/**
 * Computes structured staged, unstaged, and untracked file diffs for a repository state.
 * @param {ReturnType<typeof createRepoState>} state
 * @returns {{
 *   staged: Array<{ status: "new file" | "modified" | "deleted", code: "A" | "M" | "D", path: string }>,
 *   unstaged: Array<{ status: "modified" | "deleted", code: "M" | "D", path: string }>,
 *   untracked: string[]
 * }}
 */
export function getRepoDiffSummary(state) {
  const headSnapshot = getHeadSnapshot(state);
  const staged = [];
  const unstaged = [];
  const untracked = [];

  const indexAndHead = new Set([...Object.keys(headSnapshot), ...Object.keys(state.index)]);
  for (const filePath of [...indexAndHead].sort()) {
    const inHead = Object.hasOwn(headSnapshot, filePath);
    const inIndex = Object.hasOwn(state.index, filePath);
    if (!inHead && inIndex) {
      staged.push({ status: "new file", code: "A", path: filePath });
    } else if (inHead && !inIndex) {
      staged.push({ status: "deleted", code: "D", path: filePath });
    } else if (inHead && inIndex && headSnapshot[filePath] !== state.index[filePath]) {
      staged.push({ status: "modified", code: "M", path: filePath });
    }
  }

  const workAndIndex = new Set([...Object.keys(state.index), ...Object.keys(state.workingTree)]);
  for (const filePath of [...workAndIndex].sort()) {
    const inIndex = Object.hasOwn(state.index, filePath);
    const inWork = Object.hasOwn(state.workingTree, filePath);
    if (!inIndex && inWork) {
      untracked.push(filePath);
    } else if (inIndex && !inWork) {
      unstaged.push({ status: "deleted", code: "D", path: filePath });
    } else if (inIndex && inWork && state.index[filePath] !== state.workingTree[filePath]) {
      unstaged.push({ status: "modified", code: "M", path: filePath });
    }
  }

  return { staged, unstaged, untracked };
}

/**
 * Collapses untracked files into directory entries when no tracked file lives under that directory,
 * matching default `git status` untracked output.
 * @param {string[]} untrackedFiles
 * @param {Record<string, string>} index
 * @returns {string[]}
 */
function collapseUntrackedDirectories(untrackedFiles, index) {
  const trackedDirs = new Set();
  for (const trackedPath of Object.keys(index)) {
    const parts = trackedPath.split("/");
    for (let i = 1; i < parts.length; i += 1) {
      trackedDirs.add(parts.slice(0, i).join("/"));
    }
  }

  const displaySet = new Set();
  for (const filePath of untrackedFiles) {
    const parts = filePath.split("/");
    let collapsed = filePath;
    for (let i = 1; i < parts.length; i += 1) {
      const dirPrefix = parts.slice(0, i).join("/");
      if (!trackedDirs.has(dirPrefix)) {
        collapsed = `${dirPrefix}/`;
        break;
      }
    }
    displaySet.add(collapsed);
  }
  return [...displaySet].sort();
}

function formatStatusLabel(status) {
  return `${status}:`.padEnd(12, " ");
}

/**
 * Handler for `git init`.
 * @param {ReturnType<typeof createRepoState>} state
 * @param {string[]} args
 */
function handleGitInit(state, args) {
  let initialBranch = "main";
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "-b" || arg === "--initial-branch") {
      const next = args[i + 1];
      if (!next || next.startsWith("-") || INVALID_BRANCH_RE.test(next)) {
        return failResult(
          state,
          `fatal: '${next ?? ""}' is not a valid branch name`,
          "Provide a valid branch name after '-b'."
        );
      }
      initialBranch = next;
      i += 1;
    } else if (arg.startsWith("--initial-branch=")) {
      const val = arg.slice("--initial-branch=".length);
      if (!val || INVALID_BRANCH_RE.test(val)) {
        return failResult(
          state,
          `fatal: '${val}' is not a valid branch name`,
          "Provide a valid branch name for '--initial-branch='."
        );
      }
      initialBranch = val;
    } else {
      return failResult(
        state,
        `error: unsupported init argument '${arg}'`,
        "Run 'git init' or 'git init -b <branch>'."
      );
    }
  }

  if (state.initialized) {
    return okResult(
      state,
      "Reinitialized existing Git repository in .git/",
      "The repository is already initialized; existing branches, commits, and files remain intact.",
      false
    );
  }

  state.initialized = true;
  state.head = { type: "branch", ref: initialBranch };
  if (Object.keys(state.branches).length === 0) {
    state.branches = { [initialBranch]: null };
  }

  return okResult(
    state,
    `Initialized empty Git repository in .git/ (branch: ${initialBranch})`,
    `Created repository metadata and set HEAD to the '${initialBranch}' branch.`,
    true
  );
}

/**
 * Applies staged and unstaged local changes to a target branch snapshot.
 * @param {Record<string, string>} base
 * @param {Record<string, string>} index
 * @param {Record<string, string>} workingTree
 * @param {Record<string, string>} target
 * @returns {{ index: Record<string, string>, workingTree: Record<string, string>, conflicts: string[] }}
 */
function mergeLocalChanges(base, index, workingTree, target) {
  const paths = [
    ...new Set([
      ...Object.keys(base),
      ...Object.keys(index),
      ...Object.keys(workingTree),
      ...Object.keys(target)
    ])
  ].sort();
  const nextIndex = {};
  const nextWorkingTree = {};
  const conflicts = [];
  const valueAt = (snapshot, filePath) => (Object.hasOwn(snapshot, filePath) ? snapshot[filePath] : null);

  for (const filePath of paths) {
    const baseValue = valueAt(base, filePath);
    const indexValue = valueAt(index, filePath);
    const workingValue = valueAt(workingTree, filePath);
    const targetValue = valueAt(target, filePath);

    let mergedIndex;
    if (indexValue !== baseValue) {
      if (targetValue === baseValue || targetValue === indexValue) {
        mergedIndex = indexValue;
      } else {
        conflicts.push(filePath);
        continue;
      }
    } else {
      mergedIndex = targetValue;
    }

    let mergedWorkingValue;
    if (workingValue !== indexValue) {
      if (mergedIndex === indexValue || mergedIndex === workingValue) {
        mergedWorkingValue = workingValue;
      } else {
        conflicts.push(filePath);
        continue;
      }
    } else {
      mergedWorkingValue = mergedIndex;
    }

    if (mergedIndex !== null) nextIndex[filePath] = mergedIndex;
    if (mergedWorkingValue !== null) nextWorkingTree[filePath] = mergedWorkingValue;
  }

  return { index: nextIndex, workingTree: nextWorkingTree, conflicts };
}

/**
 * Handler for `git switch` and `git switch -c`.
 * @param {ReturnType<typeof createRepoState>} state
 * @param {string[]} args
 */
function handleGitSwitch(state, args) {
  const uninit = requireInitialized(state);
  if (uninit) return uninit;

  const createBranch = args[0] === "-c" || args[0] === "--create";
  if ((!createBranch && args.length !== 1) || (createBranch && args.length !== 2)) {
    return failResult(
      state,
      "usage: git switch [-c] <branch>",
      "Use 'git switch <branch>' or 'git switch -c <new-branch>'."
    );
  }

  const branchName = createBranch ? args[1] : args[0];
  if (!branchName || branchName.startsWith("-") || INVALID_BRANCH_RE.test(branchName)) {
    return failResult(
      state,
      `fatal: '${branchName ?? ""}' is not a valid branch name`,
      "Provide a valid branch name."
    );
  }

  if (createBranch) {
    if (Object.hasOwn(state.branches, branchName)) {
      return failResult(
        state,
        `fatal: a branch named '${branchName}' already exists`,
        "Choose a different name or switch to the existing branch."
      );
    }

    state.branches[branchName] = getHeadCommitId(state);
    state.branches = cloneBranchesMap(state.branches);
    state.head = { type: "branch", ref: branchName };
    return okResult(
      state,
      `Switched to a new branch '${branchName}'`,
      `Created '${branchName}' at the current commit and carried all local changes along.`,
      true
    );
  }

  if (!Object.hasOwn(state.branches, branchName)) {
    return failResult(
      state,
      `fatal: invalid reference: ${branchName}`,
      "Switch to an existing branch or create one with 'git switch -c <branch>'."
    );
  }
  if (state.head.type === "branch" && state.head.ref === branchName) {
    return okResult(state, `Already on '${branchName}'`, `HEAD is already on '${branchName}'.`, false);
  }

  const targetCommitId = state.branches[branchName];
  const targetSnapshot =
    targetCommitId && state.commits[targetCommitId]
      ? cloneStringMap(state.commits[targetCommitId].snapshot)
      : {};
  const untrackedCollisions = getRepoDiffSummary(state).untracked.filter((filePath) =>
    Object.hasOwn(targetSnapshot, filePath)
  );
  if (untrackedCollisions.length > 0) {
    return failResult(
      state,
      `error: untracked working tree files would be overwritten by switch:\n${untrackedCollisions
        .map((filePath) => `\t${filePath}`)
        .join("\n")}`,
      "Move or remove the listed untracked files before switching branches."
    );
  }

  const merged = mergeLocalChanges(getHeadSnapshot(state), state.index, state.workingTree, targetSnapshot);
  if (merged.conflicts.length > 0) {
    return failResult(
      state,
      `error: local changes would be overwritten by switch:\n${merged.conflicts
        .map((filePath) => `\t${filePath}`)
        .join("\n")}`,
      "Commit or stash the listed local changes before switching branches."
    );
  }

  state.index = merged.index;
  state.workingTree = merged.workingTree;
  state.head = { type: "branch", ref: branchName };
  return okResult(
    state,
    `Switched to branch '${branchName}'`,
    `Switched to '${branchName}' while preserving non-conflicting local changes.`,
    true
  );
}

/**
 * Handler for `git add`.
 * @param {ReturnType<typeof createRepoState>} state
 * @param {string[]} args
 */
function handleGitAdd(state, args) {
  const uninit = requireInitialized(state);
  if (uninit) return uninit;

  if (args.length === 0) {
    return okResult(
      state,
      "Nothing specified, nothing added.",
      "Specify a file path or use 'git add .' to stage all changes.",
      false
    );
  }

  const before = cloneStringMap(state.index);

  if (args.includes(".") || args.includes("-A") || args.includes("--all")) {
    for (const arg of args) {
      if (arg !== "." && arg !== "-A" && arg !== "--all") {
        return failResult(
          state,
          `error: unsupported add argument '${arg}' alongside '${args.find((a) => a === "." || a === "-A" || a === "--all")}'`,
          "Use 'git add .' or pass explicit file paths."
        );
      }
    }
    state.index = cloneStringMap(state.workingTree);
    const changed = !mapsEqual(before, state.index);
    return okResult(
      state,
      changed ? "Staged all workspace changes." : "Working tree already matches index.",
      "Updated the staging area (index) to match all files in the working tree.",
      changed
    );
  }

  if (args.length === 1 && (args[0] === "-u" || args[0] === "--update")) {
    for (const trackedPath of Object.keys(state.index)) {
      if (Object.hasOwn(state.workingTree, trackedPath)) {
        state.index[trackedPath] = state.workingTree[trackedPath];
      } else {
        delete state.index[trackedPath];
      }
    }
    state.index = cloneStringMap(state.index);
    const changed = !mapsEqual(before, state.index);
    return okResult(
      state,
      changed ? "Updated tracked files in the index." : "All tracked files already match index.",
      "Staged modifications and deletions for already-tracked files.",
      changed
    );
  }

  // Validate all pathspecs atomically before mutating state.index, matching real Git.
  const resolvedPaths = [];
  for (const rawArg of args) {
    if (rawArg.startsWith("-")) {
      return failResult(
        state,
        `error: unknown option '${rawArg}'`,
        "Pass file paths or '.' to 'git add'."
      );
    }
    const trimmedArg = rawArg.trim();
    const hadTrailingSlash = /[\\/]+$/.test(trimmedArg);
    const pathCandidate = hadTrailingSlash ? trimmedArg.replace(/[\\/]+$/, "") : trimmedArg;
    const filePath = normalizeFilePath(pathCandidate);
    if (!filePath) {
      return failResult(
        state,
        `fatal: pathspec '${rawArg}' did not match any files`,
        "Use valid workspace-relative file paths."
      );
    }

    const inWork = !hadTrailingSlash && Object.hasOwn(state.workingTree, filePath);
    const inIndex = !hadTrailingSlash && Object.hasOwn(state.index, filePath);
    const prefix = `${filePath}/`;
    const dirMatchesWork = Object.keys(state.workingTree).some((p) => p.startsWith(prefix));
    const dirMatchesIndex = Object.keys(state.index).some((p) => p.startsWith(prefix));

    if (!inWork && !inIndex && !dirMatchesWork && !dirMatchesIndex) {
      return failResult(
        state,
        `fatal: pathspec '${rawArg}' did not match any files`,
        `Create '${filePath}' first before staging it.`
      );
    }

    if (dirMatchesWork || dirMatchesIndex) {
      for (const p of Object.keys(state.workingTree)) {
        if (p.startsWith(prefix)) resolvedPaths.push(p);
      }
      for (const p of Object.keys(state.index)) {
        if (p.startsWith(prefix)) resolvedPaths.push(p);
      }
    } else {
      resolvedPaths.push(filePath);
    }
  }

  for (const filePath of resolvedPaths) {
    if (Object.hasOwn(state.workingTree, filePath)) {
      state.index[filePath] = state.workingTree[filePath];
    } else {
      delete state.index[filePath];
    }
  }

  state.index = cloneStringMap(state.index);
  const changed = !mapsEqual(before, state.index);
  return okResult(
    state,
    changed ? `Staged: ${args.join(", ")}` : "No new changes to stage.",
    "Copied the specified file snapshots from the working tree into the staging area (index).",
    changed
  );
}

/**
 * Handler for `git status`.
 * @param {ReturnType<typeof createRepoState>} state
 * @param {string[]} args
 */
function handleGitStatus(state, args) {
  const uninit = requireInitialized(state);
  if (uninit) return uninit;

  let shortMode = false;
  let untrackedMode = "normal";

  for (const arg of args) {
    if (arg === "-s" || arg === "--short" || arg === "--porcelain" || arg === "--porcelain=v1") {
      shortMode = true;
    } else if (arg === "-u" || arg === "-uall" || arg === "--untracked-files=all") {
      untrackedMode = "all";
    } else if (arg === "-unormal" || arg === "--untracked-files=normal") {
      untrackedMode = "normal";
    } else if (arg === "-uno" || arg === "--untracked-files=no") {
      untrackedMode = "no";
    } else {
      return failResult(
        state,
        `error: unknown option '${arg}'`,
        "Run 'git status', 'git status -s', or 'git status -uall'."
      );
    }
  }

  const { staged, unstaged, untracked } = getRepoDiffSummary(state);
  const untrackedDisplay =
    untrackedMode === "no"
      ? []
      : untrackedMode === "all"
        ? untracked
        : collapseUntrackedDirectories(untracked, state.index);

  if (shortMode) {
    const stagedMap = new Map(staged.map((item) => [item.path, item.code]));
    const unstagedMap = new Map(unstaged.map((item) => [item.path, item.code]));
    const trackedPaths = new Set([...stagedMap.keys(), ...unstagedMap.keys()]);
    const shortLines = [];

    for (const filePath of [...trackedPaths].sort()) {
      const x = stagedMap.get(filePath) ?? " ";
      const y = unstagedMap.get(filePath) ?? " ";
      shortLines.push(`${x}${y} ${filePath}`);
    }
    for (const entry of untrackedDisplay) {
      shortLines.push(`?? ${entry}`);
    }

    return okResult(
      state,
      shortLines.join("\n"),
      "Reported concise working tree and staging index status.",
      false
    );
  }

  const headCommitId = getHeadCommitId(state);
  const lines = [];
  if (state.head.type === "branch") {
    lines.push(`On branch ${state.head.ref}`);
  } else {
    lines.push(`HEAD detached at ${state.head.commitId ?? "(none)"}`);
  }

  if (!headCommitId) {
    lines.push("");
    lines.push("No commits yet");
  }

  if (staged.length > 0) {
    lines.push("");
    lines.push("Changes to be committed:");
    for (const item of staged) {
      lines.push(`\t${formatStatusLabel(item.status)}${item.path}`);
    }
  }

  if (unstaged.length > 0) {
    lines.push("");
    lines.push("Changes not staged for commit:");
    for (const item of unstaged) {
      lines.push(`\t${formatStatusLabel(item.status)}${item.path}`);
    }
  }

  if (untrackedDisplay.length > 0) {
    lines.push("");
    lines.push("Untracked files:");
    for (const item of untrackedDisplay) {
      lines.push(`\t${item}`);
    }
  }

  if (staged.length === 0) {
    lines.push("");
    if (unstaged.length === 0 && untrackedDisplay.length === 0) {
      lines.push(
        headCommitId
          ? "nothing to commit, working tree clean"
          : 'nothing to commit (create/copy files and use "git add" to track)'
      );
    } else if (unstaged.length > 0) {
      lines.push('no changes added to commit (use "git add" and/or "git commit -a")');
    } else {
      lines.push('nothing added to commit but untracked files present (use "git add" to track)');
    }
  }

  return okResult(
    state,
    lines.join("\n"),
    "Reported the current branch/HEAD and compared the working tree, staging index, and last commit.",
    false
  );
}

/**
 * Handler for `git commit`.
 * @param {ReturnType<typeof createRepoState>} state
 * @param {string[]} args
 */
function handleGitCommit(state, args) {
  const uninit = requireInitialized(state);
  if (uninit) return uninit;

  let stageTracked = false;
  let allowEmpty = false;
  const messages = [];

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "-a" || arg === "--all") {
      stageTracked = true;
    } else if (arg === "--allow-empty") {
      allowEmpty = true;
    } else if (arg === "-am") {
      stageTracked = true;
      if (i + 1 >= args.length) {
        return failResult(
          state,
          "error: switch `m' requires a value",
          "Provide a commit message after '-am'."
        );
      }
      messages.push(args[i + 1]);
      i += 1;
    } else if (arg === "-m" || arg === "--message") {
      if (i + 1 >= args.length) {
        return failResult(
          state,
          "error: switch `m' requires a value",
          "Provide a commit message after '-m'."
        );
      }
      messages.push(args[i + 1]);
      i += 1;
    } else if (arg.startsWith("--message=")) {
      messages.push(arg.slice("--message=".length));
    } else {
      return failResult(
        state,
        `error: unsupported option or argument '${arg}'`,
        "Use 'git commit -m \"Your message\"' (optionally with '-a') to create a commit."
      );
    }
  }

  if (messages.length === 0) {
    return failResult(
      state,
      "error: commit requires a message via -m \"<message>\"",
      "Provide a commit message using 'git commit -m \"Describe your change\"'."
    );
  }

  const fullMessage = messages
    .map((m) => m.trim())
    .filter(Boolean)
    .join("\n\n");

  if (!fullMessage) {
    return failResult(
      state,
      "Aborting commit due to empty commit message.",
      "Provide a non-empty commit message."
    );
  }

  if (stageTracked) {
    const nextIndex = cloneStringMap(state.index);
    for (const trackedPath of Object.keys(state.index)) {
      if (Object.hasOwn(state.workingTree, trackedPath)) {
        nextIndex[trackedPath] = state.workingTree[trackedPath];
      } else {
        delete nextIndex[trackedPath];
      }
    }
    state.index = cloneStringMap(nextIndex);
  }

  const headCommitId = getHeadCommitId(state);
  const headSnapshot = getHeadSnapshot(state);

  if (!allowEmpty && mapsEqual(state.index, headSnapshot)) {
    const { unstaged, untracked } = getRepoDiffSummary(state);
    const branchLine =
      state.head.type === "branch"
        ? `On branch ${state.head.ref}`
        : `HEAD detached at ${headCommitId ?? "(none)"}`;
    let detail;
    if (unstaged.length > 0) {
      detail = 'no changes added to commit (use "git add" and/or "git commit -a")';
    } else if (untracked.length > 0) {
      detail = 'nothing added to commit but untracked files present (use "git add" to track)';
    } else {
      detail = headCommitId
        ? "nothing to commit, working tree clean"
        : 'nothing to commit (create/copy files and use "git add" to track)';
    }
    return failResult(
      state,
      `${branchLine}\n${detail}`,
      "Stage at least one change with 'git add' before creating a commit."
    );
  }

  const id = nextCommitId(state);
  const subject = fullMessage.split(/\r?\n/, 1)[0];
  const parents = headCommitId ? [headCommitId] : [];

  state.commits[id] = {
    id,
    message: fullMessage,
    parents,
    snapshot: cloneStringMap(state.index)
  };

  if (state.head.type === "branch") {
    state.branches[state.head.ref] = id;
    state.branches = cloneBranchesMap(state.branches);
  } else {
    state.head = { type: "detached", commitId: id };
  }

  const location = state.head.type === "branch" ? state.head.ref : "detached HEAD";
  const rootLabel = headCommitId ? "" : " (root-commit)";
  return okResult(
    state,
    `[${location}${rootLabel} ${id}] ${subject}`,
    `Recorded commit ${id} from the staging index and advanced ${location}.`,
    true
  );
}

/**
 * Handler for `git log`.
 * @param {ReturnType<typeof createRepoState>} state
 * @param {string[]} args
 */
function handleGitLog(state, args) {
  const uninit = requireInitialized(state);
  if (uninit) return uninit;

  let oneline = false;
  let decorate = false;
  let maxCount = Infinity;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--oneline") {
      oneline = true;
    } else if (arg === "--decorate" || arg === "--decorate=short") {
      decorate = true;
    } else if (arg === "--no-decorate") {
      decorate = false;
    } else if (arg === "-n" || arg === "--max-count") {
      const rawCount = args[i + 1] ?? "";
      if (!/^\d+$/.test(rawCount)) {
        return failResult(
          state,
          `fatal: invalid count '${rawCount}'`,
          "Pass a non-negative integer after '-n'."
        );
      }
      maxCount = Number(rawCount);
      i += 1;
    } else if (arg.startsWith("--max-count=")) {
      const rawCount = arg.slice("--max-count=".length);
      if (!/^\d+$/.test(rawCount)) {
        return failResult(state, `fatal: invalid count '${arg}'`, "Pass a non-negative integer.");
      }
      maxCount = Number(rawCount);
    } else if (/^-\d+$/.test(arg)) {
      maxCount = Number.parseInt(arg.slice(1), 10);
    } else {
      return failResult(
        state,
        `fatal: unrecognized argument: ${arg}`,
        "Use 'git log', 'git log --oneline', 'git log --decorate', or 'git log -n <count>'."
      );
    }
  }

  const headCommitId = getHeadCommitId(state);
  if (!headCommitId || !state.commits[headCommitId]) {
    const refLabel = state.head.type === "branch" ? state.head.ref : "HEAD";
    return failResult(
      state,
      `fatal: your current branch '${refLabel}' does not have any commits yet`,
      "Stage changes and run 'git commit -m \"...\"' to create your first commit."
    );
  }

  const branchesByCommit = new Map();
  for (const [branchName, cid] of Object.entries(state.branches)) {
    if (!cid) continue;
    const list = branchesByCommit.get(cid) ?? [];
    list.push(branchName);
    branchesByCommit.set(cid, list);
  }

  const blocks = [];
  const visited = new Set();
  let current = headCommitId;

  while (current && state.commits[current] && !visited.has(current) && blocks.length < maxCount) {
    visited.add(current);
    const commit = state.commits[current];
    const refs = [];
    if (decorate) {
      if (current === headCommitId) {
        refs.push(state.head.type === "branch" ? `HEAD -> ${state.head.ref}` : "HEAD");
      }
      for (const branchName of branchesByCommit.get(current) ?? []) {
        if (state.head.type !== "branch" || state.head.ref !== branchName) {
          refs.push(branchName);
        }
      }
    }
    const deco = refs.length > 0 ? ` (${refs.join(", ")})` : "";
    if (oneline) {
      const subject = commit.message.split(/\r?\n/, 1)[0];
      blocks.push(`${commit.id}${deco} ${subject}`);
    } else {
      const indentedBody = commit.message
        .split(/\r?\n/)
        .map((line) => `    ${line}`)
        .join("\n");
      blocks.push(`commit ${commit.id}${deco}\n\n${indentedBody}`);
    }
    current = commit.parents[0] ?? null;
  }

  return okResult(
    state,
    blocks.join(oneline ? "\n" : "\n\n"),
    "Walked commit history reachable from HEAD along parent links.",
    false
  );
}

/**
 * Handler for sandbox helper `touch`.
 * @param {ReturnType<typeof createRepoState>} state
 * @param {string[]} args
 */
function handleTouch(state, args) {
  if (args.length === 0) {
    return failResult(
      state,
      "touch: missing file operand",
      "Provide a file name, e.g. 'touch README.md'."
    );
  }

  let changed = false;
  const created = [];
  for (const rawPath of args) {
    const filePath = normalizeFilePath(rawPath);
    if (!filePath) {
      return failResult(
        state,
        `touch: invalid file path '${rawPath}'`,
        "Use a clean relative path inside the sandbox workspace."
      );
    }
    if (!Object.hasOwn(state.workingTree, filePath)) {
      state.workingTree[filePath] = "";
      changed = true;
      created.push(filePath);
    }
  }

  state.workingTree = cloneStringMap(state.workingTree);
  return okResult(
    state,
    created.length > 0 ? `Created ${created.join(", ")}` : `Updated timestamp for ${args.join(", ")}`,
    "Created or touched the file in the sandbox working tree without staging it.",
    changed
  );
}

/**
 * Handler for sandbox helper `echo` (supports `>` overwrite and `>>` append redirection).
 * @param {ReturnType<typeof createRepoState>} state
 * @param {string[]} args
 * @param {Array<{ value: string, quoted: boolean }>} tokens
 */
function handleEcho(state, args, tokens) {
  const opIndex = tokens.findIndex(
    (t, idx) => idx > 0 && !t.quoted && (t.value === ">" || t.value === ">>")
  );

  if (opIndex === -1) {
    return okResult(state, args.join(" "), "Printed text to the sandbox terminal.", false);
  }

  const op = tokens[opIndex].value;
  const targetTokens = tokens.slice(opIndex + 1);
  if (targetTokens.length !== 1) {
    return failResult(
      state,
      "echo: expected a single destination file after redirection",
      "Use 'echo \"content\" > filename.txt' or 'echo \"line\" >> filename.txt'."
    );
  }

  const filePath = normalizeFilePath(targetTokens[0].value);
  if (!filePath) {
    return failResult(
      state,
      `echo: invalid file path '${targetTokens[0].value}'`,
      "Use a valid relative file path inside the workspace."
    );
  }

  const line = `${tokens
    .slice(1, opIndex)
    .map((t) => t.value)
    .join(" ")}\n`;

  const prev = state.workingTree[filePath];
  const nextContent = op === ">>" && typeof prev === "string" ? `${prev}${line}` : line;
  const changed = prev !== nextContent;

  state.workingTree[filePath] = nextContent;
  state.workingTree = cloneStringMap(state.workingTree);

  return okResult(state, `Wrote to ${filePath}`, `Updated '${filePath}' in the working tree.`, changed);
}

/**
 * Handler for sandbox helper `ls`.
 * @param {ReturnType<typeof createRepoState>} state
 */
function handleLs(state) {
  const files = Object.keys(state.workingTree).sort();
  return okResult(
    state,
    files.length > 0 ? files.join("\n") : "(empty workspace)",
    "Listed files currently present in the sandbox working tree.",
    false
  );
}

/**
 * Handler for sandbox helper `clear`.
 * @param {ReturnType<typeof createRepoState>} state
 */
function handleClear(state) {
  return okResult(state, "", "Cleared the terminal output view.", false);
}

/**
 * Handler for sandbox helper `help`.
 * @param {ReturnType<typeof createRepoState>} state
 */
function handleHelp(state) {
  const registeredCommands = COMMAND_REGISTRY.list();
  const extraGitSubcommands = registeredCommands
    .filter((command) => command.startsWith("git "))
    .map((command) => command.slice(4))
    .filter((command) => !SUPPORTED_GIT_SUBCOMMANDS.includes(command));
  const extraHelpers = registeredCommands
    .filter((command) => !command.startsWith("git "))
    .filter((command) => !ALLOWED_SANDBOX_HELPERS.includes(command));
  const output = [
    `Supported Git subcommands: ${[...SUPPORTED_GIT_SUBCOMMANDS, ...extraGitSubcommands].join(", ")}`,
    `Sandbox helpers: ${[...ALLOWED_SANDBOX_HELPERS, ...extraHelpers].join(", ")}`
  ].join("\n");
  return okResult(state, output, "Listed all commands supported in this simulator.", false);
}

registerCommandHandler("git init", (state, args) => handleGitInit(state, args));
registerCommandHandler("git add", (state, args) => handleGitAdd(state, args));
registerCommandHandler("git commit", (state, args) => handleGitCommit(state, args));
registerCommandHandler("git status", (state, args) => handleGitStatus(state, args));
registerCommandHandler("git log", (state, args) => handleGitLog(state, args));
registerCommandHandler("git switch", (state, args) => handleGitSwitch(state, args));
registerCommandHandler("touch", (state, args) => handleTouch(state, args));
registerCommandHandler("echo", (state, args, tokens) => handleEcho(state, args, tokens));
registerCommandHandler("ls", (state) => handleLs(state));
registerCommandHandler("clear", (state) => handleClear(state));
registerCommandHandler("help", (state) => handleHelp(state));

/**
 * Executes a single command against a cloned copy of `state` and returns a structured result.
 * Never mutates the caller's input state.
 * @param {ReturnType<typeof createRepoState>} state
 * @param {string} rawInput
 * @returns {{ state: ReturnType<typeof createRepoState>, ok: boolean, output: string, explanation: string, changed: boolean }}
 */
export function dispatchCommand(state, rawInput) {
  const baseState = cloneRepoState(state);
  const parsed = parseCommand(rawInput);
  if (!parsed.ok) {
    return failResult(baseState, parsed.error, parsed.explanation);
  }

  const { tokens, raw } = parsed;
  const cmd = tokens[0].value;
  let key = null;
  let args = [];

  if (cmd === "git") {
    if (tokens.length < 2) {
      return failResult(
        baseState,
        "git: missing subcommand",
        `Specify a supported Git subcommand (${SUPPORTED_GIT_SUBCOMMANDS.join(", ")}).`
      );
    }
    key = `git ${tokens[1].value}`;
    args = tokens.slice(2).map((t) => t.value);
  } else {
    key = cmd;
    args = tokens.slice(1).map((t) => t.value);
  }

  const handler = COMMAND_HANDLERS.get(key);
  if (!handler) {
    return failResult(
      baseState,
      `Command not supported by simulator: '${raw}'`,
      `Allowed commands: ${COMMAND_REGISTRY.list().join(", ")}.`
    );
  }

  const nextState = cloneRepoState(baseState);
  const result = handler(nextState, args, tokens);
  if (!result.ok) {
    return failResult(
      baseState,
      typeof result.output === "string" ? result.output : "",
      typeof result.explanation === "string" ? result.explanation : ""
    );
  }

  const recordedState = cloneRepoState(result.state);
  recordedState.history = [...recordedState.history, raw];

  return {
    state: recordedState,
    ok: true,
    output: typeof result.output === "string" ? result.output : "",
    explanation: typeof result.explanation === "string" ? result.explanation : "",
    changed: Boolean(result.changed)
  };
}
