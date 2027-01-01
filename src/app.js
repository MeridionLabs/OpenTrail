
import {
  loadProgress,
  markQuestCompleted,
  markQuestStarted
} from "./progress.js";
import { createRepoState, dispatchCommand } from "./sim/git-engine.js";
import { QuestCard } from "./ui/quest-card.js";
import { createQuestRunner } from "./ui/quest-runner.js";
import { createCommitGraph } from "./ui/commit-graph.js";
import { createTerminal } from "./ui/terminal.js";

let quests = [];
let simulatorState = createRepoState();
let activeQuestId = null;
let activeQuestRunner = null;
let terminal = null;

function renderCommitGraph() {
  const container = document.getElementById("commit-graph-container");
  if (!container) return;
  container.replaceChildren(createCommitGraph(simulatorState));
}

function handleSimulatorStateChange(nextState) {
  simulatorState = nextState;
  renderCommitGraph();
  if (activeQuestRunner) {
    activeQuestRunner.updateState(simulatorState);
  }
}

function mountWorkspace() {
  const terminalContainer = document.getElementById("terminal-container");
  if (terminalContainer) {
    terminal = createTerminal({
      initialState: simulatorState,
      onStateChange: handleSimulatorStateChange
    });
    terminalContainer.replaceChildren(terminal.element);
  }
  renderCommitGraph();
}

function getQuestState(quest, progress = loadProgress()) {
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

function renderQuestCards(container = document.getElementById("quest-list")) {
  if (!container) return;
  const progress = loadProgress();
  container.replaceChildren(
    ...quests.map((quest) =>
      QuestCard(quest, getQuestState(quest, progress), () => openQuest(quest))
    )
  );
}

function closeQuestRunner() {
  const runnerContainer = document.getElementById("quest-runner");
  if (!runnerContainer) return;

  const questIdToFocus = activeQuestId;
  activeQuestId = null;
  activeQuestRunner = null;
  runnerContainer.replaceChildren();
  runnerContainer.hidden = true;
  if (questIdToFocus) {
    const buttons = document.querySelectorAll(".quest-card__open");
    for (const button of buttons) {
      if (button.dataset.questId === questIdToFocus) {
        button.focus();
        break;
      }
    }
  }
}

function openQuest(quest) {
  const runnerContainer = document.getElementById("quest-runner");
  if (!runnerContainer) return;

  activeQuestId = quest.id;
  const historyStart = simulatorState.history.length;
  const state = getQuestState(quest);
  let startError = "";
  if (state !== "locked" && state !== "completed") {
    try {
      markQuestStarted(quest.id);
    } catch (error) {
      startError = error.message;
    }
  }

  const runner = createQuestRunner(quest, {
    canRun: state !== "locked" && state !== "completed",
    isCompleted: state === "completed",
    questState: state === "available" && !startError ? "in-progress" : state,
    historyStart,
    onCommand(command) {
      const result = dispatchCommand(simulatorState, command);
      simulatorState = result.state;
      terminal?.setState(simulatorState);
      renderCommitGraph();
      return result;
    },
    onComplete(completedQuest) {
      const progress = markQuestCompleted(completedQuest.id, completedQuest.points);
      renderQuestCards();
      return progress;
    },
    onClose: closeQuestRunner
  });
  activeQuestRunner = runner;
  runnerContainer.replaceChildren(runner.element);
  runnerContainer.hidden = false;
  runner.updateState(simulatorState);
  if (startError) {
    runner.setAnnouncement(`Could not save quest progress: ${startError}`);
  }
  runner.focus();
  renderQuestCards();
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
    quests = Array.isArray(data.quests) ? data.quests : [];

    if (quests.length === 0) {
      container.innerHTML =
        '<p class="muted">No quests indexed yet. Run <code>npm run build:index</code>.</p>';
      return;
    }

    renderQuestCards(container);
  } catch {
    container.innerHTML =
      '<p class="muted">Quest index not built yet. Run <code>npm run build:index</code> and <code>npm run serve</code>.</p>';
  }
}

renderStarterQuests();
mountWorkspace();
