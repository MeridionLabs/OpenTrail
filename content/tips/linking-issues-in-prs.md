# Linking Issues in Pull Requests

When opening a Pull Request (PR), you can link it to an existing GitHub issue using closing keywords. This helps maintainers track which issues are being addressed by a contribution. Linking an issue this way also passes OpenTrail's PR check.

GitHub recognizes keywords such as `Closes`, `Fixes`, and `Resolves`. Add one of these keywords followed by `#` and the issue number in your PR description.

For example:

```text
Closes #12
```

You can also use:

```text
Fixes #12
```

If your PR addresses multiple issues, you can include multiple references:

```text
Closes #12
Fixes #15
```

**Important:** The PR must target the repository's default branch for closing keywords to link and close issues. When the PR is merged into that branch, GitHub automatically closes the linked issues. If the PR targets another branch, GitHub ignores these keywords.

**Common mistakes to avoid:**

- Writing `Closes 12` instead of `Closes #12`.
- Leaving the issue number blank, such as `Closes #`.
- Using an incorrect issue number.
- Linking a PR number or a closed issue instead of an open issue.

Always double-check the issue number and include a valid closing keyword in your PR description. This keeps contributions connected to the problems they solve.