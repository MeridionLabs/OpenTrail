# Git & Local Setup Troubleshooting (Windows, macOS, and Linux)

Common setup issues contributors hit when cloning, checking, and pushing their first pull request to OpenTrail.

---

## 1. Commits fail or show the wrong author (`user.name` / `user.email`)

If `git commit` asks *"Please tell me who you are"* or your commits do not link to your GitHub profile, configure your Git identity:

```bash
git config --global user.name "Your Name"
git config --global user.email "your-email@example.com"
```

- **Tip:** If you keep your email private on GitHub, use your GitHub noreply address (`<id>+<username>@users.noreply.github.com`) from **GitHub Settings → Emails**.
- Verify what Git currently sees:
  ```bash
  git config --list --show-origin
  ```

---

## 2. `npm run check` fails or Node.js is below v20

OpenTrail requires **Node.js `>= 20.0.0`** (see `package.json`) and zero external npm packages for its checks.

1. Check your version:
   ```bash
   node -v
   ```
2. If it prints anything below `v20.0.0`, install or switch to Node 20+:
   - **Windows (winget):** `winget install OpenJS.NodeJS.LTS`
   - **macOS (Homebrew or nvm):** `brew install node@20` or `nvm install 20 && nvm use 20`
   - **Linux (nvm):** `nvm install 20 && nvm use 20`
3. Restart your terminal so `PATH` refreshes, then run the full local check from the repo root:
   ```bash
   npm run check
   ```

---

## 3. Unexpected diffs from line endings (`CRLF` vs `LF` on Windows)

Windows tools often save `CRLF` (`\r\n`), while macOS and Linux use `LF` (`\n`). OpenTrail includes `.gitattributes` and `.editorconfig` to keep text files consistent, so if `git diff` flags unchanged lines:

- **Windows:**
  ```bash
  git config --global core.autocrlf true
  ```
- **macOS / Linux:**
  ```bash
  git config --global core.autocrlf input
  ```
- If you already edited a file with the wrong line endings, refresh Git's index without touching your changes:
  ```bash
  git add --renormalize .
  ```

---

## 4. Push fails with `Authentication failed` or `Permission denied`

GitHub no longer accepts account passwords for `git push` over HTTPS. Pick one of these three options:

- **GitHub CLI (easiest cross-platform):**
  ```bash
  gh auth login
  ```
  Follow the browser prompt, then retry `git push -u origin <your-branch>`.
- **HTTPS with Credential Manager:**
  - **Windows:** Git for Windows bundles **Git Credential Manager**—make sure `git config --global credential.helper manager` is set and sign in via the browser popup.
  - **macOS:** Use Keychain (`git config --global credential.helper osxkeychain`) or a fine-grained Personal Access Token.
  - **Linux:** Use `gh auth login` or a credential helper (`libsecret`).
- **SSH keys:**
  If your `origin` remote starts with `git@github.com:`, verify your key is loaded before pushing:
  ```bash
  ssh -T git@github.com
  ```
  If you see `Permission denied (publickey)`, add your public key under **GitHub Settings → SSH and GPG keys**, or switch `origin` to HTTPS.
