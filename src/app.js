import { QuestCard } from "./ui/quest-card.js";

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

    if (quests.length === 0) {
      container.innerHTML = `<p class="muted">No quests indexed yet. Run <code>npm run build:index</code>.</p>`;
      return;
    }

    container.replaceChildren(
      ...quests.map((quest) => {
        const state = quest.state ?? "available";
        return QuestCard(quest, state);
      })
    );
  } catch {
    container.innerHTML = `<p class="muted">Quest index not built yet. Run <code>npm run build:index</code> and <code>npm run serve</code>.</p>`;
  }
}

renderStarterQuests();
