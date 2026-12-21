const DEFAULT_BRANCH = "main";
const SHELL_OPERATORS = /[;&|<>`$\\\n\r]/;
const COMMIT_ID_PATTERN = /^c(\d{6,})$/;

function toNullProtoFrozen(entries) {
  return Object.freeze(Object.assign(Object.create(null), entries));
}

function cloneSnapshot(snapshot) {
  return new Map(snapshot);
}

function toSortedSnapshot(snapshot) {
  return new Map([...snapshot.entries()].sort(([left], [right]) => left.localeCompare(right)));
}

function toMap(value) {
  if (value instanceof Map) {
    return new Map(value);
  }
  if (Array.isArray(value)) {
    return new Map(value);
  }
  if (value && typeof value === "object") {
    return new Map(Object.entries(value));
  }
  return new Map();
}

function cloneHead(head) {
  if (head && typeof head === "object" && !Array.isArray(head)) {
    if (head.type === "detached") {
      return {
        type: "detached",
        commitId: typeof head.commitId === "string" ? head.commitId : null
      };
    }
    if (head.type === "branch" && typeof head.ref === "string" && head.ref.length > 0) {
      return { type: "branch", ref: head.ref };
    }
  }
  return { type: "branch", ref: DEFAULT_BRANCH };
}

function cloneCommit(id, commit) {
  return {
    ...commit,
    id: typeof commit.id === "string" && commit.id.length > 0 ? commit.id : id,
    message: typeof commit.message === "string" ? commit.message : "",
    parents: Array.isArray(commit.parents)
      ? commit.parents.filter((parent) => typeof parent === "string")
      : [],
    snapshot: toSortedSnapshot(toMap(commit.snapshot))
  };
}

function cloneStashEntry(entry) {
  return {
    ...entry,
    head: entry.head ? cloneHead(entry.head) : null,
    workingTree: cloneSnapshot(toMap(entry.workingTree)),
    index: cloneSnapshot(toMap(entry.index))
  };
}

function makeDefaultState() {
  return {
    initialized: false,
    workingTree: new Map(),
    index: new Map(),
    commits: new Map(),
    branches: new Map(),
    head: { type: "branch", ref: DEFAULT_BRANCH },
    stash: [],
    remotes: new Map(),
    history: []
  };
}

/**
 * Create a normalized, deterministic repository state object.
 * @param {object} [initialState]
 */
export function createRepoState(initialState = {}) {
  const state = makeDefaultState();
  if (!initialState || typeof initialState !== "object" || Array.isArray(initialState)) {
    return state;
  }

  state.initialized = initialState.initialized === true;
  state.workingTree = cloneSnapshot(toMap(initialState.workingTree));
  state.index = cloneSnapshot(toMap(initialState.index));

  const commits = new Map();
  for (const [id, commit] of toMap(initialState.commits)) {
    if (typeof id === "string" && commit && typeof commit === "object" && !Array.isArray(commit)) {
      commits.set(id, cloneCommit(id, commit));
    }
  }
  state.commits = commits;

  state.branches = toMap(initialState.branches);
  state.head = cloneHead(initialState.head);
  state.stash = Array.isArray(initialState.stash)
    ? initialState.stash
        .filter((entry) => entry && typeof entry === "object" && !Array.isArray(entry))
        .map(cloneStashEntry)
    : [];
  state.remotes = toMap(initialState.remotes);
  state.history = Array.isArray(initialState.history)
    ? initialState.history.filter((entry) => typeof entry === "string")
    : [];
  return state;
}

/**
 * Return a deep independent clone of a repository state.
 * @param {object} state
 */
export function cloneRepoState(state) {
  return createRepoState(state);
}

function tokenize(input) {
  const tokens = [];
  let token = "";
  let quote = null;
  let tokenStarted = false;

  for (const character of input) {
    if (quote) {
      if (character === quote) {
        quote = null;
      } else {
        token += character;
      }
      tokenStarted = true;
      continue;
    }

    if (character === '"' || character === "'") {
      quote = character;
      tokenStarted = true;
    } else if (/\s/.test(character)) {
      if (tokenStarted) {
        tokens.push(token);
        token = "";
        tokenStarted = false;
      }
    } else {
      token += character;
      tokenStarted = true;
    }
  }

  if (quote) {
    return null;
  }
  if (tokenStarted) {
    tokens.push(token);
  }
  return tokens;
}

function hasShellOperatorOutsideQuotes(input) {
  let quote = null;
  for (const character of input) {
    if (quote) {
      if (character === quote) {
        quote = null;
      }
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (SHELL_OPERATORS.test(character)) {
      return true;
    }
  }
  return false;
}

function result(state, ok, output, explanation, changed = false) {
  return { state, ok, output, explanation, changed };
}

function requireInitialized(state) {
  return state.initialized ? null : "Not a Git repository. Run `git init` first.";
}

function headCommitId(state) {
  if (state.head.type === "detached") {
    return state.head.commitId ?? null;
  }
  return state.branches.get(state.head.ref) ?? null;
}

function headSnapshot(state) {
  const commitId = headCommitId(state);
  return commitId ? state.commits.get(commitId)?.snapshot ?? new Map() : new Map();
}

function snapshotsEqual(left, right) {
  if (left.size !== right.size) {
    return false;
  }
  for (const [path, contents] of left) {
    if (!right.has(path) || right.get(path) !== contents) {
      return false;
    }
  }
  return true;
}

function snapshotValuesEqual(left, right, path) {
  return left.has(path) === right.has(path) && left.get(path) === right.get(path);
}

function isClean(state) {
  return (
    snapshotsEqual(state.workingTree, state.index) &&
    snapshotsEqual(state.index, headSnapshot(state))
  );
}

function normalizePath(rawPath) {
  if (typeof rawPath !== "string" || rawPath.length === 0 || rawPath.includes("\0")) {
    return null;
  }
  if (rawPath.startsWith("/") || rawPath.startsWith("\\") || /^[A-Za-z]:/.test(rawPath)) {
    return null;
  }
  const slashPath = rawPath.replaceAll("\\", "/");
  if (slashPath.endsWith("/")) {
    return null;
  }

  const normalized = [];
  for (const segment of slashPath.split("/")) {
    if (segment === "" || segment === "..") {
      return null;
    }
    if (segment === ".") {
      continue;
    }
    normalized.push(segment);
  }
  return normalized.length > 0 ? normalized.join("/") : null;
}

function isValidBranchName(name) {
  if (typeof name !== "string" || name.length === 0) {
    return false;
  }
  if (name === "HEAD" || !/^[A-Za-z0-9._/-]+$/.test(name)) {
    return false;
  }
  if (
    name.startsWith("-") ||
    name.startsWith("/") ||
    name.startsWith(".") ||
    name.endsWith("/") ||
    name.endsWith(".") ||
    name.endsWith(".lock")
  ) {
    return false;
  }
  if (name.includes("..") || name.includes("//") || name.includes("/.")) {
    return false;
  }
  return true;
}

function isValidRemoteName(name) {
  return isValidBranchName(name);
}

function nextCommitId(commits) {
  let maxSequence = commits.size;
  for (const id of commits.keys()) {
    const match = COMMIT_ID_PATTERN.exec(id);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (parsed > maxSequence) {
        maxSequence = parsed;
      }
    }
  }
  let sequence = maxSequence + 1;
  let id = `c${String(sequence).padStart(6, "0")}`;
  while (commits.has(id)) {
    sequence += 1;
    id = `c${String(sequence).padStart(6, "0")}`;
  }
  return id;
}

function runInit(state) {
  if (state.initialized) {
    return result(
      state,
      true,
      "Reinitialized existing repository.",
      "The repository is already initialized."
    );
  }
  state.initialized = true;
  state.branches.set(DEFAULT_BRANCH, null);
  state.head = { type: "branch", ref: DEFAULT_BRANCH };
  return result(
    state,
    true,
    `Initialized empty repository on branch '${DEFAULT_BRANCH}'.`,
    "Repository initialized.",
    true
  );
}

function runStatus(state) {
  const notInitialized = requireInitialized(state);
  if (notInitialized) {
    return result(state, false, notInitialized, "Initialize a repository before checking its status.");
  }

  const headId = headCommitId(state);
  const headSnap = headSnapshot(state);
  const staged = [];
  const unstaged = [];
  const untracked = [];
  const allPaths = [
    ...new Set([...headSnap.keys(), ...state.index.keys(), ...state.workingTree.keys()])
  ].sort((left, right) => left.localeCompare(right));

  for (const path of allPaths) {
    const headHas = headSnap.has(path);
    const indexHas = state.index.has(path);
    const worktreeHas = state.workingTree.has(path);
    const headValue = headSnap.get(path);
    const indexValue = state.index.get(path);
    const worktreeValue = state.workingTree.get(path);

    if (!headHas && indexHas) {
      staged.push(`  new file:   ${path}`);
    } else if (headHas && !indexHas) {
      staged.push(`  deleted:    ${path}`);
    } else if (headHas && indexHas && headValue !== indexValue) {
      staged.push(`  modified:   ${path}`);
    }

    if (!indexHas && worktreeHas) {
      untracked.push(`  ${path}`);
    } else if (indexHas && !worktreeHas) {
      unstaged.push(`  deleted:    ${path}`);
    } else if (indexHas && worktreeHas && indexValue !== worktreeValue) {
      unstaged.push(`  modified:   ${path}`);
    }
  }

  const lines = [
    state.head.type === "branch"
      ? `On branch ${state.head.ref}`
      : headId
        ? `HEAD detached at ${headId}`
        : "HEAD detached"
  ];

  if (!headId) {
    lines.push("", "No commits yet");
  }

  if (staged.length === 0 && unstaged.length === 0 && untracked.length === 0) {
    lines.push(
      "",
      headId
        ? "nothing to commit, working tree clean"
        : 'nothing to commit (create/copy files and use "git add" to track)'
    );
  } else {
    if (staged.length > 0) {
      lines.push("", "Changes to be committed:", ...staged);
    }
    if (unstaged.length > 0) {
      lines.push("", "Changes not staged for commit:", ...unstaged);
    }
    if (untracked.length > 0) {
      lines.push("", "Untracked files:", ...untracked);
    }
  }
  return result(state, true, lines.join("\n"), "Compared the working tree and index with HEAD.");
}

function runAdd(state, paths) {
  const notInitialized = requireInitialized(state);
  if (notInitialized) {
    return result(state, false, notInitialized, "Initialize a repository before staging files.");
  }
  if (paths.length === 0) {
    return result(state, false, "Nothing specified, nothing added.", "Specify one or more paths to stage.");
  }

  const stageAll = paths.includes(".") || paths.includes("./");
  const normalizedPaths = [];
  for (const rawPath of paths) {
    if (rawPath === "." || rawPath === "./") {
      continue;
    }
    const normalized = normalizePath(rawPath);
    if (!normalized) {
      return result(
        state,
        false,
        "Invalid file path.",
        "Paths must be relative and cannot traverse parent directories."
      );
    }
    normalizedPaths.push(normalized);
  }

  if (!stageAll) {
    for (const path of normalizedPaths) {
      if (!state.workingTree.has(path) && !state.index.has(path)) {
        return result(
          state,
          false,
          `fatal: pathspec '${path}' did not match any files`,
          "Create the file in the working tree or check the path spelling."
        );
      }
    }
  }

  const selectedPaths = stageAll
    ? new Set([...state.index.keys(), ...state.workingTree.keys()])
    : new Set(normalizedPaths);

  let changedCount = 0;
  for (const path of selectedPaths) {
    if (state.workingTree.has(path)) {
      const nextContents = state.workingTree.get(path);
      if (!state.index.has(path) || state.index.get(path) !== nextContents) {
        state.index.set(path, nextContents);
        changedCount += 1;
      }
    } else if (state.index.delete(path)) {
      changedCount += 1;
    }
  }

  const changed = changedCount > 0;
  const output = changed ? `Staged ${changedCount} path(s).` : "No changes added to the index.";
  return result(
    state,
    true,
    output,
    changed
      ? "The index now contains the selected working-tree contents."
      : "The selected paths already match the index.",
    changed
  );
}

function runCommit(state, message) {
  const notInitialized = requireInitialized(state);
  if (notInitialized) {
    return result(state, false, notInitialized, "Initialize a repository before committing.");
  }
  if (!message?.trim()) {
    return result(
      state,
      false,
      "Aborting commit: empty commit message.",
      "Provide a non-empty message with `-m`."
    );
  }
  if (snapshotsEqual(state.index, headSnapshot(state))) {
    return result(state, false, "nothing to commit", "Stage at least one change before committing.");
  }

  const id = nextCommitId(state.commits);
  const parent = headCommitId(state);
  const commit = {
    id,
    message,
    parents: parent ? [parent] : [],
    snapshot: toSortedSnapshot(state.index)
  };
  state.commits.set(id, commit);
  if (state.head.type === "branch") {
    state.branches.set(state.head.ref, id);
  } else {
    state.head = { type: "detached", commitId: id };
  }
  return result(
    state,
    true,
    `[${id}] ${message}`,
    "Created a deterministic commit from the staged snapshot.",
    true
  );
}

function formatCommitDecorations(state, commitId) {
  const labels = [];
  const headId = headCommitId(state);
  const branchNames = [...state.branches.entries()]
    .filter(([, targetId]) => targetId === commitId)
    .map(([name]) => name)
    .sort((left, right) => left.localeCompare(right));

  if (headId === commitId) {
    if (state.head.type === "branch" && branchNames.includes(state.head.ref)) {
      labels.push(`HEAD -> ${state.head.ref}`);
      for (const name of branchNames) {
        if (name !== state.head.ref) {
          labels.push(name);
        }
      }
    } else {
      labels.push("HEAD", ...branchNames);
    }
  } else {
    labels.push(...branchNames);
  }

  return labels.length > 0 ? ` (${labels.join(", ")})` : "";
}

function runLog(state, args) {
  const notInitialized = requireInitialized(state);
  if (notInitialized) {
    return result(state, false, notInitialized, "Initialize a repository before viewing its history.");
  }
  if (args.some((arg) => arg !== "--oneline")) {
    return result(
      state,
      false,
      "Unsupported git log option.",
      "The simulator supports only `git log` and `git log --oneline`."
    );
  }

  const oneline = args.includes("--oneline");
  const entries = [];
  const seen = new Set();
  const queue = [];
  const start = headCommitId(state);
  if (start) {
    queue.push(start);
  }

  while (queue.length > 0) {
    const current = queue.shift();
    if (!current || seen.has(current)) {
      continue;
    }
    const commit = state.commits.get(current);
    if (!commit) {
      continue;
    }
    seen.add(current);
    if (oneline) {
      entries.push(`${current} ${commit.message}`);
    } else {
      const decorations = formatCommitDecorations(state, current);
      entries.push(`commit ${current}${decorations}\n    ${commit.message}`);
    }
    for (const parent of commit.parents) {
      if (!seen.has(parent)) {
        queue.push(parent);
      }
    }
  }

  const separator = oneline ? "\n" : "\n\n";
  return result(
    state,
    true,
    entries.length > 0 ? entries.join(separator) : "No commits yet.",
    "Displayed commits reachable from HEAD."
  );
}

function runBranch(state, args) {
  const notInitialized = requireInitialized(state);
  if (notInitialized) {
    return result(
      state,
      false,
      notInitialized,
      "Initialize a repository before listing or creating branches."
    );
  }
  if (args.length === 0) {
    const names = [...state.branches.keys()].sort((left, right) => left.localeCompare(right));
    const lines = names.map(
      (name) => `${state.head.type === "branch" && state.head.ref === name ? "* " : "  "}${name}`
    );
    return result(state, true, lines.join("\n") || "No branches yet.", "Listed local branches.");
  }
  if (args.length !== 1 || !isValidBranchName(args[0])) {
    return result(state, false, "Invalid branch name.", "Provide one valid branch name.");
  }
  if (state.branches.has(args[0])) {
    return result(
      state,
      false,
      `A branch named '${args[0]}' already exists.`,
      "Choose a different branch name."
    );
  }
  state.branches.set(args[0], headCommitId(state));
  return result(
    state,
    true,
    `Created branch '${args[0]}'.`,
    "The new branch points to the current commit.",
    true
  );
}

function runSwitch(state, args) {
  const notInitialized = requireInitialized(state);
  if (notInitialized) {
    return result(state, false, notInitialized, "Initialize a repository before switching branches.");
  }

  const create = args[0] === "-c" || args[0] === "--create";
  const name = create ? args[1] : args[0];
  if (!name || args.length !== (create ? 2 : 1)) {
    return result(state, false, "Usage: git switch [-c] <branch>", "Provide exactly one target branch.");
  }
  if (!isValidBranchName(name)) {
    return result(state, false, "Invalid branch name.", "Provide a valid branch name.");
  }
  if (create && state.branches.has(name)) {
    return result(
      state,
      false,
      `A branch named '${name}' already exists.`,
      "Choose a different branch name."
    );
  }
  if (!create && !state.branches.has(name)) {
    return result(
      state,
      false,
      `Branch '${name}' was not found.`,
      "Create the branch first or select an existing branch."
    );
  }
  if (create) {
    state.branches.set(name, headCommitId(state));
  } else {
    const currentSnapshot = headSnapshot(state);
    const targetSnapshot = state.commits.get(state.branches.get(name))?.snapshot ?? new Map();
    const paths = new Set([
      ...currentSnapshot.keys(),
      ...targetSnapshot.keys(),
      ...state.index.keys(),
      ...state.workingTree.keys()
    ]);

    for (const path of paths) {
      const targetChanged = !snapshotValuesEqual(currentSnapshot, targetSnapshot, path);
      const localChanged =
        !snapshotValuesEqual(currentSnapshot, state.index, path) ||
        !snapshotValuesEqual(state.index, state.workingTree, path);
      if (
        targetChanged &&
        localChanged &&
        (!snapshotValuesEqual(targetSnapshot, state.index, path) ||
          !snapshotValuesEqual(targetSnapshot, state.workingTree, path))
      ) {
        return result(
          state,
          false,
          "Your local changes would be overwritten by switching branches.",
          "Commit or stash the changes to the conflicting files before switching."
        );
      }
    }

    for (const path of paths) {
      if (snapshotValuesEqual(currentSnapshot, targetSnapshot, path)) {
        continue;
      }
      if (targetSnapshot.has(path)) {
        state.index.set(path, targetSnapshot.get(path));
        state.workingTree.set(path, targetSnapshot.get(path));
      } else {
        state.index.delete(path);
        state.workingTree.delete(path);
      }
    }
  }
  state.head = { type: "branch", ref: name };
  return result(
    state,
    true,
    `Switched to branch '${name}'.`,
    create
      ? "Created and switched to the new branch."
      : "Updated HEAD and the working tree to the selected branch.",
    true
  );
}

function runStash(state, args) {
  const notInitialized = requireInitialized(state);
  if (notInitialized) {
    return result(state, false, notInitialized, "Initialize a repository before using stash.");
  }
  const action = args[0] ?? "push";
  if (args.length > 1 || !["push", "pop", "list"].includes(action)) {
    return result(
      state,
      false,
      "Unsupported stash command.",
      "Use `git stash`, `git stash push`, `git stash pop`, or `git stash list`."
    );
  }
  if (action === "list") {
    const output = state.stash
      .map((entry, index) => {
        const refLabel = entry.head?.type === "branch" ? entry.head.ref : "detached HEAD";
        return `stash@{${index}}: WIP on ${refLabel}`;
      })
      .join("\n");
    return result(state, true, output || "No stashes.", "Listed saved working-tree snapshots.");
  }
  if (action === "push") {
    if (isClean(state)) {
      return result(state, true, "No local changes to save.", "The working tree and index are clean.");
    }
    const targetSnapshot = headSnapshot(state);
    state.stash.unshift({
      head: cloneHead(state.head),
      workingTree: cloneSnapshot(state.workingTree),
      index: cloneSnapshot(state.index)
    });
    state.workingTree = cloneSnapshot(targetSnapshot);
    state.index = cloneSnapshot(targetSnapshot);
    return result(
      state,
      true,
      "Saved working directory and index state.",
      "Stored the current snapshots and restored the committed snapshot.",
      true
    );
  }
  if (state.stash.length === 0) {
    return result(state, false, "No stash entries found.", "There is no saved snapshot to restore.");
  }
  if (!isClean(state)) {
    return result(
      state,
      false,
      "Your local changes would be overwritten by popping the stash.",
      "Commit, stash, or revert your local changes before running `git stash pop`."
    );
  }
  const entry = state.stash.shift();
  state.workingTree = cloneSnapshot(entry.workingTree);
  state.index = cloneSnapshot(entry.index);
  return result(
    state,
    true,
    "Restored stashed working directory and index state.",
    "Restored the most recent stash entry.",
    true
  );
}

function runRemote(state, args) {
  const notInitialized = requireInitialized(state);
  if (notInitialized) {
    return result(state, false, notInitialized, "Initialize a repository before configuring remotes.");
  }
  if (args.length === 0) {
    const output = [...state.remotes.keys()]
      .sort((left, right) => left.localeCompare(right))
      .join("\n");
    return result(state, true, output || "No remotes configured.", "Listed configured remotes.");
  }
  if (args.length === 1 && (args[0] === "-v" || args[0] === "--verbose")) {
    const output = [...state.remotes.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, url]) => `${name}\t${url} (fetch)\n${name}\t${url} (push)`)
      .join("\n");
    return result(state, true, output || "No remotes configured.", "Listed configured remotes.");
  }
  if (args[0] !== "add" || args.length !== 3 || !args[1] || !args[2]) {
    return result(
      state,
      false,
      "Usage: git remote [-v] | git remote add <name> <url>",
      "Only adding and listing remotes are supported."
    );
  }
  if (!isValidRemoteName(args[1])) {
    return result(state, false, "Invalid remote name.", "Provide a valid remote name.");
  }
  if (state.remotes.has(args[1])) {
    return result(
      state,
      false,
      `Remote '${args[1]}' already exists.`,
      "Choose a different remote name."
    );
  }
  state.remotes.set(args[1], args[2]);
  return result(
    state,
    true,
    `Added remote '${args[1]}'.`,
    "Stored the remote name and URL.",
    true
  );
}

function runReset(state, args) {
  const notInitialized = requireInitialized(state);
  if (notInitialized) {
    return result(state, false, notInitialized, "Initialize a repository before resetting.");
  }
  if (args.length !== 2 || args[0] !== "--soft" || args[1] !== "HEAD~1") {
    return result(
      state,
      false,
      "Unsupported reset command.",
      "Only `git reset --soft HEAD~1` is supported."
    );
  }
  const current = headCommitId(state);
  const commit = current ? state.commits.get(current) : null;
  if (!commit || commit.parents.length === 0) {
    return result(state, false, "Cannot reset before the first commit.", "HEAD has no parent commit.");
  }
  if (state.head.type !== "branch") {
    return result(
      state,
      false,
      "Cannot reset a detached HEAD.",
      "Switch to a branch before resetting."
    );
  }
  state.branches.set(state.head.ref, commit.parents[0]);
  return result(
    state,
    true,
    `Moved ${state.head.ref} back one commit (soft).`,
    "Moved the branch pointer while preserving the index and working tree.",
    true
  );
}

function runTouch(state, args) {
  const path = args.length === 1 ? normalizePath(args[0]) : null;
  if (!path) {
    return result(state, false, "Usage: touch <relative-path>", "Provide one relative file path.");
  }
  if (state.workingTree.has(path)) {
    return result(state, true, "", "The file already exists.");
  }
  state.workingTree.set(path, "");
  return result(
    state,
    true,
    `Created ${path}.`,
    "Created an empty file in the simulated working tree.",
    true
  );
}

function parseEchoCommand(rawInput) {
  const match = rawInput.match(
    /^echo\s+(?:"([^"]*)"|'([^']*)')\s*>\s*(?:"([^"]+)"|'([^']+)'|([^\s]+))$/
  );
  if (!match) {
    return null;
  }
  return {
    contents: match[1] ?? match[2] ?? "",
    rawPath: match[3] ?? match[4] ?? match[5],
    unquotedPath: match[5] !== undefined
  };
}

function runEcho(state, _args, rawInput) {
  const parsed = parseEchoCommand(rawInput);
  if (!parsed) {
    if (SHELL_OPERATORS.test(rawInput.replace(/>/, ""))) {
      return result(
        state,
        false,
        "Command rejected.",
        "Shell operators and OS execution are not supported."
      );
    }
    return result(
      state,
      false,
      'Usage: echo "<text>" > <relative-path>',
      "Only quoted text redirected to one relative path is supported."
    );
  }
  if (SHELL_OPERATORS.test(parsed.rawPath)) {
    return result(
      state,
      false,
      "Command rejected.",
      "Shell operators and OS execution are not supported."
    );
  }
  const path = normalizePath(parsed.rawPath);
  if (!path) {
    return result(
      state,
      false,
      "Invalid file path.",
      "The target must be a relative path without parent traversal."
    );
  }
  const changed = state.workingTree.get(path) !== parsed.contents;
  state.workingTree.set(path, parsed.contents);
  return result(state, true, "", "Wrote text to the simulated working tree.", changed);
}

function runLs(state) {
  const output = [...state.workingTree.keys()].sort((left, right) => left.localeCompare(right)).join("\n");
  return result(state, true, output || "No files.", "Listed files in the simulated working tree.");
}

function runClear(state) {
  return result(state, true, "", "Cleared terminal output.");
}

function runHelp(state) {
  const gitList = Object.keys(gitCommands).join(", ");
  const helperList = Object.keys(COMMAND_REGISTRY)
    .filter((name) => name !== "git")
    .join(", ");
  return result(
    state,
    true,
    `git ${gitList}; ${helperList}`,
    "Listed supported simulator commands."
  );
}

const gitCommands = toNullProtoFrozen({
  init: (state, args) =>
    args.length === 0
      ? runInit(state)
      : result(state, false, "Usage: git init", "The simulator does not accept git init options."),
  status: (state, args) =>
    args.length === 0
      ? runStatus(state)
      : result(state, false, "Usage: git status", "No status options are supported."),
  add: (state, args) => runAdd(state, args),
  commit: (state, args) => {
    if (args.length !== 2 || args[0] !== "-m") {
      return result(state, false, 'Usage: git commit -m "message"', "A commit message is required.");
    }
    return runCommit(state, args[1]);
  },
  log: (state, args) => runLog(state, args),
  branch: (state, args) => runBranch(state, args),
  switch: (state, args) => runSwitch(state, args),
  stash: (state, args) => runStash(state, args),
  remote: (state, args) => runRemote(state, args),
  reset: (state, args) => runReset(state, args)
});

/**
 * Strict, frozen allowlist registry with null prototypes.
 * Future command modules under `src/sim/commands/` register here explicitly.
 */
export const COMMAND_REGISTRY = toNullProtoFrozen({
  git: gitCommands,
  touch: (state, args) => runTouch(state, args),
  echo: (state, args, rawInput) => runEcho(state, args, rawInput),
  ls: (state, args) =>
    args.length === 0
      ? runLs(state)
      : result(state, false, "Usage: ls", "No ls options are supported."),
  clear: (state, args) =>
    args.length === 0
      ? runClear(state)
      : result(state, false, "Usage: clear", "No clear options are supported."),
  help: (state, args) =>
    args.length === 0
      ? runHelp(state)
      : result(state, false, "Usage: help", "No help options are supported.")
});

/**
 * Parse, validate against the allowlist, and execute a command against a cloned state.
 * Never mutates the input state and never throws on unknown or malformed commands.
 * @param {object} state
 * @param {string} rawInput
 * @returns {{ state: object, ok: boolean, output: string, explanation: string, changed: boolean }}
 */
export function dispatchCommand(state, rawInput) {
  const safeState = cloneRepoState(state);
  if (typeof rawInput !== "string" || rawInput.trim() === "") {
    return result(safeState, false, "Command cannot be empty.", "Enter a supported simulator command.");
  }

  const input = rawInput.trim();
  const isEcho = /^echo(?:\s|$)/.test(input);
  if (!isEcho && hasShellOperatorOutsideQuotes(input)) {
    return result(
      safeState,
      false,
      "Command rejected.",
      "Shell operators and OS execution are not supported."
    );
  }

  const tokens = tokenize(input);
  if (!tokens || tokens.length === 0) {
    return result(safeState, false, "Invalid command syntax.", "Check that quotes are balanced.");
  }

  const [command, ...args] = tokens;
  let handler = null;
  let handlerArgs = args;

  if (command === "git") {
    const [subcommand, ...gitArgs] = args;
    if (typeof subcommand === "string" && Object.hasOwn(COMMAND_REGISTRY.git, subcommand)) {
      handler = COMMAND_REGISTRY.git[subcommand];
      handlerArgs = gitArgs;
    }
  } else if (Object.hasOwn(COMMAND_REGISTRY, command)) {
    handler = COMMAND_REGISTRY[command];
  }

  if (typeof handler !== "function") {
    const label = command === "git" ? `git ${args[0] ?? ""}`.trim() : command;
    return result(
      safeState,
      false,
      `Command not allowed: ${label}`,
      "Only commands in the simulator allowlist can run."
    );
  }

  const execution = handler(safeState, handlerArgs, input);
  if (!execution.ok) {
    return result(cloneRepoState(state), false, execution.output, execution.explanation, false);
  }

  safeState.history.push(input);
  return result(safeState, true, execution.output, execution.explanation, Boolean(execution.changed));
}
