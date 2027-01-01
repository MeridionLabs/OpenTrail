import { cloneRepoState, createRepoState, dispatchCommand } from "../sim/git-engine.js";

function clearAndAppend(parent, ...nodes) {
  if (typeof parent.replaceChildren === "function") {
    parent.replaceChildren(...nodes);
    return;
  }
  parent.children = [...nodes];
}

function createWelcomeMessage(text) {
  const message = document.createElement("p");
  message.className = "terminal__welcome";
  message.textContent = text;
  return message;
}

function createTranscriptEntry(command, result) {
  const entry = document.createElement("div");
  entry.className = result.ok
    ? "terminal__entry terminal__entry--ok"
    : "terminal__entry terminal__entry--error";
  entry.dataset.status = result.ok ? "ok" : "error";

  const commandLine = document.createElement("div");
  commandLine.className = "terminal__command-line";

  const badge = document.createElement("span");
  badge.className = result.ok
    ? "terminal__badge terminal__badge--ok"
    : "terminal__badge terminal__badge--error";

  const icon = document.createElement("span");
  icon.setAttribute("aria-hidden", "true");
  icon.textContent = result.ok ? "✓" : "✕";

  const badgeLabel = document.createElement("span");
  badgeLabel.textContent = result.ok ? "OK" : "Error";
  badge.append(icon, badgeLabel);

  const prompt = document.createElement("span");
  prompt.className = "terminal__entry-prompt";
  prompt.setAttribute("aria-hidden", "true");
  prompt.textContent = "git>";

  const commandCode = document.createElement("code");
  commandCode.className = "terminal__entry-command";
  commandCode.textContent = command;

  commandLine.append(badge, prompt, commandCode);
  entry.append(commandLine);

  if (typeof result.output === "string" && result.output.length > 0) {
    const output = document.createElement("pre");
    output.className = "terminal__output";
    const outputCode = document.createElement("code");
    outputCode.textContent = result.output;
    output.append(outputCode);
    entry.append(output);
  }

  if (typeof result.explanation === "string" && result.explanation.trim().length > 0) {
    const callout = document.createElement("div");
    callout.className = result.ok
      ? "terminal__explanation terminal__explanation--ok"
      : "terminal__explanation terminal__explanation--error";

    const calloutLabel = document.createElement("span");
    calloutLabel.className = "terminal__explanation-label";
    calloutLabel.textContent = result.ok ? "Note:" : "Why it failed:";

    const calloutText = document.createElement("p");
    calloutText.className = "terminal__explanation-text";
    calloutText.textContent = result.explanation;

    callout.append(calloutLabel, calloutText);
    entry.append(callout);
  }

  return entry;
}

export function createTerminal(options = {}) {
  const {
    idPrefix = "terminal",
    onStateChange,
    dispatch = dispatchCommand,
    createInitialState = createRepoState
  } = options;

  let state = cloneRepoState(
    options.initialState !== undefined ? options.initialState : createInitialState()
  );
  let commandHistory = [];
  let historyCursor = 0;
  let draftInput = "";
  let hasEntries = false;

  const titleId = `${idPrefix}-title`;
  const inputId = `${idPrefix}-input`;
  const hintId = `${idPrefix}-hint`;

  const root = document.createElement("section");
  root.className = "terminal";
  root.setAttribute("aria-labelledby", titleId);

  const header = document.createElement("div");
  header.className = "terminal__header";

  const headingGroup = document.createElement("div");
  headingGroup.className = "terminal__heading-group";

  const title = document.createElement("h3");
  title.id = titleId;
  title.className = "terminal__title";
  title.textContent = "Git Sandbox Terminal";

  const hint = document.createElement("p");
  hint.id = hintId;
  hint.className = "terminal__hint";
  const hintPrefix = document.createTextNode ? document.createTextNode("Type ") : "Type ";
  const helpCode = document.createElement("code");
  helpCode.textContent = "help";
  const hintSuffix = document.createTextNode
    ? document.createTextNode(" to list commands, or use ↑ / ↓ for history.")
    : " to list commands, or use ↑ / ↓ for history.";
  hint.append(hintPrefix, helpCode, hintSuffix);

  headingGroup.append(title, hint);

  const actions = document.createElement("div");
  actions.className = "terminal__actions";

  const resetButton = document.createElement("button");
  resetButton.type = "button";
  resetButton.className = "terminal__reset";
  resetButton.textContent = "Reset Sandbox";
  resetButton.setAttribute("aria-label", "Reset Git sandbox to a clean initial state");
  actions.append(resetButton);

  header.append(headingGroup, actions);

  const transcript = document.createElement("div");
  transcript.className = "terminal__transcript";
  transcript.setAttribute("role", "log");
  transcript.setAttribute("aria-label", "Terminal command output");
  transcript.setAttribute("aria-live", "polite");
  transcript.setAttribute("aria-relevant", "additions text");
  transcript.tabIndex = 0;
  clearAndAppend(
    transcript,
    createWelcomeMessage("Ready. Try running git init, touch README.md, git status, or help.")
  );

  const form = document.createElement("form");
  form.className = "terminal__form";
  form.setAttribute("novalidate", "");

  const label = document.createElement("label");
  label.className = "terminal__label";
  label.htmlFor = inputId;
  label.setAttribute("for", inputId);
  label.textContent = "Git command";

  const inputRow = document.createElement("div");
  inputRow.className = "terminal__input-row";

  const promptSpan = document.createElement("span");
  promptSpan.className = "terminal__prompt";
  promptSpan.setAttribute("aria-hidden", "true");
  promptSpan.textContent = "git>";

  const input = document.createElement("input");
  input.id = inputId;
  input.className = "terminal__input";
  input.type = "text";
  input.name = "command";
  input.autocomplete = "off";
  input.setAttribute("autocapitalize", "off");
  input.setAttribute("spellcheck", "false");
  input.setAttribute("placeholder", "git init");
  input.setAttribute("aria-describedby", hintId);

  const submitButton = document.createElement("button");
  submitButton.type = "submit";
  submitButton.className = "terminal__submit";
  submitButton.textContent = "Run";

  inputRow.append(promptSpan, input, submitButton);
  form.append(label, inputRow);

  const statusElement = document.createElement("p");
  statusElement.className = "terminal__status";
  statusElement.setAttribute("role", "status");
  statusElement.setAttribute("aria-live", "polite");

  root.append(header, transcript, form, statusElement);

  function emitStateChange(meta = {}) {
    const snapshot = cloneRepoState(state);
    if (typeof onStateChange === "function") {
      onStateChange(snapshot, meta);
    }
    if (typeof root.dispatchEvent === "function" && typeof globalThis.CustomEvent === "function") {
      root.dispatchEvent(
        new globalThis.CustomEvent("opentrail:state-change", {
          bubbles: true,
          detail: { state: snapshot, ...meta }
        })
      );
    }
  }

  function moveCaretToEnd() {
    if (typeof input.setSelectionRange === "function") {
      const end = input.value.length;
      input.setSelectionRange(end, end);
    }
  }

  function scrollTranscriptToBottom() {
    if (typeof transcript.scrollHeight === "number") {
      transcript.scrollTop = transcript.scrollHeight;
    }
  }

  function clearTranscript(message = "Transcript cleared. Type help to see supported commands.") {
    hasEntries = false;
    clearAndAppend(transcript, createWelcomeMessage(message));
  }

  function runCommand(rawInput) {
    const trimmed = typeof rawInput === "string" ? rawInput.trim() : "";
    if (!trimmed) {
      statusElement.textContent = "Enter a command to run (for example: git init or help).";
      if (typeof input.focus === "function") {
        input.focus();
      }
      return null;
    }

    commandHistory.push(trimmed);
    historyCursor = commandHistory.length;
    draftInput = "";
    input.value = "";

    let result;
    try {
      result = dispatch(state, trimmed);
    } catch (error) {
      result = {
        state: cloneRepoState(state),
        ok: false,
        output: error?.message || "Unexpected simulator error.",
        explanation: "The simulator encountered an error running that command.",
        changed: false
      };
    }

    const nextState = cloneRepoState(result?.state || state);
    state = nextState;

    const firstToken = trimmed.split(/\s+/)[0];
    if (firstToken === "clear" && result.ok) {
      clearTranscript("Transcript cleared. Type help to list supported commands.");
      statusElement.textContent = `OK: ${result.explanation || "Cleared the terminal output view."}`;
      emitStateChange({ reason: "command", command: trimmed, result });
      return result;
    }

    const entry = createTranscriptEntry(trimmed, result);
    if (!hasEntries) {
      hasEntries = true;
      clearAndAppend(transcript, entry);
    } else {
      transcript.append(entry);
    }
    statusElement.textContent = "";
    scrollTranscriptToBottom();
    emitStateChange({ reason: "command", command: trimmed, result });
    return result;
  }

  function reset() {
    state = cloneRepoState(createInitialState());
    commandHistory = [];
    historyCursor = 0;
    draftInput = "";
    input.value = "";
    clearTranscript("Sandbox reset. Try running git init, touch README.md, git status, or help.");
    statusElement.textContent = "Sandbox reset. Repository returned to its initial empty state.";
    emitStateChange({ reason: "reset" });
    if (typeof input.focus === "function") {
      input.focus();
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault?.();
    runCommand(input.value);
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "ArrowUp") {
      if (commandHistory.length === 0) return;
      event.preventDefault?.();
      if (historyCursor === commandHistory.length) {
        draftInput = input.value;
      }
      historyCursor = Math.max(0, historyCursor - 1);
      input.value = commandHistory[historyCursor];
      moveCaretToEnd();
    } else if (event.key === "ArrowDown") {
      if (historyCursor >= commandHistory.length) return;
      event.preventDefault?.();
      historyCursor += 1;
      input.value =
        historyCursor === commandHistory.length ? draftInput : commandHistory[historyCursor];
      moveCaretToEnd();
    }
  });

  resetButton.addEventListener("click", () => reset());

  return {
    element: root,
    input,
    transcript,
    statusElement,
    resetButton,
    submitButton,
    runCommand,
    clearTranscript,
    reset,
    getState: () => cloneRepoState(state),
    setState(nextState) {
      state = cloneRepoState(nextState);
    },
    getHistory: () => [...commandHistory],
    focus: () => input.focus?.()
  };
}
