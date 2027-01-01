import test from "node:test";
import assert from "node:assert/strict";
import { QuestCard } from "../src/ui/quest-card.js";

function createFakeElement(tagName) {
  const attributes = new Map();
  return {
    tagName: tagName.toUpperCase(),
    className: "",
    textContent: "",
    children: [],
    disabled: false,
    dataset: {},
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    getAttribute(name) {
      return attributes.get(name) ?? null;
    },
    append(...nodes) {
      this.children.push(...nodes);
    },
    addEventListener() {}
  };
}

function withFakeDom(callback) {
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: createFakeElement };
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

function getOpenButton(card) {
  return card.children.find((child) => child.className === "quest-card__open");
}

function createQuest() {
  return {
    id: "git-basics-001",
    title: "Initialize a new Git repository",
    track: "Git basics",
    difficulty: "easy",
    points: 10
  };
}

test("quest action labels include the quest title for open and review actions", () => {
  withFakeDom(() => {
    const quest = createQuest();
    const openButton = getOpenButton(QuestCard(quest, "available", () => {}));
    const reviewButton = getOpenButton(QuestCard(quest, "completed", () => {}));

    assert.equal(openButton.textContent, "Open quest");
    assert.equal(openButton.getAttribute("aria-label"), `Open quest: ${quest.title}`);
    assert.equal(reviewButton.textContent, "Review quest");
    assert.equal(reviewButton.getAttribute("aria-label"), `Review quest: ${quest.title}`);
  });
});

test("locked quest action remains disabled and has a quest-specific label", () => {
  withFakeDom(() => {
    const quest = createQuest();
    const button = getOpenButton(QuestCard(quest, "locked", () => {}));

    assert.equal(button.disabled, true);
    assert.equal(button.getAttribute("aria-label"), `Open quest: ${quest.title}`);
  });
});
