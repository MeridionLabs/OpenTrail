import test from "node:test";
import assert from "node:assert/strict";
import {
  getStreakSummary,
  loadProgress,
  markQuestCompleted,
  markQuestStarted,
  resetProgress,
  setCurrentStepIndex
} from "../src/progress.js";

function createStorage(initialValue = null) {
  let value = initialValue;
  return {
    getItem() {
      return value;
    },
    setItem(_key, nextValue) {
      value = nextValue;
    },
    removeItem() {
      value = null;
    }
  };
}

function localDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

test("loadProgress falls back to defaults for corrupted or unavailable storage", () => {
  const corrupted = createStorage("{not valid JSON");
  assert.deepEqual(loadProgress(corrupted), loadProgress(undefined));

  const unavailable = { getItem() { throw new Error("storage blocked"); } };
  assert.deepEqual(loadProgress(unavailable), loadProgress(undefined));
});

test("quest completion awards XP once and persists progress", () => {
  const storage = createStorage();
  markQuestStarted("git-basics-001", storage);
  markQuestCompleted("git-basics-001", 5, storage);
  const repeated = markQuestCompleted("git-basics-001", 5, storage);

  assert.equal(repeated.xp, 5);
  assert.deepEqual(repeated.quests["git-basics-001"], { status: "completed", points: 5 });
  assert.equal(loadProgress(storage).xp, 5);
});

test("streak summary updates for today's activity and counts consecutive dates", () => {
  const storage = createStorage();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const progress = loadProgress(storage);
  progress.streak.activeDates = [localDate(yesterday)];
  storage.setItem("opentrail_v1_progress", JSON.stringify(progress));

  markQuestStarted("git-basics-002", storage);

  assert.deepEqual(getStreakSummary(storage), {
    currentStreak: 2,
    longestStreak: 2,
    lastActiveDate: localDate(new Date())
  });
});

test("step index persists and reset clears saved progress", () => {
  const storage = createStorage();
  setCurrentStepIndex(3, storage);
  assert.equal(loadProgress(storage).currentStepIndex, 3);

  assert.deepEqual(resetProgress(storage), loadProgress(undefined));
  assert.deepEqual(loadProgress(storage), loadProgress(undefined));
});
