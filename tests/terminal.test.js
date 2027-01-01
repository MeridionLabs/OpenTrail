import test from "node:test";
import assert from "node:assert/strict";
import { createTerminal } from "../src/ui/terminal.js";

function createFakeElement(tagName) {
  const attributes = new Map();
  const listeners = new Map();
  return {
    tagName: tagName.toUpperCase(),
    className: "",
    textContent: "",
    value: "",
    id: "",
    type: "",
    name: "",
    htmlFor: "",
    tabIndex: 0,
    scrollTop: 0,
    scrollHeight: 120,
    dataset: {},
    children: [],
    setAttribute(name, value) {
      attributes.set(name, String(value));
      if (name === "id") this.id = String(value);
      if (name === "for") this.htmlFor = String(value);
    },
    getAttribute(name) {
      return attributes.get(name) ?? null;
    },
    append(...nodes) {
      this.children.push(...nodes);
    },
    replaceChildren(...nodes) {
      this.children = [...nodes];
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
    },
    setSelectionRange(start, end) {
      this.selection = [start, end];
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
  globalThis.document = {
    createElement: createFakeElement,
    createTextNode(text) {
      return { nodeType: 3, textContent: String(text) };
    }
  };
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

test("terminal renders semantic label, git> prompt, and aria-live output region", () => {
  withFakeDom(() => {
    const term = createTerminal({ idPrefix: "ws-term" });

    const label = findAll(term.element, (n) => n.tagName === "LABEL")[0];
    assert.ok(label);
    assert.equal(label.htmlFor, term.input.id);

    const prompt = findAll(term.element, (n) => n.className === "terminal__prompt")[0];
    assert.equal(prompt.textContent, "git>");

    assert.equal(term.transcript.getAttribute("role"), "log");
    assert.equal(term.transcript.getAttribute("aria-live"), "polite");
    assert.equal(term.statusElement.getAttribute("role"), "status");
    assert.equal(term.statusElement.getAttribute("aria-live"), "polite");
  });
});

test("running valid and invalid commands shows text status badges, output, and explanation", async () => {
  await withFakeDom(async () => {
    const stateChanges = [];
    const term = createTerminal({
      onStateChange(nextState, meta) {
        stateChanges.push({ nextState, meta });
      }
    });

    const form = findAll(term.element, (n) => n.tagName === "FORM")[0];

    term.input.value = "git init";
    await form.dispatch("submit", { preventDefault() {} });

    assert.equal(term.input.value, "");
    assert.equal(stateChanges.length, 1);
    assert.equal(stateChanges[0].nextState.initialized, true);
    assert.equal(stateChanges[0].meta.reason, "command");

    let entries = findAll(term.transcript, (n) => n.dataset?.status !== undefined);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].dataset.status, "ok");
    const okBadge = findAll(entries[0], (n) => n.className.includes("terminal__badge--ok"))[0];
    assert.equal(okBadge.children[1].textContent, "OK");
    assert.ok(findAll(entries[0], (n) => n.className === "terminal__output").length === 1);
    assert.equal(findAll(entries[0], (n) => n.tagName === "DIV" && n.className.includes("terminal__explanation")).length, 1);
    assert.equal(term.statusElement.textContent, "");

    term.input.value = "rm -rf /";
    await form.dispatch("submit", { preventDefault() {} });

    entries = findAll(term.transcript, (n) => n.dataset?.status !== undefined);
    assert.equal(entries.length, 2);
    assert.equal(entries[1].dataset.status, "error");
    const errBadge = findAll(entries[1], (n) => n.className.includes("terminal__badge--error"))[0];
    assert.equal(errBadge.children[1].textContent, "Error");
    const errLabel = findAll(entries[1], (n) => n.className === "terminal__explanation-label")[0];
    assert.equal(errLabel.textContent, "Why it failed:");
    assert.equal(stateChanges.length, 2);
    assert.equal(stateChanges[1].nextState.initialized, true);
  });
});

test("ArrowUp and ArrowDown navigate command history and restore draft text", async () => {
  await withFakeDom(async () => {
    const term = createTerminal();
    term.runCommand("git init");
    term.runCommand("help");

    term.input.value = "git st";
    await term.input.dispatch("keydown", { key: "ArrowUp", preventDefault() {} });
    assert.equal(term.input.value, "help");
    assert.deepEqual(term.input.selection, [4, 4]);

    await term.input.dispatch("keydown", { key: "ArrowUp", preventDefault() {} });
    assert.equal(term.input.value, "git init");

    await term.input.dispatch("keydown", { key: "ArrowUp", preventDefault() {} });
    assert.equal(term.input.value, "git init");

    await term.input.dispatch("keydown", { key: "ArrowDown", preventDefault() {} });
    assert.equal(term.input.value, "help");

    await term.input.dispatch("keydown", { key: "ArrowDown", preventDefault() {} });
    assert.equal(term.input.value, "git st");
  });
});

test("clear command clears transcript, empty submit shows guidance, and Reset Sandbox resets state", async () => {
  await withFakeDom(async () => {
    const changes = [];
    const term = createTerminal({
      onStateChange(nextState, meta) {
        changes.push({ nextState, meta });
      }
    });

    assert.equal(term.runCommand("   "), null);
    assert.match(term.statusElement.textContent, /Enter a command/);
    assert.equal(term.input.focused, true);

    term.runCommand("git init");
    term.runCommand("touch README.md");
    assert.equal(term.getState().initialized, true);
    assert.equal(Object.hasOwn(term.getState().workingTree, "README.md"), true);

    term.runCommand("clear");
    assert.equal(findAll(term.transcript, (n) => n.dataset?.status !== undefined).length, 0);
    assert.match(term.statusElement.textContent, /OK:.*Cleared/i);

    term.input.focused = false;
    await term.resetButton.dispatch("click");
    assert.equal(term.getState().initialized, false);
    assert.deepEqual(term.getState().workingTree, {});
    assert.deepEqual(term.getHistory(), []);
    assert.equal(term.input.focused, true);
    assert.match(term.statusElement.textContent, /Sandbox reset/);
    assert.equal(changes[changes.length - 1].meta.reason, "reset");
    assert.equal(changes[changes.length - 1].nextState.initialized, false);
  });
});

test("onStateChange receives isolated clones and setState syncs external updates", () => {
  withFakeDom(() => {
    let emitted = null;
    const term = createTerminal({
      onStateChange(nextState) {
        emitted = nextState;
      }
    });

    term.runCommand("git init");
    emitted.initialized = false;
    assert.equal(term.getState().initialized, true);

    const external = term.getState();
    external.workingTree["note.txt"] = "hello";
    term.setState(external);
    assert.equal(term.getState().workingTree["note.txt"], "hello");
  });
});
