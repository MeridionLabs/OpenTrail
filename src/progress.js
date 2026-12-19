/**
 * Synchronous progress mutations require a single writer per storage key.
 * Callers must coordinate cross-context writes and resets before enabling them.
 */
const STORAGE_KEY = "opentrail_v1_progress";
const PROGRESS_VERSION = 1;

function getDefaultStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

function createDefaultProgress() {
  return {
    version: PROGRESS_VERSION,
    quests: {},
    currentStepIndex: 0,
    xp: 0,
    streak: {
      activeDates: []
    }
  };
}

function isValidDate(date) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return false;
  }

  const [year, month, day] = date.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

function isValidProgress(progress) {
  if (
    !progress ||
    typeof progress !== "object" ||
    Array.isArray(progress) ||
    progress.version !== PROGRESS_VERSION ||
    !progress.quests ||
    typeof progress.quests !== "object" ||
    Array.isArray(progress.quests) ||
    !Number.isSafeInteger(progress.currentStepIndex) ||
    progress.currentStepIndex < 0 ||
    !Number.isSafeInteger(progress.xp) ||
    progress.xp < 0 ||
    !progress.streak ||
    typeof progress.streak !== "object" ||
    !Array.isArray(progress.streak.activeDates) ||
    !progress.streak.activeDates.every(isValidDate)
  ) {
    return false;
  }

  return Object.values(progress.quests).every(
    (quest) =>
      quest &&
      typeof quest === "object" &&
      (quest.status === "started" || quest.status === "completed") &&
      Number.isSafeInteger(quest.points) &&
      quest.points >= 0
  );
}

function getToday() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function recordActivity(progress) {
  const today = getToday();
  if (!progress.streak.activeDates.includes(today)) {
    progress.streak.activeDates.push(today);
    progress.streak.activeDates.sort();
  }
}

function persistProgress(progress, storage) {
  if (!storage) {
    throw new Error("Cannot persist progress because storage is unavailable.");
  }
  if (typeof storage.setItem !== "function") {
    throw new TypeError("Storage adapter must provide setItem().");
  }

  storage.setItem(STORAGE_KEY, JSON.stringify(progress));
  return progress;
}

function readStoredProgress(storage) {
  if (!storage) {
    return { status: "unavailable", progress: createDefaultProgress() };
  }

  let saved;
  try {
    if (typeof storage.getItem !== "function") {
      return { status: "unavailable", progress: createDefaultProgress() };
    }
    saved = storage.getItem(STORAGE_KEY);
  } catch {
    return { status: "unreadable", progress: createDefaultProgress() };
  }

  if (saved === null) {
    return { status: "empty", progress: createDefaultProgress() };
  }
  if (typeof saved !== "string") {
    return { status: "invalid", progress: createDefaultProgress() };
  }

  try {
    const progress = JSON.parse(saved);
    if (isValidProgress(progress)) {
      return { status: "valid", progress };
    }
  } catch {
    // The public load operation returns defaults; mutations refuse to overwrite this record.
  }
  return { status: "invalid", progress: createDefaultProgress() };
}

function setQuest(quests, questId, quest) {
  Object.defineProperty(quests, questId, {
    configurable: true,
    enumerable: true,
    value: quest,
    writable: true
  });
}

function updateProgress(storage, update) {
  const result = readStoredProgress(storage);
  if (result.status !== "empty" && result.status !== "valid") {
    throw new Error(
      `Cannot update progress because storage is ${result.status}; refusing to overwrite saved data.`
    );
  }

  const progress = result.progress;
  update(progress);
  return persistProgress(progress, storage);
}

/**
 * Load versioned learner progress from storage, returning clean defaults when
 * storage is unavailable, empty, malformed, or contains an unsupported shape.
 * @param {Storage} [storage] localStorage-compatible adapter.
 * @returns {{version: number, quests: Object, currentStepIndex: number, xp: number, streak: {activeDates: string[]}}}
 */
export function loadProgress(storage = getDefaultStorage()) {
  return readStoredProgress(storage).progress;
}

/**
 * Mark a quest as started and record today's learning activity.
 * @param {string} questId Stable quest identifier.
 * @param {Storage} [storage] localStorage-compatible adapter.
 * @returns {ReturnType<typeof loadProgress>} Updated progress.
 */
export function markQuestStarted(questId, storage = getDefaultStorage()) {
  if (typeof questId !== "string" || questId.trim() === "") {
    throw new TypeError("questId must be a non-empty string.");
  }

  return updateProgress(storage, (progress) => {
    if (!Object.hasOwn(progress.quests, questId)) {
      setQuest(progress.quests, questId, { status: "started", points: 0 });
    }
    recordActivity(progress);
  });
}

/**
 * Complete a quest, awarding its points only on the first completion.
 * @param {string} questId Stable quest identifier.
 * @param {number} points Non-negative integer XP reward.
 * @param {Storage} [storage] localStorage-compatible adapter.
 * @returns {ReturnType<typeof loadProgress>} Updated progress.
 */
export function markQuestCompleted(questId, points, storage = getDefaultStorage()) {
  if (typeof questId !== "string" || questId.trim() === "") {
    throw new TypeError("questId must be a non-empty string.");
  }
  if (!Number.isSafeInteger(points) || points < 0) {
    throw new RangeError("points must be a non-negative safe integer.");
  }

  return updateProgress(storage, (progress) => {
    const hasQuest = Object.hasOwn(progress.quests, questId);
    const quest = hasQuest ? progress.quests[questId] : undefined;
    if (!quest || quest.status !== "completed") {
      const totalXp = progress.xp + points;
      if (!Number.isSafeInteger(totalXp)) {
        throw new RangeError("Total XP must remain a non-negative safe integer.");
      }
      progress.xp = totalXp;
      setQuest(progress.quests, questId, { status: "completed", points });
    }
    recordActivity(progress);
  });
}

/**
 * Set the learner's current step index.
 * @param {number} stepIndex Zero-based step index.
 * @param {Storage} [storage] localStorage-compatible adapter.
 * @returns {ReturnType<typeof loadProgress>} Updated progress.
 */
export function setCurrentStepIndex(stepIndex, storage = getDefaultStorage()) {
  if (!Number.isSafeInteger(stepIndex) || stepIndex < 0) {
    throw new RangeError("stepIndex must be a non-negative safe integer.");
  }

  return updateProgress(storage, (progress) => {
    progress.currentStepIndex = stepIndex;
  });
}

/**
 * Summarize consecutive active days ending today or yesterday and the longest
 * consecutive run recorded in progress.
 * @param {Storage} [storage] localStorage-compatible adapter.
 * @returns {{currentStreak: number, longestStreak: number, lastActiveDate: string|null}}
 */
export function getStreakSummary(storage = getDefaultStorage()) {
  const activeDates = [...new Set(loadProgress(storage).streak.activeDates)].sort();
  if (activeDates.length === 0) {
    return { currentStreak: 0, longestStreak: 0, lastActiveDate: null };
  }

  const activeDateSet = new Set(activeDates);
  let longestStreak = 0;
  let runLength = 0;
  let previousDay = null;

  for (const date of activeDates) {
    const [year, month, day] = date.split("-").map(Number);
    const dayNumber = Date.UTC(year, month - 1, day) / 86_400_000;
    runLength = previousDay !== null && dayNumber === previousDay + 1 ? runLength + 1 : 1;
    longestStreak = Math.max(longestStreak, runLength);
    previousDay = dayNumber;
  }

  const today = getToday();
  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = `${yesterdayDate.getFullYear()}-${String(yesterdayDate.getMonth() + 1).padStart(2, "0")}-${String(yesterdayDate.getDate()).padStart(2, "0")}`;
  let currentStreak = 0;
  let cursor = activeDateSet.has(today) ? today : activeDateSet.has(yesterday) ? yesterday : null;

  while (cursor && activeDateSet.has(cursor)) {
    currentStreak += 1;
    const [year, month, day] = cursor.split("-").map(Number);
    const previousDate = new Date(year, month - 1, day - 1);
    cursor = `${previousDate.getFullYear()}-${String(previousDate.getMonth() + 1).padStart(2, "0")}-${String(previousDate.getDate()).padStart(2, "0")}`;
  }

  return {
    currentStreak,
    longestStreak,
    lastActiveDate: activeDates[activeDates.length - 1]
  };
}

/**
 * Clear saved learner progress and return a clean progress object.
 * @param {Storage} [storage] localStorage-compatible adapter.
 * @returns {ReturnType<typeof loadProgress>} Clean progress.
 * @throws {Error} If storage is unavailable.
 */
export function resetProgress(storage = getDefaultStorage()) {
  if (!storage) {
    throw new Error("Cannot reset progress because storage is unavailable.");
  }
  if (typeof storage.removeItem !== "function") {
    throw new TypeError("Storage adapter must provide removeItem().");
  }
  storage.removeItem(STORAGE_KEY);
  return createDefaultProgress();
}
