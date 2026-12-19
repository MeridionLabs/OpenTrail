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

function withFixedDate(now, callback) {
  const OriginalDate = globalThis.Date;
  class FixedDate extends OriginalDate {
    constructor(...args) {
      super(...(args.length === 0 ? [now] : args));
    }

    static now() {
      return now.getTime();
    }
  }

  globalThis.Date = FixedDate;
  try {
    return callback();
  } finally {
    globalThis.Date = OriginalDate;
  }
}

function defaultProgress() {
  return {
    version: 1,
    quests: {},
    currentStepIndex: 0,
    xp: 0,
    streak: { activeDates: [] }
  };
}

test("loadProgress falls back to defaults for corrupted or unavailable storage", () => {
  const corrupted = createStorage("{not valid JSON");
  assert.deepEqual(loadProgress(corrupted), defaultProgress());

  const unavailable = { getItem() { throw new Error("storage blocked"); } };
  assert.deepEqual(loadProgress(unavailable), defaultProgress());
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

test("mutations refuse to overwrite progress when storage cannot be read", () => {
  let writtenValue;
  const storage = {
    getItem() {
      throw new Error("storage blocked");
    },
    setItem(_key, value) {
      writtenValue = value;
    }
  };

  assert.throws(() => markQuestStarted("new-quest", storage), /refusing to overwrite/);
  assert.equal(writtenValue, undefined);
});

test("special quest IDs are stored as own properties and award XP once", () => {
  const storage = createStorage();
  markQuestCompleted("__proto__", 5, storage);
  const repeated = markQuestCompleted("__proto__", 5, storage);
  const started = markQuestStarted("constructor", storage);

  assert.equal(repeated.xp, 5);
  assert.equal(Object.hasOwn(repeated.quests, "__proto__"), true);
  assert.equal(Object.hasOwn(started.quests, "constructor"), true);
  assert.equal(started.quests.constructor.status, "started");
});

test("unsafe rewards and XP totals are rejected without overwriting progress", () => {
  const storage = createStorage();

  assert.throws(
    () => markQuestCompleted("too-large", Number.MAX_VALUE, storage),
    RangeError
  );
  assert.equal(loadProgress(storage).xp, 0);

  const progress = loadProgress(storage);
  progress.xp = Number.MAX_SAFE_INTEGER;
  storage.setItem("opentrail_v1_progress", JSON.stringify(progress));
  assert.throws(() => markQuestCompleted("overflow", 1, storage), /Total XP/);
  assert.equal(loadProgress(storage).xp, Number.MAX_SAFE_INTEGER);
});

test("streak summary updates for today's activity and counts consecutive dates", () => {
  withFixedDate(new Date(2024, 5, 15, 12), () => {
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
});

test("step index persists and reset clears saved progress", () => {
  const storage = createStorage();
  setCurrentStepIndex(3, storage);
  assert.equal(loadProgress(storage).currentStepIndex, 3);

  assert.deepEqual(resetProgress(storage), defaultProgress());
  assert.deepEqual(loadProgress(storage), defaultProgress());
});

test("resetProgress reports unavailable storage instead of returning defaults", () => {
  assert.throws(
    () => resetProgress(),
    /storage is unavailable/
  );
});
