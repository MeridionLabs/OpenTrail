# Keeping Your Feature Branch Up to Date

If your pull request falls behind `main`, pull the latest changes into your local `main` and merge them into your feature branch so your work is checked against the current project. Before you start, run `git status` to confirm your working tree is clean (or commit your in-progress changes).

Update your local `main` from its configured remote. If you work from a fork, make sure your fork's `main` is synced with `upstream` first:

```bash
git switch main
git pull
```

Then switch back to your feature branch and merge `main` into it:

```bash
git switch <your-branch>
git merge main
```

If Git reports conflicts, open each conflicted file, resolve the marked sections, stage the resolved files with `git add`, and complete the merge with `git commit`.

After merging, run the project's checks and make sure they pass:

```bash
npm run check
```

Once `npm run check` passes, push your feature branch. Your existing pull request will update automatically with the latest changes from `main`.
