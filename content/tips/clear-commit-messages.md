# Writing Clear Commit Messages

A clear commit message helps reviewers and future maintainers understand **what changed** and **why** without reading every line of the diff. Aim for a short, descriptive subject line (under 50 characters) and, when needed, a brief body explaining the reason behind the change.

## Use the Imperative Mood

Write your commit subject as a command or instruction, as if completing the sentence *"If applied, this commit will..."*. For example, use **"Add glossary term"** rather than **"Added stuff"** or **"Adding a term"**.

## Good vs. Avoid Examples

- **Good:** `Fix broken navigation link on getting-started page`
  **Avoid:** `fixed bug` (too vague—doesn't say what broke or where)

- **Good:** `Add tip on writing clear commit messages`
  **Avoid:** `Added stuff and updated files` (uses past tense and gives no useful context)

- **Good:** `Trim trailing whitespace to satisfy linter check`
  **Avoid:** `minor changes` (hides *why* the change was made)

## Quick Checklist

- Start with a capitalized imperative verb (`Add`, `Fix`, `Update`, `Remove`).
- Keep the subject concise and specific.
- Add a blank line followed by a short body if the motivation isn't obvious from the title alone.
