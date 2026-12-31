import test from "node:test";
import assert from "node:assert/strict";
import { createRepoState } from "../src/sim/git-engine.js";
import { createCommitGraph } from "../src/ui/commit-graph.js";

function createFakeElement(tagName) {
  const attributes = new Map();
  return {
    tagName,
    className: "",
    textContent: "",
    children: [],
    attributes,
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    getAttribute(name) {
      return attributes.has(name) ? attributes.get(name) : null;
    },
    append(...nodes) {
      this.children.push(...nodes);
    }
  };
}

function withFakeDom(callback) {
  const previousDocument = globalThis.document;
  globalThis.document = {
    createElement: createFakeElement,
    createElementNS: (_namespace, name) => createFakeElement(name)
  };
  try {
    return callback();
  } finally {
    if (previousDocument === undefined) {
      delete globalThis.document;
    } else {
      globalThis.document = previousDocument;
    }
  }
}

function findAll(node, predicate, results = []) {
  if (!node || typeof node !== "object") return results;
  if (predicate(node)) results.push(node);
  for (const child of node.children || []) findAll(child, predicate, results);
  return results;
}

function getText(node) {
  return [node.textContent || "", ...(node.children || []).map(getText)].join(" ");
}

function serialize(node) {
  return {
    tagName: node.tagName,
    className: node.className,
    textContent: node.textContent,
    attributes: [...node.attributes],
    children: node.children.map(serialize)
  };
}

function createBranchedState(head) {
  return createRepoState({
    initialized: true,
    commits: {
      c000003: { id: "c000003", message: "feature work", parents: ["c000001"] },
      c000001: { id: "c000001", message: "initial commit", parents: [] },
      c000002: { id: "c000002", message: "main work", parents: ["c000001"] }
    },
    branches: { main: "c000002", "feat/demo": "c000003" },
    head
  });
}

test("empty and uninitialized repositories show an accessible placeholder", () => {
  withFakeDom(() => {
    const graph = createCommitGraph(createRepoState());
    const placeholder = findAll(
      graph,
      (node) => node.className === "commit-graph__placeholder"
    )[0];

    assert.equal(placeholder.getAttribute("role"), "status");
    assert.match(placeholder.textContent, /No commits yet/);
    assert.equal(findAll(graph, (node) => node.tagName === "svg").length, 0);
  });
});

test("SVG shows parent edges, branch pointers, and detached HEAD with a text alternative", () => {
  withFakeDom(() => {
    const state = createBranchedState({ type: "detached", commitId: "c000003" });
    const graph = createCommitGraph(state);
    const svg = findAll(graph, (node) => node.tagName === "svg")[0];
    const edges = findAll(graph, (node) => node.tagName === "path");
    const detailsList = findAll(
      graph,
      (node) => node.className === "commit-graph__summary-list"
    )[0];
    const text = getText(svg);

    assert.equal(svg.getAttribute("role"), "img");
    assert.match(svg.getAttribute("aria-label"), /feat\/demo points to c000003/);
    assert.match(svg.getAttribute("aria-label"), /HEAD is detached at c000003/);
    assert.deepEqual(
      edges.map((edge) => [
        edge.getAttribute("data-commit-id"),
        edge.getAttribute("data-parent-id")
      ]),
      [["c000002", "c000001"], ["c000003", "c000001"]]
    );
    const graphWidth = Number(svg.getAttribute("viewBox").split(" ")[2]);
    const widestBadge = Math.max(
      ...findAll(svg, (node) => node.tagName === "rect").map(
        (rect) => Number(rect.getAttribute("x")) + Number(rect.getAttribute("width"))
      )
    );
    assert.ok(widestBadge <= graphWidth);
    assert.match(text, /main/);
    assert.match(text, /feat\/demo/);
    assert.match(text, /HEAD detached/);
    assert.equal(detailsList.children.length, 3);
    assert.match(getText(detailsList), /parents: c000001/);
  });
});

test("branch histories use separate lanes and edges connect their lane coordinates", () => {
  withFakeDom(() => {
    const state = createRepoState({
      initialized: true,
      commits: {
        c000001: { id: "c000001", message: "initial", parents: [] },
        c000002: { id: "c000002", message: "main work", parents: ["c000001"] },
        c000003: { id: "c000003", message: "feature work", parents: ["c000001"] },
        c000004: { id: "c000004", message: "merge prep", parents: ["c000002"] }
      },
      branches: { main: "c000004", "feat/login": "c000003" },
      head: { type: "branch", ref: "main" }
    });
    const graph = createCommitGraph(state);
    const svg = findAll(graph, (node) => node.tagName === "svg")[0];
    const nodes = findAll(svg, (node) => node.getAttribute("class") === "commit-graph__node");
    const edges = findAll(svg, (node) => node.tagName === "path");
    const nodeXById = new Map(
      nodes.map((node) => [
        node.getAttribute("data-commit-id"),
        Number(node.children[0].getAttribute("cx"))
      ])
    );

    assert.equal(nodeXById.get("c000001"), 30);
    assert.equal(nodeXById.get("c000002"), 30);
    assert.equal(nodeXById.get("c000004"), 30);
    assert.equal(nodeXById.get("c000003"), 58);
    assert.equal(
      edges.find((edge) => edge.getAttribute("data-commit-id") === "c000003").getAttribute("d"),
      "M 58 188 C 58 112, 30 112, 30 36"
    );
    assert.equal(
      edges.find((edge) => edge.getAttribute("data-commit-id") === "c000004").getAttribute("d"),
      "M 30 264 C 30 188, 30 188, 30 112"
    );
  });
});

test("attached HEAD is explicitly labeled and graph rendering is deterministic", () => {
  withFakeDom(() => {
    const state = createBranchedState({ type: "branch", ref: "main" });
    const first = createCommitGraph(state);
    const second = createCommitGraph(state);
    const svg = findAll(first, (node) => node.tagName === "svg")[0];

    assert.match(svg.getAttribute("aria-label"), /HEAD is attached to branch main/);
    assert.match(getText(svg), /HEAD/);
    assert.deepEqual(serialize(first), serialize(second));
  });
});
