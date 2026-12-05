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
6. Run all local checks before committing/pushing:
   ```bash
   npm run check
   ```
7. Open a pull request using the PR template and link the issue (`Closes #<issue-number>`).
8. Respond constructively to review feedback.

---

## 5. Quality & Review Standards

- Opening a PR does not guarantee a merge; normal review standards apply.
- Quest commands must belong to the simulator's explicit allowlist and pass `npm run validate`.
- UI changes must preserve keyboard navigation, visible focus states, semantic HTML, and readable contrast (never communicate status by color alone).
- Stuck? Ask in [GitHub Discussions](https://github.com/MeridionLabs/OpenTrail/discussions) before abandoning an issue.
