import { evaluateQuestChecks } from "../sim/quest-evaluator.js";

const RUNNER_STATES = {
  locked: { label: "Locked", symbol: "🔒" },
  available: { label: "Available", symbol: "○" },
  "in-progress": { label: "In Progress", symbol: "◷" },
  completed: { label: "Completed", symbol: "✓" }
};

function appendMetadataItem(list, label, value) {
  const item = document.createElement("div");
  const term = document.createElement("dt");
  const description = document.createElement("dd");
  term.textContent = label;
  description.textContent = value;
  item.append(term, description);
  list.append(item);
}

function renderRunnerStatus(badge, symbol, label, state) {
  const safeState = Object.hasOwn(RUNNER_STATES, state) ? state : "in-progress";
  const status = RUNNER_STATES[safeState];
  badge.className = `quest-runner__status quest-runner__status--${safeState}`;
  symbol.textContent = status.symbol;
  label.textContent = status.label;
}

export function createQuestRunner(quest, options = {}) {
  const {
    canRun = true,
    isCompleted = false,
    questState,
    historyStart = 0,
    idPrefix = "quest-runner",
    onCommand = () => {
      throw new Error("No command runner is available.");
    },
    onComplete = () => {},
    onClose
  } = options;
  const safeHistoryStart =
    Number.isSafeInteger(historyStart) && historyStart >= 0 ? historyStart : 0;
  const stepsList = Array.isArray(quest.steps) ? quest.steps : [];
  const checksList = Array.isArray(quest.checks) ? quest.checks : [];
  const titleId = `${idPrefix}-title`;
  const commandInputId = `${idPrefix}-command`;

  const root = document.createElement("section");
  root.className = "quest-runner";
  root.setAttribute("aria-labelledby", titleId);

  const header = document.createElement("div");
  header.className = "quest-runner__header";
  const statusBadge = document.createElement("p");
  statusBadge.className = "quest-runner__status";
  const statusSymbol = document.createElement("span");
  statusSymbol.setAttribute("aria-hidden", "true");
  const statusLabel = document.createElement("span");
  statusBadge.append(statusSymbol, statusLabel);
  const initialState =
    questState || (!canRun ? "locked" : isCompleted ? "completed" : "in-progress");
  renderRunnerStatus(statusBadge, statusSymbol, statusLabel, initialState);
  header.append(statusBadge);

  if (typeof onClose === "function") {
    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "quest-runner__close";
    closeButton.textContent = "Close";
    closeButton.setAttribute("aria-label", `Close quest: ${quest.title}`);
    closeButton.addEventListener("click", () => onClose());
    header.append(closeButton);
    root.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !event.defaultPrevented) {
        event.preventDefault();
        onClose();
      }
    });
  }

  const heading = document.createElement("h2");
  heading.id = titleId;
  heading.className = "quest-runner__title";
  heading.tabIndex = -1;
  heading.textContent = quest.title;

  const metadata = document.createElement("dl");
  metadata.className = "quest-runner__metadata";
  appendMetadataItem(metadata, "Track", quest.track);
  appendMetadataItem(metadata, "Difficulty", quest.difficulty);
  appendMetadataItem(metadata, "Points", `${quest.points} XP`);
  if (quest.estimatedMinutes !== undefined) {
    appendMetadataItem(metadata, "Estimated time", `${quest.estimatedMinutes} minutes`);
  }
  appendMetadataItem(
    metadata,
    "Prerequisites",
    Array.isArray(quest.prerequisites) && quest.prerequisites.length
      ? quest.prerequisites.join(", ")
      : "None"
  );

  const objectiveSection = document.createElement("section");
  objectiveSection.className = "quest-runner__section";
  const objectiveHeading = document.createElement("h3");
  objectiveHeading.textContent = "Objective";
  const objective = document.createElement("p");
  objective.textContent = quest.objective || stepsList[0]?.instruction || quest.title;
  objectiveSection.append(objectiveHeading, objective);

  const stepsSection = document.createElement("section");
  stepsSection.className = "quest-runner__section";
  const stepsHeading = document.createElement("h3");
  stepsHeading.textContent = "Steps";
  const steps = document.createElement("ol");
  steps.className = "quest-runner__steps";

  const commandInput = document.createElement("input");
  commandInput.id = commandInputId;
  commandInput.name = "command";
  commandInput.type = "text";
  commandInput.autocomplete = "off";
  commandInput.disabled = !canRun;

  for (const [index, step] of stepsList.entries()) {
    const item = document.createElement("li");
    const instruction = document.createElement("h4");
    instruction.textContent = step.instruction;
    item.append(instruction);

    if (step.explain) {
      const explanation = document.createElement("p");
      explanation.textContent = step.explain;
      item.append(explanation);
    }

    if (step.command) {
      const command = document.createElement("code");
      command.className = "quest-runner__command";
      command.textContent = step.command;
      const actions = document.createElement("div");
      actions.className = "quest-runner__command-actions";

      const insertButton = document.createElement("button");
      insertButton.type = "button";
      insertButton.textContent = "Insert";
      insertButton.disabled = !canRun;
      insertButton.setAttribute("aria-label", `Insert command for step ${index + 1}`);
      insertButton.addEventListener("click", () => {
        if (commandInput.disabled) return;
        commandInput.value = step.command;
        commandInput.focus();
      });

      const copyButton = document.createElement("button");
      copyButton.type = "button";
      copyButton.textContent = "Copy";
      copyButton.setAttribute("aria-label", `Copy command for step ${index + 1}`);
      copyButton.addEventListener("click", async () => {
        try {
          if (!globalThis.navigator?.clipboard?.writeText) {
            throw new Error("Clipboard access is unavailable in this browser.");
          }
          await globalThis.navigator.clipboard.writeText(step.command);
          announce(`Command copied for step ${index + 1}.`);
        } catch (error) {
          announce(`Could not copy command: ${error.message}`);
        }
      });

      actions.append(insertButton, copyButton);
      const commandBlock = document.createElement("div");
      commandBlock.className = "quest-runner__command-block";
      commandBlock.append(command, actions);
      item.append(commandBlock);
    }
    steps.append(item);
  }
  stepsSection.append(stepsHeading, steps);

  const checksSection = document.createElement("section");
  checksSection.className = "quest-runner__section";
  const checksHeading = document.createElement("h3");
  checksHeading.textContent = "Quest checks";
  const checksSummary = document.createElement("p");
  checksSummary.className = "quest-runner__checks-summary";
  const checks = document.createElement("ul");
  checks.className = "quest-runner__checks";
  checks.setAttribute("aria-label", "Quest check results");
  const checkEntries = checksList.map((check) => {
    const item = document.createElement("li");
    const badge = document.createElement("span");
    badge.className = "quest-runner__check-status quest-runner__check-status--pending";
    const symbol = document.createElement("span");
    symbol.setAttribute("aria-hidden", "true");
    symbol.textContent = "○";
    const label = document.createElement("span");
    label.textContent = "Pending";
    const description = document.createElement("span");
    description.className = "quest-runner__check-description";
    description.textContent = describeCheck(check);
    badge.append(symbol, label);
    item.append(badge, description);
    checks.append(item);
    return { badge, symbol, label };
  });
  if (checksList.length === 0) {
    const emptyChecks = document.createElement("li");
    emptyChecks.textContent = "No checks are defined for this quest.";
    checks.append(emptyChecks);
  }
  checksSection.append(checksHeading, checksSummary, checks);

  const commandSection = document.createElement("section");
  commandSection.className = "quest-runner__section";
  const commandHeading = document.createElement("h3");
  commandHeading.textContent = "Try a command";
  const form = document.createElement("form");
  form.className = "quest-runner__command-form";
  const commandLabel = document.createElement("label");
  commandLabel.htmlFor = commandInputId;
  commandLabel.textContent = "Simulator command";
  const runButton = document.createElement("button");
  runButton.type = "submit";
  runButton.textContent = "Run command";
  runButton.disabled = !canRun;
  form.append(commandLabel, commandInput, runButton);
  const output = document.createElement("pre");
  output.className = "quest-runner__output";
  output.setAttribute("aria-label", "Simulator output");
  const announcement = document.createElement("p");
  announcement.className = "quest-runner__announcement";
  announcement.setAttribute("role", "status");
  announcement.setAttribute("aria-live", "polite");
  commandSection.append(commandHeading, form, output, announcement);
  if (isCompleted) {
    announcement.textContent = "This quest is already completed.";
  } else if (!canRun) {
    announcement.textContent = "Complete the prerequisites before starting this quest.";
  }

  let completed = isCompleted;

  function announce(message) {
    announcement.textContent = message;
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!canRun) return;
    const command = commandInput.value.trim();
    if (!command) {
      announce("Enter a command to run in the simulator.");
      commandInput.focus();
      return;
    }

    let result;
    try {
      result = onCommand(command);
    } catch (error) {
      announce(`Could not run command: ${error.message}`);
      return;
    }
    output.textContent = [result.output, result.explanation].filter(Boolean).join("\n");
    commandInput.value = "";
    updateState(result.state, { allowCompletion: true });
    if (!result.ok) {
      announce(`Command failed: ${result.output || result.explanation}`);
    }
  });

  function updateState(state, { allowCompletion = false } = {}) {
    const stateForChecks = {
      ...(state && typeof state === "object" ? state : {}),
      history: Array.isArray(state?.history)
        ? state.history.slice(safeHistoryStart)
        : []
    };
    const result = evaluateQuestChecks(stateForChecks, quest);
    result.results.forEach((checkResult, index) => {
      const entry = checkEntries[index];
      if (!entry) return;
      const passed = checkResult.passed;
      entry.badge.className =
        `quest-runner__check-status quest-runner__check-status--${passed ? "passed" : "pending"}`;
      entry.symbol.textContent = passed ? "✓" : "○";
      entry.label.textContent = passed ? "Passed" : "Pending";
    });

    const passedCount = result.results.filter((check) => check.passed).length;
    checksSummary.textContent = `${passedCount} of ${result.results.length} checks passed.`;

    if (result.passed && canRun && !completed && allowCompletion) {
      try {
        const progress = onComplete(quest);
        completed = true;
        renderRunnerStatus(statusBadge, statusSymbol, statusLabel, "completed");
        const xpText =
          progress && Number.isSafeInteger(progress.xp) ? ` Total XP: ${progress.xp}.` : "";
        announce(`Quest completed.${xpText}`);
      } catch (error) {
        announce(`All checks pass, but progress could not be saved: ${error.message}`);
      }
    } else if (!result.passed && canRun && !completed) {
      announce(`${passedCount} of ${result.results.length} checks passed.`);
    }
  }

  root.append(header, heading, metadata, objectiveSection, stepsSection, checksSection, commandSection);

  return {
    element: root,
    focus: () => heading.focus(),
    setAnnouncement: announce,
    updateState
  };
}

export function describeCheck(check) {
  if (!check || typeof check !== "object") {
    return "Invalid check";
  }

  switch (check.type) {
    case "command-matches":
      return `Run a command matching ${check.pattern || "the required pattern"}.`;
    case "branch-exists":
      return `Create the '${check.branch || "required"}' branch.`;
    case "commit-count":
      return `Create at least ${check.min || 1} commit(s).`;
    case "head-at":
      return `Switch to the '${check.branch || "required"}' branch.`;
    case "clean-working-tree":
      return "Leave no staged, unstaged, or untracked changes.";
    case "file-staged":
      return `Stage '${check.path || "the required file"}'.`;
    case "remote-exists":
      return `Configure the '${check.remote || "required"}' remote.`;
    default:
      return `Complete the '${check.type || "unknown"}' check.`;
  }
}
