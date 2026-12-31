
const QUEST_STATES = {
  locked: {
    label: "Locked",
    symbol: "🔒",
    description: "Complete the prerequisites to unlock this quest."
  },
  available: {
    label: "Available",
    symbol: "○",
    description: "This quest is ready to start."
  },
  "in-progress": {
    label: "In Progress",
    symbol: "◷",
    description: "You have started this quest."
  },
  completed: {
    label: "Completed",
    symbol: "✓",
    description: "You have completed this quest."
  }
};

export function QuestCard(quest, state = "available", onOpen) {
  const safeState = Object.hasOwn(QUEST_STATES, state)
    ? state
    : "available";

  const card = document.createElement("article");
  card.className = `quest-card quest-card--${safeState}`;
  card.setAttribute(
    "aria-label",
    `${quest.title} — ${QUEST_STATES[safeState].label}`
  );

  const status = document.createElement("p");
  status.className = "quest-card__status";
  status.textContent = `${QUEST_STATES[safeState].symbol} ${QUEST_STATES[safeState].label}`;

  const title = document.createElement("h3");
  title.className = "quest-card__title";
  title.textContent = quest.title;

  const track = document.createElement("p");
  track.className = "quest-card__track";
  track.textContent = `Track: ${quest.track}`;

  const difficulty = document.createElement("span");
  difficulty.className = "quest-card__difficulty";
  difficulty.textContent = `Difficulty: ${quest.difficulty}`;

  const points = document.createElement("span");
  points.className = "quest-card__points";
  points.textContent = `${quest.points} XP`;

  const metadata = document.createElement("div");
  metadata.className = "quest-card__metadata";
  metadata.append(difficulty, points);

  if (quest.estimatedMinutes !== undefined) {
    const time = document.createElement("span");
    time.className = "quest-card__time";
    time.textContent = `Estimated time: ${quest.estimatedMinutes} min`;
    metadata.append(time);
  }

  const description = document.createElement("p");
  description.className = "quest-card__description";
  description.textContent = QUEST_STATES[safeState].description;

  card.append(status, title, track, metadata, description);

  if (typeof onOpen === "function") {
    const openButton = document.createElement("button");
    openButton.type = "button";
    openButton.className = "quest-card__open";
    openButton.dataset.questId = quest.id;
    const actionLabel = safeState === "completed" ? "Review quest" : "Open quest";
    openButton.textContent = actionLabel;
    openButton.setAttribute("aria-label", `${actionLabel}: ${quest.title}`);
    openButton.disabled = safeState === "locked";
    openButton.addEventListener("click", onOpen);
    card.append(openButton);
  }

  return card;
}
