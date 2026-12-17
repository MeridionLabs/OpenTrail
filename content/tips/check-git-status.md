# Check git status Before Every Commit

`git status` shows the current state of your working directory and staging area. Running it before you stage or commit helps you avoid accidentally committing temporary files, debug logs, or unfinished changes—keeping your commits and pull requests clean.

## Run the Command

```bash
git status
```

## What to Look For in the Output

- **Changes to be committed (staged):** Files added with `git add` that will be included in your next commit.
- **Changes not staged for commit (modified / unstaged):** Tracked files you edited, which will not be committed until you stage them.
- **Untracked files:** New files Git does not track yet (for example, a new tip or scratch file).

## Quick Practical Example

Suppose you created `content/tips/check-git-status.md` and `notes.txt`, and edited `README.md` by mistake:

```bash
git status
git add content/tips/check-git-status.md
git status
```

1. **First `git status`:** Check which files were modified or created.
2. **`git add`:** Stage only the new tip file you want to commit.
3. **Second `git status`:** Verify that only the intended file is staged before committing:

```text
Changes to be committed:
  new file:   content/tips/check-git-status.md

Changes not staged for commit:
  modified:   README.md

Untracked files:
  notes.txt
```

The second `git status` confirms that only `content/tips/check-git-status.md` is staged. `README.md` and `notes.txt` are not included in the next commit.