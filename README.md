# MultiAI Hub ⚡

> Run **multiple AI models and accounts side-by-side** (Claude, Gemini, DeepSeek, ChatGPT, Mistral, Perplexity, Poe, HuggingChat, Qwen, and custom URLs) in one unified desktop workspace — each with its own **fully isolated login session, cookies, and Chromium partition**.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-brightgreen.svg)](#)
[![Built with Electron](https://img.shields.io/badge/Built%20with-Electron%2031-informational.svg)](https://www.electronjs.org/)

---

## 🚀 Highlights & Features

- **🛡️ 100% Isolated Partitions**: Every account runs in its own private Chromium session partition. Log into multiple personal and work accounts simultaneously without cookie collision or state leaks.
- **⚡ Google Chrome Sign-In Bridge**: Built-in native browser bridge (`Sign In with Chrome`) to bypass embedded-browser login restrictions and sync authentication cookies directly into the active session.
- **💊 Capsule Hub (Context Transfer Engine)**:
  - **1-Click Thread Capture**: Distill active conversation turns into portable context capsules without interrupting your workflow.
  - **Cross-Model Drop-in Injection**: Transfer goals, constraints, and chat memory directly into any target model's input box with one click.
  - **Drag-and-Drop Workflow**: Drag capsule cards straight onto sidebar tabs to inject context immediately.
- **⊞ Multi-Model Split Grid & Consensus Diff**:
  - Compare outputs side-by-side across Claude, ChatGPT, Gemini, DeepSeek, and more in real time.
  - Synchronized scrolling and unified broadcast messaging.
- **🎨 Executive Theme Engine**:
  - Obsidian Dark (default), OLED Pitch Black (`#000000`), Tokyo Midnight, Cyberpunk Emerald, and Nordic Slate.
  - Zen Focus Mode (`F11`) with slim sidebar autohide.
- **⚡ Slash Command & Prompt Macro Bar**:
  - Quick floating toolbar with customizable quick actions (`/refactor`, `/fix`, `/explain`, `/security`, `/tests`, `/tldr`, `/continue`).
- **🩺 Live Session Health Diagnostics**:
  - Instant memory diagnostics, unread indicators, and local backup snapshots.
- **🔍 Full-Text Chat Search & Markdown Export**:
  - Search across all open accounts and export conversations directly into Markdown (`.md`).

---

## 📦 Quick Start

### Prerequisites
- [Node.js](https://nodejs.org) (v18 or newer)
- Git
- *(Optional, for Chrome Sign-In Bridge)* Google Chrome, Chromium, Brave, or Microsoft Edge

### Clone & Run
```bash
git clone https://github.com/HimayShah2/multiaihub.git
cd multiaihub
npm install
npm start
```

Or use the included launchers (auto-installs dependencies on first run):
- **Windows**: Double-click `launch.bat`
- **Linux / macOS**: Run `./launch.sh`

---

## 🛠️ Building a Standalone Windows Package

```bash
npm run build:win
```

This packages the app into `release-build/MultiAI Hub-win32-x64/` with `MultiAI Hub.exe` ready to run without Node.js.

---

## 🔄 Using Across Dual-Boot / Multiple Machines

Your account logins and cookies are stored locally per OS in Electron's `userData` directory and are never committed to Git. To carry your workspace layout over to another OS:
1. Click **Export** in the sidebar footer to save your accounts list JSON (labels, services, URLs, groups).
2. On your dual-boot OS, click **Import** and sign in to each session.
3. You can also export/import your **Capsule Hub** capsules from the Capsule Hub drawer.

---

## ⌨️ Keybindings & Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + 1` … `9` | Jump directly to sidebar session N |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | Cycle forward / backward through tabs |
| `Ctrl + K` / `Cmd + K` | Open Command Palette |
| `Ctrl + /` / `Cmd + /` | Open Prompt Macro / Slash Command Menu |
| `Ctrl + Shift + F` | Open Full-Text Chat Search across all accounts |
| `Alt + P` / `Ctrl + Shift + P` | Open Prompt Library |
| `Alt + O` / `Ctrl + Shift + O` | Open Multi-Model AI Pipeline |
| `F11` | Toggle Zen / Focus Mode |
| `Ctrl + +` / `Ctrl + -` | Zoom in / Zoom out active session |

---

## 📁 Project Structure

```text
multiaihub/
├── src/
│   ├── main.js                  # Electron main process, IPC, Chrome Sign-In Bridge
│   ├── preload.js               # Context-isolated preload bridge
│   ├── webview-preload.js       # Guest webview stealth & compatibility preload
│   ├── index.html               # App shell & modals
│   ├── renderer.js              # Session manager, sidebar, Capsule Hub, usage HUD
│   ├── style.css                # Core dark UI & responsive ribbon styles
│   ├── theme-engine.*           # Theme presets & Zen mode
│   ├── split-grid.*             # Multi-model split view & sync scroll
│   ├── diff-comparator.*        # Visual diff & consensus comparison
│   ├── ai-pipeline.*            # Chained multi-model workflows
│   ├── prompt-library.*         # Prompt library modal
│   ├── prompt-macros.*          # Floating slash-command macro bar
│   ├── chat-search.*            # Cross-tab search & Markdown export
│   ├── media-snippet.*          # Code snippet bundler
│   ├── context-visualizer.*     # Context window gauge & token heatmap
│   └── session-health.*         # Session diagnostics & snapshots
├── extensions/                  # Bundled usage tracker extensions
├── assets/                      # App & tray icons
├── launch.bat                   # Windows launcher
└── launch.sh                    # Linux / macOS launcher
```

---

## 🔒 Security & Privacy

- **Local Storage Only**: Session logins, credentials, and conversation data stay strictly on your local machine (`userData`). No third-party proxy or external cloud relay is used.
- **Partition Isolation**: Sessions do not share cookies or local storage unless explicitly created via **Duplicate session**.
- **PIN Lock Protection**: Optional local deterrent to guard sensitive tabs on shared computers.

---

## 📄 License

This project is open-source under the [MIT License](LICENSE).
