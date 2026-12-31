
import { loadProgress } from "./progress.js";
import { QuestCard } from "./ui/quest-card.js";

function getQuestState(quest, progress) {
  const savedQuest = Object.hasOwn(progress.quests, quest.id)
    ? progress.quests[quest.id]
    : undefined;

  if (savedQuest?.status === "completed") {
    return "completed";
  }

  if (savedQuest?.status === "started") {
    return "in-progress";
  }

  const prerequisites = Array.isArray(quest.prerequisites)
    ? quest.prerequisites
    : [];

  const allPrerequisitesCompleted = prerequisites.every(
    (prerequisiteId) =>
      Object.hasOwn(progress.quests, prerequisiteId) &&
      progress.quests[prerequisiteId].status === "completed"
  );

  return allPrerequisitesCompleted ? "available" : "locked";
}

async function renderStarterQuests() {
  const container = document.getElementById("quest-list");
  if (!container) return;

  try {
    const response = await fetch("./generated/quests-index.json");

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    const quests = Array.isArray(data.quests) ? data.quests : [];
    const progress = loadProgress();

    if (quests.length === 0) {
      container.innerHTML =
        '<p class="muted">No quests indexed yet. Run <code>npm run build:index</code>.</p>';
      return;
    }

    container.replaceChildren(
      ...quests.map((quest) =>
        QuestCard(quest, getQuestState(quest, progress))
      )
    );
  } catch {
    container.innerHTML =
      '<p class="muted">Quest index not built yet. Run <code>npm run build:index</code> and <code>npm run serve</code>.</p>';
  }
}

renderStarterQuests();
