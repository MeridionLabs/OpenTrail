import test from "node:test";
import assert from "node:assert/strict";
import { createRepoState, dispatchCommand } from "../src/sim/git-engine.js";
import { createQuestRunner } from "../src/ui/quest-runner.js";

function createFakeElement(tagName) {
  const attributes = new Map();
  const listeners = new Map();
  return {
    tagName: tagName.toUpperCase(),
    className: "",
    textContent: "",
    value: "",
    children: [],
    disabled: false,
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    getAttribute(name) {
      return attributes.get(name) ?? null;
    },
    append(...nodes) {
      this.children.push(...nodes);
    },
    addEventListener(event, handler) {
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event).push(handler);
    },
    async dispatch(event, eventObject = {}) {
      for (const handler of listeners.get(event) || []) {
        await handler(eventObject);
      }
    },
    focus() {
      this.focused = true;
    }
  };
}

function findAll(node, predicate, results = []) {
  if (!node || typeof node !== "object") return results;
  if (predicate(node)) results.push(node);
  for (const child of node.children || []) findAll(child, predicate, results);
  return results;
}

async function withFakeDom(callback) {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: createFakeElement };
  try {
    return await callback();
  } finally {
    if (previousDocument === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = previousDocument;
    }
  }
}

function createQuest() {
  return {
    id: "git-basics-001",
    track: "git-basics",
    title: "Initialize a new Git repository",
    difficulty: "easy",
    points: 10,
    estimatedMinutes: 3,
    prerequisites: [],
    objective: "Create a repository.",
    steps: [
      {
        instruction: "Initialize a fresh Git repository.",
        command: "git init",
        explain: "Creates repository metadata."
      },
      { instruction: "Review the result." }
    ],
    checks: [{ type: "command-matches", pattern: "^git init$" }]
  };
}

test("runner renders quest details, ordered steps, command actions, and check status", async () => {
  await withFakeDom(async () => {
    const runner = createQuestRunner(createQuest());
    runner.updateState(createRepoState());

    const title = findAll(runner.element, (node) => node.tagName === "H2")[0];
    assert.equal(title.textContent, "Initialize a new Git repository");
    const terms = findAll(runner.element, (node) => node.tagName === "DT")
      .map((node) => node.textContent);
    assert.deepEqual(terms, [
      "Track",
      "Difficulty",
      "Points",
      "Estimated time",
      "Prerequisites"
    ]);
    const orderedLists = findAll(runner.element, (node) => node.tagName === "OL");
    assert.equal(orderedLists.length, 1);
    assert.equal(orderedLists[0].children.length, 2);

    const insertButton = findAll(
      runner.element,
      (node) => node.tagName === "BUTTON" && node.textContent === "Insert"
    )[0];
    const input = findAll(runner.element, (node) => node.tagName === "INPUT")[0];
    await insertButton.dispatch("click");
    assert.equal(input.value, "git init");
    assert.equal(input.focused, true);

    const checkBadge = findAll(
      runner.element,
      (node) => node.className.includes("quest-runner__check-status")
    )[0];
    assert.equal(checkBadge.children[1].textContent, "Pending");
  });
});

test("prior matching history does not complete a quest until its command is run", async () => {
  await withFakeDom(async () => {
    const quest = {
      ...createQuest(),
      id: "git-basics-005",
      title: "Inspect repository state with git status",
      steps: [{ instruction: "Inspect repository state.", command: "git status" }],
      checks: [{ type: "command-matches", pattern: "^git status$" }]
    };
    let state = createRepoState({ initialized: true, history: ["git status"] });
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
    let checkBadge = findAll(
      runner.element,
      (node) => node.className.includes("quest-runner__check-status")
    )[0];
    assert.equal(checkBadge.children[1].textContent, "Pending");

    const input = findAll(runner.element, (node) => node.tagName === "INPUT")[0];
    const form = findAll(runner.element, (node) => node.tagName === "FORM")[0];
    input.value = "git status";
    await form.dispatch("submit", { preventDefault() {} });
    assert.equal(completeCalls, 1);
    checkBadge = findAll(
      runner.element,
      (node) => node.className.includes("quest-runner__check-status")
    )[0];
    assert.equal(checkBadge.children[1].textContent, "Passed");

    input.value = "git status";
    await form.dispatch("submit", { preventDefault() {} });
    assert.equal(completeCalls, 1);
  });
});
