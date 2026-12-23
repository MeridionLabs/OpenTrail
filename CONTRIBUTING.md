# Contributing to OpenTrail

Thank you for helping build OpenTrail and welcoming new open-source contributors!

---

## 1. The Golden Rule: One Contribution = One New File

To prevent merge conflicts across many simultaneous contributors:
- Add your own isolated file under `content/` (for quests, glossary terms, tips, badges, or your contributor profile).
- **Do not manually edit** files inside `generated/` — automation rebuilds aggregate indexes and leaderboards from source files and merged PRs.

| Contribution Type | Where to Add / Edit |
| :--- | :--- |
| Contributor profile | `content/contributors/<your-github-handle>.json` |
| Quest | `content/quests/<track>/<quest-id>.json` |
| Glossary term | `content/glossary/<term-slug>.json` |
| Tip / cheat sheet | `content/tips/<slug>.md` |
| Badge definition | `content/badges/<badge-id>.json` |
| UI / Simulator / CI | `src/`, `styles/`, `scripts/`, `tests/`, `.github/` |

---

## 2. Contribution Tiers

| Tier | Who It Is For | Example Tasks | Points |
| :--- | :--- | :--- | :---: |
| **Tier 0** | First-time GitHub users | Add profile file, fix typo, add glossary term | 1–2 |
| **Tier 1** | Know Git basics | Write quest JSON, add tip, improve docs | 3–5 |
| **Tier 2** | Comfortable with web/tests | Build UI component, write validator/unit tests, add badge | 5–8 |
| **Tier 3** | Experienced builders | Simulator commands, SVG commit graph, CI Actions, migration | 8–13 |

---

## 3. Claiming an Issue (`/claim` and `/unclaim`)

1. Browse issues labeled `available` and matching your experience tier (`good first issue`, `beginner`, `intermediate`, `advanced`).
2. Comment `/claim` on the issue to assign it to yourself.
   - To keep starter issues fair for everyone, contributors may hold at most **2 active claimed issues** at once.
   - Claims inactive for **3 days** receive a `stale` reminder; claims inactive for **5 days** with no linked open PR are automatically unassigned.
3. If you can no longer work on an issue, comment `/unclaim` so someone else can pick it up.

---

## 4. First-Time Contributor Checklist

1. Read the [README](README.md) and [Code of Conduct](CODE_OF_CONDUCT.md).
2. Choose an issue labeled `available` for your experience tier.
3. Comment `/claim` before starting if the issue requires claiming.
4. Fork the repository and create a focused branch (e.g., `quest/git-basics-006` or `docs/fix-readme-typo`).
5. Make **one small, relevant change**.
6. **Preview and test locally** before committing/pushing (requires Node.js `>= 20`; no `npm install` needed):
   - Rebuild the local content indexes in `generated/` (these files are gitignored and rebuilt automatically by CI):
     ```bash
     npm run build:index
     ```
   - Start the local preview server on port `4173` and open `http://127.0.0.1:4173` (or `http://localhost:4173`) in your browser to preview your changes (press `Ctrl+C` to stop):
     ```bash
     npm run serve
     ```
   - Run the full local validation, index build, and test suite:
     ```bash
     npm run check
     ```
     Passing output shows all three stages succeeding with `fail 0` (exact counts grow as more content and tests are merged):
     ```text
     Content valid: 8 quests, 1 badges, 8 glossary entries, 2 contributor profiles.
     Generated indexes: {"quests":8,"badges":1,"glossary":8,"contributors":2,"tips":3}
     ...
     ℹ tests 12
     ℹ pass 12
     ℹ fail 0
     ```
7. Open a pull request using the PR template and link the issue (`Closes #<issue-number>`).
8. Respond constructively to review feedback.

---

## 5. Quality & Review Standards

- Opening a PR does not guarantee a merge; normal review standards apply.
- Quest commands must belong to the simulator's explicit allowlist and pass `npm run validate`.
- UI changes must preserve keyboard navigation, visible focus states, semantic HTML, and readable contrast (never communicate status by color alone).
- Stuck? Ask in [GitHub Discussions](https://github.com/MeridionLabs/OpenTrail/discussions) before abandoning an issue.

---

## 6. Adding a Simulator Conformance Scenario

Simulator conformance tests in `tests/git-conformance.test.js` run identical command sequences against both the pure-JS simulator (`src/sim/git-engine.js`) and real `git` in an isolated temporary directory with fixed author/committer metadata and timestamps.

1. Open `tests/git-conformance.test.js` and append a new entry to `CONFORMANCE_SCENARIOS`:
   ```js
   {
     name: "describe the behavior being verified",
     steps: [
       "git init",
       { op: "write", path: "README.md", content: "# Hello\n" },
       "git status",
       "git add README.md",
       'git commit -m "Initial commit"',
       "git log --oneline"
     ]
   }
   ```
2. Supported step formats:
   - **Git command strings:** `"git init"`, `"git add <path|.| -A>"`, `"git commit -m \"...\""`, `"git status"`, `"git log"` (including `--oneline`, `--decorate`, `-n <count>`).
   - **Sandbox helper strings:** `"touch <path>"`, `'echo "text" > <path>'`, `'echo "text" >> <path>'`.
   - **Workspace file operations:** `{ op: "write" | "append", path: "...", content: "..." }` or `{ op: "delete", path: "..." }`.
3. After each step, the test harness asserts parity across the **working tree**, **index** (staged/unstaged state and staged contents), **commit DAG** (commit count, parent links, messages, branch pointers, and HEAD, excluding commit hashes), **exit status**, and **core terminal output**.
4. Run the conformance tests and full project checks before committing:
   ```bash
   npm test
   npm run check
   ```
