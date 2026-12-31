import test from "node:test";
import assert from "node:assert/strict";
import { createQuestRunner, describeCheck, getCheckStatus } from "../src/ui/quest-runner.js";
import { createRepoState, dispatchCommand } from "../src/sim/git-engine.js";
import { loadProgress, markQuestCompleted, markQuestStarted } from "../src/progress.js";

function createFakeElement(tagName) {
  const attrs = new Map();
  const listeners = new Map();
  const el = {
    tagName: tagName.toUpperCase(),
    id: "",
    className: "",
    textContent: "",
    value: "",
    type: "",
    name: "",
    htmlFor: "",
    autocomplete: "",
    disabled: false,
    tabIndex: 0,
    children: [],
    parentNode: null,
    setAttribute(name, val) {
      attrs.set(name, String(val));
    },
    getAttribute(name) {
      return attrs.has(name) ? attrs.get(name) : null;
    },
    append(...nodes) {
      for (const node of nodes) {
        if (node && typeof node === "object") {
          node.parentNode = this;
          this.children.push(node);
        }
      }
    },
    addEventListener(event, handler) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(handler);
    },
    async dispatch(event, eventObj = {}) {
      const handlers = listeners.get(event) || [];
      for (const handler of handlers) {
        await handler(eventObj);
      }
    },
    focus() {
      this.focused = true;
    }
  };
  return el;
}

function findAll(node, predicate, out = []) {
  if (!node || typeof node !== "object") return out;
  if (predicate(node)) out.push(node);
  for (const child of node.children || []) {
    findAll(child, predicate, out);
  }
  return out;
}

function withFakeDom(fn) {
  const previousDocument = globalThis.document;
  globalThis.document = {
    createElement: createFakeElement
  };
  try {
    return fn();
  } finally {
    if (previousDocument === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = previousDocument;
    }
  }
}

function createMemoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, val) => data.set(key, val),
    removeItem: (key) => data.delete(key)
  };
}

test("quest check status communicates pending and passed with text and symbols", () => {
  assert.deepEqual(getCheckStatus(false), { label: "Pending", symbol: "○" });
  assert.deepEqual(getCheckStatus(true), { label: "Passed", symbol: "✓" });
});

test("quest checks render learner-facing instructions", () => {
  assert.equal(
    describeCheck({ type: "file-staged", path: "README.md" }),
    "Stage 'README.md'."
  );
  assert.equal(
    describeCheck({ type: "command-matches", pattern: "^git init$" }),
    "Run a command matching ^git init$."
  );
});

test("createQuestRunner renders metadata, ordered steps, command buttons, and check badges", () => {
  withFakeDom(() => {
    const quest = {
      id: "git-basics-001",
      track: "git-basics",
      title: "Initialize a new Git repository",
      difficulty: "easy",
      points: 10,
      estimatedMinutes: 3,
      steps: [
        {
          instruction: "Initialize a fresh Git repository.",
          command: "git init",
          explain: "Creates repository metadata."
        },
        {
          instruction: "Review what happened.",
          explain: "Inspect the initialized state."
        }
      ],
      checks: [{ type: "command-matches", pattern: "^git init$" }]
    };

    const runner = createQuestRunner(quest);
    runner.updateState(createRepoState());

    const title = findAll(runner.element, (n) => n.tagName === "H2")[0];
    assert.equal(title.textContent, quest.title);

    const terms = findAll(runner.element, (n) => n.tagName === "DT").map((n) => n.textContent);
    const descs = findAll(runner.element, (n) => n.tagName === "DD").map((n) => n.textContent);
    assert.deepEqual(terms, ["Track", "Difficulty", "Points", "Estimated time", "Prerequisites"]);
    assert.deepEqual(descs, ["git-basics", "easy", "10 XP", "3 minutes", "None"]);

    const orderedLists = findAll(runner.element, (n) => n.tagName === "OL");
    assert.equal(orderedLists.length, 1);
    assert.equal(orderedLists[0].children.length, 2);

    const buttons = findAll(runner.element, (n) => n.tagName === "BUTTON");
    assert.deepEqual(
      buttons.map((b) => b.textContent),
      ["Insert", "Copy", "Run command"]
    );
    assert.equal(buttons[0].getAttribute("aria-label"), "Insert command for step 1");
    assert.equal(buttons[1].getAttribute("aria-label"), "Copy command for step 1");

    const badge = findAll(runner.element, (n) =>
      n.className.includes("quest-runner__check-status")
    )[0];
    assert.equal(badge.children[0].textContent, "○");
    assert.equal(badge.children[1].textContent, "Pending");
  });
});

test("createQuestRunner inserts command, updates checks live, and awards XP only once", async () => {
  await withFakeDom(async () => {
    const storage = createMemoryStorage();
    const quest = {
      id: "git-basics-001",
      track: "git-basics",
      title: "Initialize a new Git repository",
      difficulty: "easy",
      points: 10,
      steps: [
        {
          instruction: "Initialize a fresh Git repository.",
          command: "git init",
          explain: "Creates repository metadata."
        }
      ],
      checks: [{ type: "command-matches", pattern: "^git init$" }]
    };

    markQuestStarted(quest.id, storage);
    let state = createRepoState();
    let completeCalls = 0;

    const runner = createQuestRunner(quest, {
      onCommand(command) {
        const result = dispatchCommand(state, command);
        state = result.state;
        return result;
      },
      onComplete(completedQuest) {
        completeCalls += 1;
        return markQuestCompleted(completedQuest.id, completedQuest.points, storage);
      }
    });

    const insertButton = findAll(
      runner.element,
      (n) => n.tagName === "BUTTON" && n.textContent === "Insert"
    )[0];
    const input = findAll(runner.element, (n) => n.tagName === "INPUT")[0];
    const form = findAll(runner.element, (n) => n.tagName === "FORM")[0];

    await insertButton.dispatch("click");
    assert.equal(input.value, "git init");
    assert.equal(input.focused, true);

    await form.dispatch("submit", { preventDefault() {} });

    const badge = findAll(runner.element, (n) =>
      n.className.includes("quest-runner__check-status")
    )[0];
    assert.equal(badge.children[0].textContent, "✓");
    assert.equal(badge.children[1].textContent, "Passed");
    assert.equal(completeCalls, 1);
    assert.equal(loadProgress(storage).xp, 10);

    // Re-evaluating and running another command must not double-award XP.
    runner.updateState(state);
    input.value = "git status";
    await form.dispatch("submit", { preventDefault() {} });
    assert.equal(completeCalls, 1);
    assert.equal(loadProgress(storage).xp, 10);
  });
});

test("createQuestRunner ignores matching commands from before the quest opened", async () => {
  await withFakeDom(async () => {
    const quest = {
      id: "git-basics-005",
      track: "git-basics",
      title: "Initialize a repository",
      difficulty: "easy",
      points: 10,
      steps: [{ instruction: "Initialize a repository.", command: "git init" }],
      checks: [{ type: "command-matches", pattern: "^git init$" }]
    };
    let state = { ...createRepoState(), history: ["git init"] };
    let completeCalls = 0;
    const runner = createQuestRunner(quest, {
      historyStart: state.history.length,
      onCommand(command) {
        const result = dispatchCommand(state, command);
        state = result.state;
        return result;
      },
      onComplete() {
        completeCalls += 1;
      }
    });

    runner.updateState(state);
    assert.equal(completeCalls, 0);
    const badge = findAll(runner.element, (n) =>
      n.className.includes("quest-runner__check-status")
    )[0];
    assert.equal(badge.children[1].textContent, "Pending");

    const input = findAll(runner.element, (n) => n.tagName === "INPUT")[0];
    const form = findAll(runner.element, (n) => n.tagName === "FORM")[0];
    input.value = "git init";
    await form.dispatch("submit", { preventDefault() {} });
    assert.equal(completeCalls, 1);
  });
});

test("locked runner disables command input and Insert button and does not complete", () => {
  withFakeDom(() => {
    const quest = {
      id: "git-basics-002",
      track: "git-basics",
      title: "Stage files with git add",
      difficulty: "easy",
      points: 10,
      prerequisites: ["git-basics-001"],
      steps: [
        {
          instruction: "Stage README.md.",
          command: "git add README.md",
          explain: "Moves README.md into the index."
        }
      ],
      checks: [{ type: "command-matches", pattern: "^git init$" }]
    };

    let completed = false;
    const runner = createQuestRunner(quest, {
      canRun: false,
      onComplete() {
        completed = true;
      }
    });

    const insertButton = findAll(
      runner.element,
      (n) => n.tagName === "BUTTON" && n.textContent === "Insert"
    )[0];
    const input = findAll(runner.element, (n) => n.tagName === "INPUT")[0];
    const runButton = findAll(
      runner.element,
      (n) => n.tagName === "BUTTON" && n.textContent === "Run command"
    )[0];

    assert.equal(insertButton.disabled, true);
    assert.equal(input.disabled, true);
    assert.equal(runButton.disabled, true);

    runner.updateState({ history: ["git init"] });
    assert.equal(completed, false);
  });
});

test("close button and Escape key invoke onClose", async () => {
  await withFakeDom(async () => {
    let closed = 0;
    const runner = createQuestRunner(
      {
        id: "git-basics-001",
        track: "git-basics",
        title: "Initialize a new Git repository",
        difficulty: "easy",
        points: 10,
        steps: [{ instruction: "Init repo.", command: "git init", explain: "Creates .git." }],
        checks: [{ type: "command-matches", pattern: "^git init$" }]
      },
      { onClose: () => (closed += 1) }
    );

    const closeButton = findAll(
      runner.element,
      (n) => n.tagName === "BUTTON" && n.textContent === "Close"
    )[0];
    await closeButton.dispatch("click");
    assert.equal(closed, 1);

    await runner.element.dispatch("keydown", { key: "Escape", defaultPrevented: false, preventDefault() {} });
    assert.equal(closed, 2);
  });
});
