import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const VALID_TRACKS = new Set(["git-basics", "github-flow", "algo-card", "design-case"]);
const VALID_DIFFICULTIES = new Set(["easy", "medium", "hard"]);
const VALID_CHECK_TYPES = new Set([
  "command-matches",
  "branch-exists",
  "commit-count",
  "head-at",
  "clean-working-tree",
  "file-staged",
  "remote-exists"
]);

const VALID_QUEST_PROPERTIES = new Set([
  "id",
  "track",
  "title",
  "difficulty",
  "points",
  "prerequisites",
  "estimatedMinutes",
  "steps",
  "checks",
  "author"
]);
const VALID_STEP_PROPERTIES = new Set(["instruction", "command", "explain"]);

const ALLOWED_GIT_SUBCOMMANDS = new Set([
  "init",
  "status",
  "log",
  "add",
  "commit",
  "branch",
  "checkout",
  "switch",
  "merge",
  "rebase",
  "stash",
  "remote",
  "reset",
  "diff",
  "revert",
  "cherry-pick",
  "tag"
]);

const ALLOWED_SANDBOX_HELPERS = new Set(["touch", "echo", "ls", "clear", "help"]);

/**
 * Checks whether a quest step command belongs to the simulator allowlist.
 * @param {string} command
 * @returns {boolean}
 */
export function isAllowlistedCommand(command) {
  const trimmed = command.trim();
  if (!trimmed) return false;
  const parts = trimmed.split(/\s+/);
  if (parts[0] === "git") {
    return parts.length >= 2 && ALLOWED_GIT_SUBCOMMANDS.has(parts[1]);
  }
  return ALLOWED_SANDBOX_HELPERS.has(parts[0]);
}

function listFilesRecursive(dir, ext) {
  if (!fs.existsSync(dir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(fullPath, ext));
    } else if (entry.isFile() && entry.name.endsWith(ext) && !entry.name.startsWith("_")) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function readJsonSafe(filePath, errors) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    errors.push(`${filePath}: invalid JSON (${err.message})`);
    return null;
  }
}

function validateQuests(rootDir, errors) {
  const questsDir = path.join(rootDir, "content", "quests");
  const files = listFilesRecursive(questsDir, ".json");
  const seenIds = new Set();

  for (const filePath of files) {
    const relPath = path.relative(rootDir, filePath);
    const data = readJsonSafe(filePath, errors);
    if (!data) continue;

    for (const key of Object.keys(data)) {
      if (!VALID_QUEST_PROPERTIES.has(key)) {
        errors.push(`${relPath}: unexpected quest property "${key}"`);
      }
    }

    const baseName = path.basename(filePath, ".json");
    const folderTrack = path.basename(path.dirname(filePath));

    if (typeof data.id !== "string" || !/^(git-basics|github-flow|algo-card|design-case)-\d{3}$/.test(data.id)) {
      errors.push(`${relPath}: invalid or missing quest id`);
    } else {
      if (data.id !== baseName) {
        errors.push(`${relPath}: quest id "${data.id}" must match filename "${baseName}.json"`);
      }
      if (seenIds.has(data.id)) {
        errors.push(`${relPath}: duplicate quest id "${data.id}"`);
      }
      seenIds.add(data.id);
    }

    if (!VALID_TRACKS.has(data.track)) {
      errors.push(`${relPath}: invalid track "${data.track}"`);
    } else if (data.track !== folderTrack) {
      errors.push(`${relPath}: track "${data.track}" must match folder "${folderTrack}"`);
    }

    if (typeof data.title !== "string" || data.title.trim().length < 5) {
      errors.push(`${relPath}: title must be at least 5 characters`);
    }

    if (!VALID_DIFFICULTIES.has(data.difficulty)) {
      errors.push(`${relPath}: invalid difficulty "${data.difficulty}"`);
    }

    if (!Number.isInteger(data.points) || data.points < 5 || data.points > 50) {
      errors.push(`${relPath}: points must be an integer between 5 and 50`);
    }

    if (!Array.isArray(data.steps) || data.steps.length === 0) {
      errors.push(`${relPath}: steps must be a non-empty array`);
    } else {
      data.steps.forEach((step, idx) => {
        if (step !== null && typeof step === "object" && !Array.isArray(step)) {
          for (const key of Object.keys(step)) {
            if (!VALID_STEP_PROPERTIES.has(key)) {
              errors.push(`${relPath}: steps[${idx}] has unexpected property "${key}"`);
            }
          }
        }
        if (typeof step?.instruction !== "string" || step.instruction.trim().length < 8) {
          errors.push(`${relPath}: steps[${idx}].instruction must be at least 8 characters`);
        }
        if (typeof step?.explain !== "string" || step.explain.trim().length < 8) {
          errors.push(`${relPath}: steps[${idx}].explain must be at least 8 characters`);
        }
        if (step?.command !== undefined) {
          if (typeof step.command !== "string" || !isAllowlistedCommand(step.command)) {
            errors.push(`${relPath}: steps[${idx}].command "${step?.command}" is not allowlisted`);
          }
        }
      });
    }

    if (!Array.isArray(data.checks) || data.checks.length === 0) {
      errors.push(`${relPath}: checks must be a non-empty array`);
    } else {
      data.checks.forEach((check, idx) => {
        if (!VALID_CHECK_TYPES.has(check?.type)) {
          errors.push(`${relPath}: checks[${idx}].type "${check?.type}" is not supported`);
        }
        if (check?.type === "command-matches") {
          if (typeof check.pattern !== "string" || check.pattern.trim().length === 0) {
            errors.push(`${relPath}: checks[${idx}].pattern must be a valid, non-empty RegExp`);
          } else {
            try {
              new RegExp(check.pattern);
            } catch (err) {
              errors.push(`${relPath}: checks[${idx}].pattern is not a valid RegExp (${err.message})`);
            }
          }
        }
      });
    }

    if (typeof data.author !== "string" || data.author.trim().length === 0) {
      errors.push(`${relPath}: author is required`);
    }
  }

  return files.length;
}

function validateSimpleCollection(rootDir, subdir, idField, requiredFields, errors) {
  const dir = path.join(rootDir, "content", subdir);
  const files = listFilesRecursive(dir, ".json");
  const seen = new Set();

  for (const filePath of files) {
    const relPath = path.relative(rootDir, filePath);
    const data = readJsonSafe(filePath, errors);
    if (!data) continue;

    const baseName = path.basename(filePath, ".json");
    for (const field of requiredFields) {
      if (typeof data[field] !== "string" || data[field].trim().length === 0) {
        errors.push(`${relPath}: missing required string field "${field}"`);
      }
    }

    const key = data[idField];
    if (typeof key === "string") {
      if (key !== baseName) {
        errors.push(`${relPath}: ${idField} "${key}" must match filename "${baseName}.json"`);
      }
      if (seen.has(key)) {
        errors.push(`${relPath}: duplicate ${idField} "${key}"`);
      }
      seen.add(key);
    }
    if (subdir === "badges") {
      if (typeof data.id === "string" && !/^[a-z0-9-]+$/.test(data.id)) {
        errors.push(`${relPath}: id must match the pattern ^[a-z0-9-]+$`);
      }
      if (typeof data.category === "string" && !["local", "verified"].includes(data.category)) {
        errors.push(`${relPath}: category must be "local" or "verified"`);
      }
      if (typeof data.name === "string") {
        const nameLength = Array.from(data.name).length;
        if (nameLength < 2 || nameLength > 50) {
          errors.push(`${relPath}: name must be between 2 and 50 characters`);
        }
      }
      if (typeof data.description === "string" && Array.from(data.description).length < 8) {
        errors.push(`${relPath}: description must be at least 8 characters`);
      }

      if (data.criteria === null || typeof data.criteria !== "object" || Array.isArray(data.criteria)) {
        errors.push(`${relPath}: criteria must be an object`);
      } else if (typeof data.criteria.type !== "string" || data.criteria.type.trim().length === 0) {
        errors.push(`${relPath}: criteria.type must be a non-empty string`);
      }
    }
    if (subdir === "glossary") {
      if (typeof data.slug === "string" && !/^[a-z0-9-]+$/.test(data.slug)) {
        errors.push(`${relPath}: slug must match the pattern ^[a-z0-9-]+$`);
      }
      if (typeof data.term === "string") {
        const termLength = Array.from(data.term).length;
        if (termLength < 2 || termLength > 80) {
          errors.push(`${relPath}: term must be between 2 and 80 characters`);
        }
      }
      if (typeof data.definition === "string" && Array.from(data.definition).length < 10) {
        errors.push(`${relPath}: definition must be at least 10 characters`);
      }

      if (data.related !== undefined) {
        if (!Array.isArray(data.related)) {
          errors.push(`${relPath}: related must be an array of strings`);
        } else {
          data.related.forEach((item, idx) => {
            if (typeof item !== "string") {
              errors.push(`${relPath}: related[${idx}] must be a string`);
            }
          });
        }
      }
    }
  }

  return files.length;
}

/**
 * Validates all structured content under content/ and returns counts plus errors.
 * @param {string} rootDir
 * @returns {{ valid: boolean, counts: Record<string, number>, errors: string[] }}
 */
export function validateAllContent(rootDir) {
  const errors = [];
  const counts = {
    quests: validateQuests(rootDir, errors),
    badges: validateSimpleCollection(rootDir, "badges", "id", ["id", "name", "description", "category"], errors),
    glossary: validateSimpleCollection(rootDir, "glossary", "slug", ["slug", "term", "definition", "author"], errors),
    contributors: validateSimpleCollection(
      rootDir,
      "contributors",
      "handle",
      ["handle", "displayName", "joinedDate"],
      errors
    )
  };

  return {
    valid: errors.length === 0,
    counts,
    errors
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const rootDir = process.cwd();
  const result = validateAllContent(rootDir);
  if (!result.valid) {
    console.error("Content validation failed:");
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log(
    `Content valid: ${result.counts.quests} quests, ${result.counts.badges} badges, ` +
      `${result.counts.glossary} glossary entries, ${result.counts.contributors} contributor profiles.`
  );
}
