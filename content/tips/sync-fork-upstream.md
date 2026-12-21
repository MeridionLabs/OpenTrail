# Syncing Your Fork with Upstream

Before starting a new issue, update your fork's `main` branch with the latest changes from `MeridionLabs/OpenTrail`. This helps you work from the current project version and reduces avoidable conflicts.

In this guide, `origin` is your fork and `upstream` is the original repository. Check your remotes:

```bash
git remote -v
```

If `upstream` is missing, add it:

```bash
git remote add upstream https://github.com/MeridionLabs/OpenTrail.git
```

Make sure your working tree is clean, then fetch the latest upstream changes and merge them into your local `main`:

```bash
git switch main
git fetch upstream
git merge upstream/main
```

If Git reports merge conflicts, resolve them and complete the merge before continuing. Then push the updated branch to your fork:

```bash
git push origin main
```

You can also sync on GitHub: open your fork, select **Sync fork**, and choose **Update branch**. This updates your fork's `main` from the original repository without using the command line.

After syncing, create a separate branch for the issue you plan to work on. Keeping `main` current and using a dedicated branch makes it easier to open a focused pull request later.
