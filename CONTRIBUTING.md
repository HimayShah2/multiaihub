# Contributing to MultiAI Hub

Thank you for your interest in contributing to MultiAI Hub!

## Development Setup

```bash
git clone https://github.com/HimayShah2/multiaihub.git
cd multiaihub
npm install
npm start
```

## Guidelines

1. **Keep user data private**: Never commit `accounts.json`, `capsules.json`, `.env*`, or session/cookie dumps.
2. **Cross-platform compatibility**: Ensure changes in `src/main.js`, `src/preload.js`, and `src/webview-preload.js` work on Windows, Linux, and macOS.
3. **Syntax check before committing**:
   ```bash
   node -c src/main.js
   node -c src/renderer.js
   ```
4. **Pull Requests**: Keep PRs focused, describe the motivation clearly, and mention which OS you tested on.
