/**
 * Pure ES module deterministic quest check evaluator for OpenTrail.
 * Zero DOM and zero Node/OS dependencies so it runs identically in
 * browser sandboxes and Node.js tests.
 */

import { getRepoDiffSummary } from "./git-engine.js";

/**
 * Returns a safe, normalized state object for `getRepoDiffSummary`.
 * @param {Record<string, any> | null | undefined} state
 */
function normalizeState(state) {
  return {
    initialized: Boolean(state?.initialized),
    workingTree: state?.workingTree && typeof state.workingTree === "object" ? state.workingTree : {},
    index: state?.index && typeof state.index === "object" ? state.index : {},
    commits: state?.commits && typeof state.commits === "object" ? state.commits : {},
    branches: state?.branches && typeof state.branches === "object" ? state.branches : {},
    head: state?.head && typeof state.head === "object" ? state.head : { type: "branch", ref: "main" }
  };
}

/**
 * Evaluates a single quest check against the simulator state.
 * @param {Record<string, any> | null | undefined} state
 * @param {Record<string, any> | null | undefined} check
 * @returns {{ type: string, passed: boolean, message: string }}
 */
function evaluateSingleCheck(state, check) {
  if (!check || typeof check !== "object" || typeof check.type !== "string") {
    return {
      type: "unknown",
      passed: false,
      message: "Invalid check definition."
    };
  }

  const { type } = check;

  switch (type) {
    case "command-matches": {
      if (typeof check.pattern !== "string" || check.pattern.length === 0) {
        return {
          type,
          passed: false,
          message: "Missing or invalid command pattern."
        };
      }

      let regex;
      try {
        regex = new RegExp(check.pattern);
      } catch {
        return {
          type,
          passed: false,
          message: `Invalid regex pattern: ${check.pattern}`
        };
      }

      const history = Array.isArray(state?.history) ? state.history : [];
      const matched = history.some((cmd) => typeof cmd === "string" && regex.test(cmd));
      return {
        type,
        passed: matched,
        message: matched
          ? `Matched command pattern '${check.pattern}'.`
          : `No command matched pattern '${check.pattern}'.`
      };
    }

    case "branch-exists": {
      if (typeof check.branch !== "string" || check.branch.length === 0) {
        return { type, passed: false, message: "Missing target branch name." };
      }
      const branches = state?.branches && typeof state.branches === "object" ? state.branches : {};
      const exists = Object.hasOwn(branches, check.branch);
      return {
        type,
        passed: exists,
        message: exists
          ? `Branch '${check.branch}' exists.`
          : `Branch '${check.branch}' does not exist yet.`
      };
    }

    case "commit-count": {
      const min =
        typeof check.min === "number" && Number.isFinite(check.min) ? check.min : 1;
      const commits = state?.commits && typeof state.commits === "object" ? state.commits : {};
      const count = Object.keys(commits).length;
      const passed = count >= min;
      return {
        type,
        passed,
        message: passed
          ? `Found ${count} commit(s) (minimum ${min}).`
          : `Expected at least ${min} commit(s), found ${count}.`
      };
    }

    case "head-at": {
      if (typeof check.branch !== "string" || check.branch.length === 0) {
        return { type, passed: false, message: "Missing expected HEAD branch." };
      }
      const head = state?.head;
      const passed = Boolean(head && head.type === "branch" && head.ref === check.branch);
      return {
        type,
        passed,
        message: passed
          ? `HEAD is on branch '${check.branch}'.`
          : `Expected HEAD to be on branch '${check.branch}'.`
      };
    }

    case "clean-working-tree": {
      const { staged, unstaged, untracked } = getRepoDiffSummary(normalizeState(state));
      const passed = staged.length === 0 && unstaged.length === 0 && untracked.length === 0;
      return {
        type,
        passed,
        message: passed
          ? "Working tree is clean."
          : `Working tree has pending changes (${staged.length} staged, ${unstaged.length} unstaged, ${untracked.length} untracked).`
      };
    }

    case "file-staged": {
      if (typeof check.path !== "string" || check.path.length === 0) {
        return { type, passed: false, message: "Missing target file path." };
      }
      const passed = getRepoDiffSummary(normalizeState(state)).staged.some(
        (entry) => entry.path === check.path
      );
      return {
        type,
        passed,
        message: passed
          ? `File '${check.path}' is staged.`
          : `File '${check.path}' is not staged yet.`
      };
    }

    case "remote-exists": {
      if (typeof check.remote !== "string" || check.remote.length === 0) {
        return { type, passed: false, message: "Missing target remote name." };
      }
      const remotes = state?.remotes && typeof state.remotes === "object" ? state.remotes : {};
      const passed = Object.hasOwn(remotes, check.remote);
      return {
        type,
        passed,
        message: passed
          ? `Remote '${check.remote}' is configured.`
          : `Remote '${check.remote}' does not exist yet.`
      };
    }

    default:
      return {
        type,
        passed: false,
        message: `Unsupported check type: '${type}'.`
      };
  }
}

/**
 * Evaluates all checks for a quest deterministically against a simulator state.
 * @param {Record<string, any> | null | undefined} state
 * @param {{ checks?: Array<Record<string, any>> } | null | undefined} quest
 * @returns {{ passed: boolean, results: Array<{ type: string, passed: boolean, message: string }> }}
 */
export function evaluateQuestChecks(state, quest) {
  const checks = Array.isArray(quest?.checks) ? quest.checks : [];
  if (checks.length === 0) {
    return { passed: false, results: [] };
  }

  const results = checks.map((check) => evaluateSingleCheck(state, check));
  return {
    passed: results.every((result) => result.passed),
    results
  };
}
