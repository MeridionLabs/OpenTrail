# OpenTrail

**The guided path from first-time GitHub user to confident open-source contributor.**

OpenTrail is a gamified open-source onboarding platform that teaches Git, GitHub, pull requests, and open-source etiquette through small, practical quests. Every learning activity is designed to produce a useful contribution—not just a completed tutorial.

---

## Core Principle

> **Learn the workflow by using the workflow.**  
> One contribution normally equals **one new file**. Shared indexes and leaderboards are generated automatically by scripts and GitHub Actions so 100+ contributors can collaborate without merge conflicts.

## Learning Tracks & Companion Repositories

| Track | Focus | Companion Destination |
| :--- | :--- | :--- |
| **Git Basics** | `init`, `status`, `add`, `commit`, `log`, `reset`, `diff` | OpenTrail core quests |
| **GitHub Flow** | Branches, merges, rebasing, stashing, remotes, forks, PR reviews | OpenTrail PR & review workflows |
| **Algorithm Card** | Metadata and structured explanation files | Ready issues in **Prism** |
| **Design Case Study** | Structured system design JSON case studies | Ready issues in **Orrery** |

## Local Quickstart

**Prerequisites:** Node.js `>= 20` and Git. Zero external npm dependencies are required for core validation and local serving.

```bash
git clone https://github.com/MeridionLabs/OpenTrail.git
cd OpenTrail

# Validate all quest, badge, glossary, and contributor JSON files
npm run validate

# Build generated content indexes
npm run build:index

# Run automated tests
npm test

# Start the local static server (http://localhost:4173)
npm run serve
```

## Contributor Progression

| Stage | Typical Activity | Milestone / Recognition |
| :--- | :--- | :--- |
| **Newcomer** | Profile file, glossary term, first docs fix | First contribution milestone |
| **Learner** | Complete Git and GitHub simulator quests | Local sandbox XP & track progress |
| **Contributor** | Merge useful content or code PRs | Track badge & companion repo invitation |
| **Reviewer** | Review PRs with constructive feedback | **Reviewer** rank after **3 merged PRs** |
| **Mentor** | Help newcomers & support area reviews | **Mentor** invite after **10 merged PRs** |

> **Local Progress vs. Verified Recognition:** Browser `localStorage` tracks your safe sandbox quest progress. Public leaderboard points and contributor ranks are calculated strictly from **merged, labeled pull requests**.

## Need Help or Stuck?

- Start with our **[First PR in 10 Minutes](docs/first-pr-in-10-minutes.md)** walkthrough.
- Review the **[Contributing Guide](CONTRIBUTING.md)**, **[Code of Conduct](CODE_OF_CONDUCT.md)**, and **[Security Policy](SECURITY.md)**.
- Ask questions anytime in **[GitHub Discussions](https://github.com/MeridionLabs/OpenTrail/discussions)**.

## Review Expectations

Maintainers and area reviewers aim for a **first review response within 24 hours** as an operating goal (not a strict guarantee). Keep pull requests small, focused, and linked to an issue.

## License

[MIT](LICENSE)
