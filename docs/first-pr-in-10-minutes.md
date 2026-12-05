# Your First PR in 10 Minutes

Welcome to OpenTrail! Follow these exact steps to make your first real open-source pull request safely.

---

## Step 1: Pick & Claim an Issue (2 minutes)

1. Go to the repository **Issues** tab and filter by `available` + `good first issue`.
2. Read the issue description and acceptance criteria.
3. Leave a comment with:
   ```text
   /claim
   ```
   Wait a few seconds for the bot to assign the issue to you.

---

## Step 2: Fork & Clone (2 minutes)

1. Click **Fork** in the top-right corner of `MeridionLabs/OpenTrail` to create your own copy.
2. Clone **your fork** locally:
   ```bash
   git clone https://github.com/<your-username>/OpenTrail.git
   cd OpenTrail
   ```
3. Add the original repository as `upstream` so you can pull future updates:
   ```bash
   git remote add upstream https://github.com/MeridionLabs/OpenTrail.git
   ```

---

## Step 3: Create a Feature Branch (1 minute)

Never commit directly to `main`. Create a short, descriptive branch:

```bash
git checkout -b contrib/my-first-pr
```

---

## Step 4: Make One Small Change & Test Locally (3 minutes)

1. Create or edit only the file described in your claimed issue.
2. Run the local validation & test suite:
   ```bash
   npm run check
   ```
   All checks should pass with zero errors.

---

## Step 5: Commit, Push & Open Your Pull Request (2 minutes)

1. Check what changed:
   ```bash
   git status
   ```
2. Stage and commit your change:
   ```bash
   git add <your-file>
   git commit -m "content: complete #<issue-number> starter task"
   ```
3. Push your branch to your fork:
   ```bash
   git push -u origin contrib/my-first-pr
   ```
4. Open GitHub, click **Compare & pull request**, fill out the PR template, and make sure `Closes #<issue-number>` is included.

---

## Stuck?

Do not worry—everyone gets stuck on their first PR! Ask a question in [GitHub Discussions](https://github.com/MeridionLabs/OpenTrail/discussions) and include:
- The issue number you claimed
- The exact command you ran
- Any error output you saw
