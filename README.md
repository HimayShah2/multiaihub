# MultiAI Hub ⚡

> Run **multiple AI models and accounts side-by-side** (Claude, Gemini, DeepSeek, ChatGPT, Mistral, Perplexity, Poe, and more) in one unified desktop workspace — each with its own **fully isolated login session, cookies, and partition**.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-brightgreen.svg)](#)
[![Built with Electron](https://img.shields.io/badge/Built%20with-Electron%2031-informational.svg)](https://www.electronjs.org/)

---

## 🚀 Highlights & Features

- **🛡️ 100% Isolated Partitions**: Every account runs in its own private session partition. Log into multiple personal and work accounts simultaneously without cookie collision or state leaks.
- **⚡ Google Chrome Sign-In Bridge**: Built-in native browser bridge to easily bypass embedded-browser login blocks and sync authentications directly.
- **💊 Capsule Hub (Context Transfer Engine)**:
  - **1-Click Thread Capture**: Distill active conversation turns into portable context capsules without interrupting your workflow.
  - **Cross-Model Drop-in Injection**: Transfer goals, constraints, and chat memory directly into any target model's input box with one click.
  - **Drag-and-Drop Workflow**: Drag capsule cards straight onto sidebar tabs to inject context immediately.
- **⊞ Multi-Model Split Grid & Consensus Diff**:
  - Compare outputs side-by-side across Claude, ChatGPT, Gemini, and DeepSeek in real-time.
  - Synchronized scrolling and unified broadcast messaging.
- **🎨 Executive Theme Engine**:
  - Obsidian Dark (default AMOLED), OLED Pitch Black (#000000), Tokyo Midnight, Cyberpunk Emerald, and Nordic Slate.
  - Zen Focus Mode (`F11`) with slim sidebar autohide.
- **⚡ Slash Command & Prompt Macro Bar**:
  - Quick floating toolbar with customizable quick actions (`/refactor`, `/fix`, `/explain`, `/security`, `/tests`, `/continue`).
- **🩺 Live Session Health Diagnostics**:
  - Instant memory diagnostics, unread indicators, and local backup snapshots.
- **⬇️ Full-Text Chat Search & Archive**:
  - Search across all open accounts and export conversations directly into Markdown (`.md`).

---

## 📦 Download & Run (Standalone)

### Option 1: Standalone Windows App (No Node.js Required)
1. Download `MultiAI-Hub-Setup-1.0.0.exe` (NSIS Installer) or `MultiAI-Hub-1.0.0-portable.exe` from the [Releases](#) page.
2. Double-click to launch — all runtime dependencies are bundled.

### Option 2: Run from Source

#### Prerequisites
- [Node.js](https://nodejs.org) (v18 or newer)
- Git

```bash
# 1. Clone the repository
git clone https://github.com/HimayShah2/multiai-hub.git
cd multiai-hub

# 2. Install dependencies
npm install

# 3. Launch the app
npm start
```

Or launch directly:
- **Windows**: Double-click `launch.bat`
- **Linux / macOS**: Run `./launch.sh` (make executable first with `chmod +x launch.sh`)

---

## 🛠️ Building & Packaging

You can compile standalone binaries using `electron-builder`:

```bash
# Package into an unpacked local directory (fast testing)
npm run pack

# Build standalone Windows installer & portable executable (.exe)
npm run dist

# Build only the standalone portable .exe
npm run dist:portable
```

Packaged installers and executables will be output to the `dist/` folder.

---

## ⌨️ Keybindings & Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl + 1` … `9` | Jump directly to sidebar session N |
| `Ctrl + Tab` / `Ctrl + Shift + Tab` | Cycle forward / backward through tabs |
| `Ctrl + /` or `Cmd + /` | Open Prompt Macro / Slash Command Menu |
| `Ctrl + Shift + F` | Open Full-Text Chat Search across all accounts |
| `Alt + P` / `Ctrl + Shift + P` | Open Prompt Library |
| `F11` | Toggle Zen / Focus Mode |
| `Ctrl + +` / `Ctrl + -` | Zoom in / Zoom out active session |
| `Ctrl + 0` | Reset zoom to 100% |

---

## 🔒 Security & Privacy

- **Local Storage Only**: Your session logins, credentials, and conversation data are stored strictly on your local machine (`userData`). No third-party proxy or external cloud relays are used.
- **Partition Isolation**: Sessions do not share cookies or local storage unless explicitly created via the **Duplicate Session** action.
- **PIN Lock Protection**: Optional local gate to safeguard sensitive accounts on shared computers.

---

## 📄 License

This project is open-source under the [MIT License](LICENSE).
