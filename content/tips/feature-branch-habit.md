# Create a Feature Branch Instead of Committing to Main

A feature branch gives you a separate workspace for every task. Instead of making changes directly on `main`, create a new branch for your feature, bug fix, or documentation update. This keeps `main` stable and makes your work easier to review.

## Why Use a Feature Branch?

- **Keep `main` clean:** Avoid mixing unfinished changes with the stable version of the project.
- **Simplify code reviews:** A pull request can focus on one specific task.
- **Work independently:** Experiment and make changes without affecting other work.
- **Collaborate safely:** Multiple contributors can work on separate branches at the same time.

## Create a Feature Branch

First, make sure you are on `main` and have the latest changes:

```bash
git switch main
git pull origin main
```

Create and switch to a new branch:

```bash
git switch -c feat/my-task
```

You can also use the older command:

```bash
git checkout -b feat/my-task
```

## A Simple Workflow

1. Start from an updated `main` branch.
2. Create a separate branch for your task.
3. Make and commit your changes on that branch.
4. Push the branch to GitHub.
5. Open a pull request to merge your changes into `main`.

## Quick Checklist

- Start each task with an updated `main` branch.
- Use a descriptive branch name, such as `feat/add-login-page` or `fix/navbar-layout`.
- Keep each branch focused on one task.
- Never commit unfinished work directly to `main`.
- Open a pull request when your changes are ready for review.
