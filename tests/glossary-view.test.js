import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  createGlossaryView,
  filterGlossaryTerms,
  loadGlossaryData,
  safeTipHref
} from "../src/ui/glossary-view.js";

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
    href: "",
    tabIndex: 0,
    disabled: false,
    hidden: false,
    dataset: {},
    children: [],
    setAttribute(name, value) {
      attributes.set(name, String(value));
      if (name === "id") this.id = String(value);
      if (name === "for") this.htmlFor = String(value);
      if (name === "href") this.href = String(value);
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
    scrollIntoView() {
      this.scrolledIntoView = true;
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

const SAMPLE_TERMS = [
  {
    slug: "commit",
    term: "Commit",
    definition: "A saved snapshot of your changes in a Git repository.",
    example: 'git commit -m "docs: fix typo"',
    related: ["staging-area", "branch"],
    author: "alice"
  },
  {
    slug: "staging-area",
    term: "Staging Area",
    definition: "Holds changes prepared for your next commit using git add.",
    example: "git add README.md",
    related: ["commit"],
    author: "@bob"
  },
  {
    slug: "fork",
    term: "Fork",
    definition: "A personal copy of another repository under your GitHub account.",
    related: ["clone"],
    author: "carol"
  }
];

const SAMPLE_TIPS = [
  {
    slug: "check-git-status",
    title: "Check git status Before Every Commit",
    path: "content/tips/check-git-status.md"
  },
  {
    slug: "sync-fork-upstream",
    title: "Syncing Your Fork with Upstream",
    path: "content/tips/sync-fork-upstream.md"
  }
];

test("safeTipHref normalizes relative paths and blocks unsafe URLs", () => {
  assert.equal(safeTipHref("content/tips/foo.md"), "./content/tips/foo.md");
  assert.equal(safeTipHref("./content/tips/foo.md"), "./content/tips/foo.md");
  assert.equal(safeTipHref("/content/tips/foo.md"), "./content/tips/foo.md");
  assert.equal(safeTipHref("javascript:alert(1)"), null);
  assert.equal(safeTipHref("https://example.com/tip.md"), null);
  assert.equal(safeTipHref("//example.com/tip.md"), null);
  assert.equal(safeTipHref("../secret.md"), null);
  assert.equal(safeTipHref(""), null);
});

test("filterGlossaryTerms matches term and definition and ranks exact match first", () => {
  const commitMatches = filterGlossaryTerms(SAMPLE_TERMS, "commit");
  assert.deepEqual(
    commitMatches.map((entry) => entry.slug),
    ["commit", "staging-area"]
  );

  const defMatches = filterGlossaryTerms(SAMPLE_TERMS, "snapshot");
  assert.deepEqual(
    defMatches.map((entry) => entry.slug),
    ["commit"]
  );

  assert.equal(filterGlossaryTerms(SAMPLE_TERMS, "   ").length, 3);
  assert.equal(filterGlossaryTerms(SAMPLE_TERMS, "nonexistent-xyz").length, 0);
});

test("renders semantic label, aria-live count, cards, code examples, authors, chips, and tips", async () => {
  await withFakeDom(async () => {
    const view = createGlossaryView({ terms: SAMPLE_TERMS, tips: SAMPLE_TIPS });

    const label = findAll(view.element, (n) => n.tagName === "LABEL")[0];
    assert.ok(label);
    assert.equal(label.htmlFor, view.searchInput.id);
    assert.equal(view.countElement.getAttribute("aria-live"), "polite");
    assert.equal(view.countElement.getAttribute("role"), "status");
    assert.equal(view.countElement.textContent, "Showing 3 of 3 glossary terms.");

    const cards = findAll(view.element, (n) => n.tagName === "ARTICLE");
    assert.equal(cards.length, 3);

    const codeBlocks = findAll(cards[0], (n) => n.tagName === "CODE");
    assert.equal(codeBlocks[0].textContent, 'git commit -m "docs: fix typo"');

    const authors = findAll(view.element, (n) => n.className === "glossary-card__author");
    assert.deepEqual(
      authors.map((a) => a.textContent),
      ["Author: @alice", "Author: @bob", "Author: @carol"]
    );

    const tipLinks = findAll(view.element, (n) => n.tagName === "A");
    assert.equal(tipLinks.length, 2);
    assert.equal(tipLinks[0].getAttribute("href"), "./content/tips/check-git-status.md");
  });
});

test("live search filters cards and handles empty match reset and Escape", async () => {
  await withFakeDom(async () => {
    const view = createGlossaryView({ terms: SAMPLE_TERMS, tips: SAMPLE_TIPS });

    view.searchInput.value = "personal copy";
    await view.searchInput.dispatch("input");

    let cards = findAll(view.element, (n) => n.tagName === "ARTICLE");
    assert.equal(cards.length, 1);
    assert.equal(cards[0].dataset.termSlug, "fork");
    assert.equal(view.clearButton.hidden, false);
    assert.match(view.countElement.textContent, /Showing 1 of 3/);

    view.searchInput.value = "zzz-no-match";
    await view.searchInput.dispatch("input");
    cards = findAll(view.element, (n) => n.tagName === "ARTICLE");
    assert.equal(cards.length, 0);
    assert.match(view.countElement.textContent, /No glossary terms match/);

    const resetButton = findAll(view.element, (n) => n.className === "glossary-empty__reset")[0];
    await resetButton.dispatch("click");
    assert.equal(view.searchInput.value, "");
    assert.equal(view.searchInput.focused, true);
    assert.equal(findAll(view.element, (n) => n.tagName === "ARTICLE").length, 3);

    view.searchInput.value = "fork";
    await view.searchInput.dispatch("input");
    await view.searchInput.dispatch("keydown", { key: "Escape", preventDefault() {} });
    assert.equal(view.searchInput.value, "");
    assert.equal(findAll(view.element, (n) => n.tagName === "ARTICLE").length, 3);
  });
});

test("clicking related term chips jumps to indexed terms and searches unindexed slugs", async () => {
  await withFakeDom(async () => {
    const view = createGlossaryView({ terms: SAMPLE_TERMS, tips: SAMPLE_TIPS });

    const commitCard = findAll(view.element, (n) => n.dataset?.termSlug === "commit" && n.tagName === "ARTICLE")[0];
    const stagingChip = findAll(
      commitCard,
      (n) => n.tagName === "BUTTON" && n.dataset?.termSlug === "staging-area"
    )[0];
    await stagingChip.dispatch("click");

    assert.equal(view.searchInput.value, "Staging Area");
    assert.match(view.countElement.textContent, /Jumped to Staging Area/);
    const highlighted = findAll(
      view.element,
      (n) => n.tagName === "ARTICLE" && n.className.includes("glossary-card--highlighted")
    );
    assert.equal(highlighted.length, 1);
    assert.equal(highlighted[0].dataset.termSlug, "staging-area");
    const focusedHeading = findAll(highlighted[0], (n) => n.tagName === "H3")[0];
    assert.equal(focusedHeading.focused, true);
    assert.equal(focusedHeading.scrolledIntoView, true);

    // Clear after jump must re-render all terms even if input value changes back to empty
    view.searchInput.value = "";
    await view.searchInput.dispatch("input");
    assert.equal(findAll(view.element, (n) => n.tagName === "ARTICLE").length, 3);

    const branchChip = findAll(
      view.element,
      (n) => n.tagName === "BUTTON" && n.dataset?.termSlug === "branch"
    )[0];
    assert.ok(branchChip.className.includes("glossary-chip--unindexed"));
    await branchChip.dispatch("click");
    assert.equal(view.searchInput.value, "branch");
    assert.match(view.countElement.textContent, /No dedicated entry for "branch" yet/);
  });
});

test("loadGlossaryData handles missing or invalid indexes gracefully and independently", async () => {
  const data = await loadGlossaryData(async (url) => {
    if (url.includes("glossary-index.json")) {
      return { ok: false, status: 404 };
    }
    return {
      ok: true,
      async json() {
        return {
          tips: [
            ...SAMPLE_TIPS,
            { slug: "bad", title: "Bad Link", path: "javascript:alert(1)" }
          ]
        };
      }
    };
  });

  assert.ok(data.glossaryError);
  assert.equal(data.terms.length, 0);
  assert.equal(data.tipsError, "");
  assert.equal(data.tips.length, 2);

  await withFakeDom(async () => {
    const view = createGlossaryView(data);
    assert.equal(view.searchInput.disabled, true);
    assert.match(view.countElement.textContent, /not available yet/);
    assert.equal(findAll(view.element, (n) => n.tagName === "A").length, 2);
  });
});

test("real generated glossary and tips indexes load cleanly into view", async () => {
  const glossaryJson = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "generated", "glossary-index.json"), "utf8")
  );
  const tipsJson = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), "generated", "tips-index.json"), "utf8")
  );

  await withFakeDom(async () => {
    const view = createGlossaryView({
      terms: glossaryJson.terms,
      tips: tipsJson.tips
    });

    assert.equal(findAll(view.element, (n) => n.tagName === "ARTICLE").length, glossaryJson.terms.length);
    assert.equal(findAll(view.element, (n) => n.tagName === "A").length, tipsJson.tips.length);
  });
});
