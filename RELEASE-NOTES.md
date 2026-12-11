# PaperStation release notes

[简体中文](RELEASE-NOTES.zh.md)

PaperStation is an all-in-one platform for research and writing, helping you through the last mile to submission. Read, review, revise, and keep versions of your manuscript in one desktop app.

## What's new in 0.1.2

- **Bring your own API key.** Starting in 0.1.2, enter your own API key in **Settings → Models** to use online models. The previously built-in model service has been removed. When you upgrade, it and any custom entries that connect to the same service are deleted automatically, along with their saved keys (keys that other providers still use are kept). If your current model came from it, PaperStation switches to another model you've added; if you haven't added any, follow the prompt to add a model provider.

## What you can do in this release

- **Read and review.** Open a Word (.docx) file, LaTeX project, or PDF and have AI read the whole manuscript. Click a review comment to jump to the passage it refers to. You can also run a cross-review with several AI reviewers, or import reviews from a journal or adviser and work through them next to the manuscript.
- **Revise and save versions.** Discuss feedback with Pal, the assistant in the paper sidebar. Changes come as edit cards you accept or discard one by one; when you're happy, save the draft as a new version and compare versions.
- **Magic revise.** Let AI review and revise in rounds. Use author notes to set what it may change. The results page lists changes file by file across your LaTeX sources, and you can expand any item it left unchanged to see why.
- **Chat and Code Agent.** Ask a model questions in Chat. In Code Agent, pick a project folder and let AI work on the code. You can also connect Claude Code, Codex, or CodeBuddy if it's installed and signed in on your computer.
- **Skills.** Install a Skill on the Skills page, then type / in a chat to use it.

## System requirements

- **macOS.** For Macs with Apple silicon. This release has only been tested on macOS 26.1; other macOS versions haven't been tested yet.
- **Windows.** For x64 PCs. Tested on Windows 11 x64.
- **AI features.** In Settings, enter your own model provider's API key, or use a CLI that's installed and signed in on your computer. Minimum CLI versions: Claude Code 2.1.323, Codex 0.166.0, CodeBuddy 2.179.3. Online models need an internet connection.
- **LaTeX compilation.** Install a LaTeX toolchain, including `latexmk` and the TeX engine your project uses. Precise jumping between source and PDF also requires SyncTeX.

## Install

Download the installer for your system from the official PaperStation GitHub Releases page. If the installer isn't signed, you may see a system prompt the first time you open it. Make sure you downloaded it from the official page, then follow the steps for your system below.

- **macOS.** Open the `.dmg`, drag PaperStation into the Applications folder, then open it. If macOS says it can't verify the app, close the alert, open **System Settings → Privacy & Security**, click **Open Anyway** near the bottom, then confirm **Open** when asked. ([Apple Support](https://support.apple.com/102445))
- **Windows.** Double-click the `.exe` installer. If you see **Windows protected your PC**, click **More info**. If **Run anyway** appears, click it to continue. If your organization's policy blocks the installation, contact your administrator. ([Microsoft Learn](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/publish-first-app#step-6-handle-smartscreen-for-new-apps))

## Known limitations

- **LaTeX preview compiles outside the sandbox.** When you import a LaTeX project or save a version, the compile that builds the PDF preview doesn't run in the system sandbox (shell escape is turned off). Only open LaTeX projects you trust.
- **Word edit cards change text only.** Edit cards can only change text inside existing paragraphs. To split or merge paragraphs, change formatting or table structure, or replace images, use Word.
- **PDF-only manuscripts can't be written back.** You can read and review a PDF on its own, but writing changes back with edit cards or Magic revise needs the Word or LaTeX source.
- **Local agents in the Windows paper sidebar aren't sandboxed.** PaperStation doesn't add a system sandbox around them. What they can do depends on the CLI's own permission settings and on PaperStation's limits on paper actions.
- **CodeBuddy hasn't been tested on a real Windows machine yet.**
- **CodeBuddy isn't available in the Mac paper sidebar yet.** Use it from the Code Agent page. Also, local agents in the sidebar can only connect through port 443 or a proxy on your computer; if your network needs a direct connection to a remote proxy on another port, agents in the sidebar won't be able to connect.
- **Local CLI sign-in expires.** If the CLI can't refresh its sign-in, sign in again with that CLI in a terminal, then go back to PaperStation and try again.
- **No automatic updates.** When a new version is available, PaperStation shows a notice in the bottom-right corner. You can also click **Check for updates** in Settings. Click **Download** to get the new installer from the official GitHub Releases page and install it yourself. If your computer can only connect to the internet through a system proxy, you may not see the notice.
