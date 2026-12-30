# Git Cheat Sheet

A quick-reference guide to the most common Git commands you will use while working through OpenTrail quests and opening your first pull requests.

## How Git Works (The 3-Step Flow)

Before memorizing commands, it helps to know where your files live. Git moves your changes through three stages:

```
[ Working Directory ]  ──( git add )──▶  [ Staging Area ]  ──( git commit )──▶  [ Local Repo ]  ──( git push )──▶  [ GitHub ]
   (Your edits)                           (Ready to save)                        (Saved history)                     (Shared online)

```

* **Working Directory:** The files you are actively editing on your computer.

* **Staging Area:** A checklist of the exact changes you want to include in your next save point.

* **Repository:** The permanent history of your saved snapshots (commits).

## 1. Starting & Inspecting

Use these commands to set up a repository and check what is happening in your workspace.

| Command | What It Does | Safe Usage Example | 
| ----- | ----- | ----- | 
| `git init` | Turns your current folder into a brand-new local Git repository. | `git init` | 
| `git clone` | Downloads an existing remote repository to your computer. | `git clone https://github.com/org/repo.git` | 
| `git status` | Shows which files are modified, staged, or untracked. *(Run this often!)* | `git status` | 
| `git log --oneline` | Displays a compact, one-line-per-commit history of your current branch. | `git log --oneline -n 5` | 

## 2. Saving Changes

Use these commands to review your edits, stage them, and record snapshots in your project history.

| Command | What It Does | Safe Usage Example | 
| ----- | ----- | ----- | 
| `git diff` | Shows line-by-line changes you made that are not yet staged. | `git diff` | 
| `git add` | Moves specific files (or all changes) into the Staging Area. | `git add docs/git-cheat-sheet.md` | 
| `git commit -m` | Saves your staged changes to history with a short, clear message. | `git commit -m "docs: add beginner git cheat sheet"` | 

> **Pro Tip:** Make it a habit to run `git status` and `git diff` before `git add`. It ensures you never accidentally commit debug code or unrelated files.

## 3. Branching & Syncing

Always create a new branch for each quest or pull request instead of committing directly to `main`. Think of a branch as a safe sandbox for your work.

| Command | What It Does | Safe Usage Example | 
| ----- | ----- | ----- | 
| `git switch -c` | Creates a new branch and switches to it immediately. | `git switch -c feat/add-cheat-sheet` | 
| `git branch` | Lists all local branches and highlights the one you are currently on. | `git branch` | 
| `git pull` | Downloads and merges the latest changes from GitHub into your branch. | `git pull origin main` | 
| `git push` | Uploads your local branch commits to GitHub. | `git push -u origin feat/add-cheat-sheet` | 

> **Note:** The `-u` flag in `git push -u origin <branch>` links your local branch to GitHub so next time you can just type `git push`.

## 4. Undoing Safely

Mistakes happen to everyone! Use these commands to pause work or undo commits cleanly.

| Command | What It Does | Safe Usage Example | 
| ----- | ----- | ----- | 
| `git stash` | Temporarily hides uncommitted changes so you can switch branches cleanly. | `git stash` *(bring back with `git stash pop`)* | 
| `git revert` | Creates a **new** commit that undoes a past commit without erasing history. | `git revert <commit-hash>` | 
| `git reset --soft HEAD~1` | Undoes your last local commit while keeping all your changes staged. | `git reset --soft HEAD~1` | 

### Safe vs. History-Rewriting Commands

Not all undo commands behave the same way. Knowing the difference protects you and your teammates from merge conflicts and lost work:

* **Safe for shared branches (`git revert`, `git stash`):**

  * `git revert` is the safest way to undo a commit that has **already been pushed** to GitHub or a pull request, because it adds a new commit instead of rewriting past ones.

  * `git stash` only affects your local working directory and never touches commit history.

* **History-rewriting (`git reset --soft HEAD~1`):**

  * **Warning:** `git reset` rewrites commit history. Only use it on **local commits that you have not pushed yet**.

* **Avoid as a beginner (`git reset --hard`, `git push --force`):**

  * **Danger:** These commands can permanently delete uncommitted work or overwrite teammates' commits on a shared branch.

## Common "Oops!" Moments

| Situation | Quick Fix | 
| ----- | ----- | 
| "I don't know what I changed or what branch I'm on." | Run `git status` — it always tells you where you are and what to do next. | 
| "I committed too early and forgot to include a file (haven't pushed yet)." | Run `git reset --soft HEAD~1`, `git add` the missing file, and commit again. | 
| "I need to switch branches, but I'm not ready to commit my work." | Run `git stash`, switch branches, and run `git stash pop` when you return. | 
| "I already pushed a broken commit to my Pull Request." | Find its ID with `git log --oneline`, then run `git revert <commit-hash>` and `git push`. | 

## Quick Pull Request Workflow

Keep this 4-step checklist handy whenever you start a new OpenTrail quest:

```
# 1. Make sure your main branch is up to date
git switch main
git pull origin main

# 2. Create a new branch for your contribution
git switch -c docs/git-cheat-sheet

# 3. Stage and commit your changes
git add docs/git-cheat-sheet.md
git commit -m "docs: add git cheat sheet"

# 4. Push your branch to GitHub and open a Pull Request
git push -u origin docs/git-cheat-sheet

```