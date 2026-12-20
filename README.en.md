<p align="center">
  <img src=".github/logo.svg" width="128" height="128" alt="PaperStation logo">
</p>

<h1 align="center">PaperStation</h1>

<p align="center"><b>An all-in-one platform for research and writing, helping you through the last mile to submission</b></p>

<p align="center">
  <img src="https://img.shields.io/badge/macOS-Apple%20silicon-111111?logo=apple&logoColor=white" alt="macOS Apple silicon">
  <img src="https://img.shields.io/badge/Windows-x64-0078D4?logo=windows&logoColor=white" alt="Windows x64">
  <img src="https://img.shields.io/badge/license-AGPL--3.0-6E56CF" alt="AGPL-3.0">
</p>

<p align="center">
  <a href="https://github.com/saideao/PaperStation/releases"><b>Download</b></a> ·
  <a href="https://paperstation.app">Website</a> ·
  <a href="RELEASE-NOTES.md">Release notes</a> ·
  <a href="README.md">简体中文</a>
</p>

---

PaperStation brings reading, reviewing, revising and versioning a manuscript into one desktop app. AI reviewers read the whole manuscript and anchor each comment to the sentence it refers to. You discuss changes with Pal, the assistant next to your paper, accept or discard each edit, and save a new version when you're happy. It works with Word, LaTeX and PDF.

## What you can do

| | |
|---|---|
| **Read and review** | Open a Word (.docx) file, LaTeX project or PDF and have AI read the whole manuscript. Click a review comment to jump to the passage it refers to. |
| **Cross-review** | Have several AI reviewers review the same manuscript and compare their comments. |
| **Import reviews** | Import comments from a journal or your adviser and work through them next to the manuscript. |
| **Edit cards** | Discuss changes with Pal in the paper sidebar. Edits arrive as cards you accept or discard one by one. |
| **Versions** | Save the draft as a new version when you're happy, and compare versions. |
| **Magic revise** | Let AI review and revise in rounds. Use author notes to set what it may change. The results page lists changes file by file, and you can expand any item it left unchanged to see why. |
| **Chat and Code Agent** | Ask a model questions in Chat. In Code Agent, pick a project folder and let AI work on the code. |
| **Skills** | Install a Skill on the Skills page, then type `/` in a chat to use it. |

## Highlights

- **Word, LaTeX and PDF.** PDF-only manuscripts can be read and reviewed; writing changes back needs the Word or LaTeX source.
- **Comments anchored to the text.** Every review comment points to a specific place in the manuscript.
- **You decide every change.** AI never edits your manuscript directly. You confirm each edit card, and saved versions can be compared at any time.
- **Your choice of model.** Use your own API key (such as DeepSeek or OpenAI) or connect to Claude Code, Codex or CodeBuddy you have installed and signed in to.
- **Your manuscript stays on your computer.** Paper files are stored locally; manuscript content is sent only to the model service you choose, when you use it.
- **macOS and Windows.** The application shell is open source under AGPL-3.0.

## Install

Download the macOS (Apple silicon) or Windows (x64) installer from [GitHub Releases](https://github.com/saideao/PaperStation/releases). The official installer includes everything needed to start PaperStation.

- **macOS.** Open the disk image and drag PaperStation into Applications. Open the app once. If macOS blocks this release because Apple could not verify the developer, open **System Settings → Privacy & Security → Open Anyway**, then confirm. Use this approval only for the copy you downloaded from the official Releases page. [Apple Support](https://support.apple.com/102445)
- **Windows.** Open the downloaded installer. If Microsoft Defender SmartScreen shows **Windows protected your PC**, verify that the file came from the official Releases page. Choose **More info → Run anyway** if those options are available. If your device policy blocks the installer, contact your administrator. [Microsoft Support](https://support.microsoft.com/en-us/windows/security/windows-security/app-browser-control-in-the-windows-security-app)

## Set up a model

You can enter your own API key for a provider such as DeepSeek or OpenAI, or connect to a locally installed Claude Code, Codex or CodeBuddy that you have already signed in to.

## Join the WeChat group

Scan the QR code to join the "PaperStation 科研交流站" WeChat group for feedback, tips and release news.

<p align="center">
  <img src=".github/wechat-group.jpg" width="260" alt="QR code for the PaperStation WeChat group">
</p>

> WeChat group QR codes expire after 7 days. If this one has expired, open an [issue](https://github.com/saideao/PaperStation/issues) and we'll refresh it.

## TODO

- [ ] **Word add-in**: review and revise with PaperStation directly in Word.

## Build locally

On macOS or Windows, install Node.js 24.9 or newer and the pnpm version specified in `package.json`. The release source tree includes matching, precompiled workspace packages for the closed components.

```sh
pnpm install --frozen-lockfile
pnpm run dev:desktop
```

Run `pnpm run build` to build the application and run the type checks without opening the desktop window.

## Licensing

The PaperStation application shell is available under [AGPL-3.0](LICENSE). DeepSeek Harness and other third-party components retain their original licenses. See the [DeepSeek Harness notice](licenses/LICENSE-DSH) and [Third-Party Notices](licenses/THIRD_PARTY_NOTICES.md).

The manuscript core and local CLI runtime are closed source. Their compiled packages are included with the installer and provided for local shell builds under the [proprietary component license](licenses/LICENSE-CORE.md). The PaperStation name, logo and Pal artwork are reserved and are outside the AGPL license.
