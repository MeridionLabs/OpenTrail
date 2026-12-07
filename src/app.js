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
        const card = document.createElement("article");
        card.className = "quest-card";

        const meta = document.createElement("div");
        meta.className = "quest-meta";
        meta.textContent = `${quest.track} • ${quest.difficulty} • ${quest.points} XP`;

        const heading = document.createElement("h3");
        heading.textContent = quest.title;

        const idNote = document.createElement("p");
        idNote.className = "muted";
        idNote.textContent = `Quest ID: ${quest.id}`;

        card.append(meta, heading, idNote);
        return card;
      })
    );
  } catch {
    container.innerHTML = `<p class="muted">Quest index not built yet. Run <code>npm run build:index</code> and <code>npm run serve</code>.</p>`;
  }
}

renderStarterQuests();
