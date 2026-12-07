# PaperStation

[简体中文](README.zh.md) · [Release notes](RELEASE-NOTES.md)

PaperStation is a research and writing platform for the final steps before submitting a paper. Its AI reviewers read the full manuscript and anchor each comment to the relevant sentence. You can run cross-reviews, import feedback from journals and advisers, refine a manuscript with Magic revise, and work alongside Pal and Code Agent. PaperStation supports Word, LaTeX and PDF.

[PaperStation website](https://paperstation.app)

## Set up a model

You can enter your own API key for a provider such as DeepSeek or OpenAI, use PaperStation API, an API aggregator co-operated by PaperStation and its partners, with usage-based billing (get a key from the [PaperStation console](https://paperstationai.com)), or connect to a locally installed Claude Code, Codex or CodeBuddy that you have already signed in to.

## Install

Download the macOS (Apple silicon) or Windows (x64) installer from [GitHub Releases](https://github.com/saideao/PaperStation/releases). The official installer includes everything needed to start PaperStation.

- **macOS.** Open the disk image and drag PaperStation into Applications. Open the app once. If macOS blocks this release because Apple could not verify the developer, open **System Settings → Privacy & Security → Open Anyway**, then confirm. Use this approval only for the copy you downloaded from the official Releases page. [Apple Support](https://support.apple.com/102445)
- **Windows.** Open the downloaded installer. If Microsoft Defender SmartScreen shows **Windows protected your PC**, verify that the file came from the official Releases page. Choose **More info → Run anyway** if those options are available. If your device policy blocks the installer, contact your administrator. [Microsoft Support](https://support.microsoft.com/en-us/windows/security/windows-security/app-browser-control-in-the-windows-security-app)

## Build locally

On macOS or Windows, install Node.js 24.9 or newer and the pnpm version specified in `package.json`. The release source tree includes matching, precompiled workspace packages for the closed components.

```sh
pnpm install --frozen-lockfile
pnpm run dev:desktop
```

Run `pnpm run build` to build the application and run the type checks without opening the desktop window.

See [Contributing](CONTRIBUTING.md) for the contribution process.

## Licensing

The PaperStation application shell is available under [AGPL-3.0](LICENSE). DeepSeek Harness and other third-party components retain their original licenses. See the [DeepSeek Harness notice](licenses/LICENSE-DSH) and [Third-Party Notices](licenses/THIRD_PARTY_NOTICES.md).

The manuscript core and local CLI runtime are closed source. Their compiled packages are included with the installer and provided for local shell builds under the [proprietary component license](licenses/LICENSE-CORE.md). The PaperStation name, logo and Pal artwork are reserved and are outside the AGPL license.

[Privacy](PRIVACY.md) · [Security](SECURITY.md)
