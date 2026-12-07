import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function readJsonFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  const entries = [];
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, item.name);
    if (item.isDirectory()) {
      entries.push(...readJsonFiles(fullPath));
    } else if (item.isFile() && item.name.endsWith(".json") && !item.name.startsWith("_")) {
      entries.push(JSON.parse(fs.readFileSync(fullPath, "utf8")));
    }
  }
  return entries;
}

function readTipFiles(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md") && !entry.name.startsWith("_"))
    .map((entry) => {
      const fullPath = path.join(dir, entry.name);
      const raw = fs.readFileSync(fullPath, "utf8");
      const titleMatch = raw.match(/^#\s+(.+)$/m);
      return {
        slug: path.basename(entry.name, ".md"),
        title: titleMatch ? titleMatch[1].trim() : path.basename(entry.name, ".md"),
        path: `content/tips/${entry.name}`
      };
    })
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

function writeJsonArtifact(outDir, fileName, payload) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, fileName), `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

/**
 * Compiles source content files into deterministic JSON index artifacts in generated/.
 * @param {string} rootDir
 * @returns {Record<string, number>}
 */
export function buildAllIndexes(rootDir) {
  const contentDir = path.join(rootDir, "content");
  const outDir = path.join(rootDir, "generated");

  const quests = readJsonFiles(path.join(contentDir, "quests")).sort((a, b) => a.id.localeCompare(b.id));
  const badges = readJsonFiles(path.join(contentDir, "badges")).sort((a, b) => a.id.localeCompare(b.id));
  const glossary = readJsonFiles(path.join(contentDir, "glossary")).sort((a, b) =>
    a.slug.localeCompare(b.slug)
  );
  const contributors = readJsonFiles(path.join(contentDir, "contributors")).sort((a, b) =>
    a.handle.localeCompare(b.handle)
  );
  const tips = readTipFiles(path.join(contentDir, "tips"));

  writeJsonArtifact(outDir, "quests-index.json", { count: quests.length, quests });
  writeJsonArtifact(outDir, "badges-index.json", { count: badges.length, badges });
  writeJsonArtifact(outDir, "glossary-index.json", { count: glossary.length, terms: glossary });
  writeJsonArtifact(outDir, "contributors.json", { count: contributors.length, contributors });
  writeJsonArtifact(outDir, "tips-index.json", { count: tips.length, tips });

  return {
    quests: quests.length,
    badges: badges.length,
    glossary: glossary.length,
    contributors: contributors.length,
    tips: tips.length
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  const counts = buildAllIndexes(process.cwd());
  console.log("Generated indexes:", JSON.stringify(counts));
}
