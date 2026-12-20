<p align="center">
  <img src=".github/logo.svg" width="128" height="128" alt="PaperStation 图标">
</p>

<h1 align="center">PaperStation</h1>

<p align="center"><b>一站式科研和写作平台，助力科研投稿最后一公里</b></p>

<p align="center">
  <img src="https://img.shields.io/badge/macOS-Apple%20芯片-111111?logo=apple&logoColor=white" alt="macOS Apple 芯片">
  <img src="https://img.shields.io/badge/Windows-x64-0078D4?logo=windows&logoColor=white" alt="Windows x64">
  <img src="https://img.shields.io/badge/许可-AGPL--3.0-6E56CF" alt="AGPL-3.0">
</p>

<p align="center">
  <a href="https://github.com/saideao/PaperStation/releases"><b>下载</b></a> ·
  <a href="https://paperstation.app">官网</a> ·
  <a href="RELEASE-NOTES.zh.md">发布说明</a> ·
  <a href="README.en.md">English</a>
</p>

---

PaperStation 把读稿、审稿、改稿和版本管理放进同一个桌面应用。AI 审稿人通读整篇稿件，每条意见都落到原文那一句；你在稿件旁边和助手 Pal 讨论，改动逐条采用或放弃，满意了再存成新版本。支持 Word、LaTeX 和 PDF。

## 能做什么

| | |
|---|---|
| **读稿和审稿** | 打开 Word（.docx）、LaTeX 项目或 PDF，让 AI 通读整篇稿件。点一条审稿意见，直接跳到它说的那段原文。 |
| **交叉审稿** | 请多位 AI 审稿人分别审同一篇稿件，对照着看他们的意见。 |
| **导入意见** | 导入期刊审稿意见或导师意见，在稿件旁边逐条处理。 |
| **改稿卡** | 在论文边栏和助手 Pal 讨论怎么改。改动以改稿卡的形式给出，一条条采用或放弃。 |
| **版本管理** | 改满意了把草稿存成新版本，不同版本之间可以比较。 |
| **魔法对改** | 让 AI 一轮轮审稿、改稿。用作者备注划定能改的范围；结果页按文件列出改动，没改的条目也能展开看原因。 |
| **对话和 Code Agent** | 在「对话」里直接向模型提问；在 Code Agent 页选一个项目文件夹，让 AI 帮你处理代码。 |
| **Skills** | 在 Skills 页安装 Skill，之后在对话里输入 `/` 就能用。 |

## 特点

- **三种稿件都能用**：Word、LaTeX、PDF。只有 PDF 的稿件可以阅读和审稿，要写回改动需要 Word 或 LaTeX 源文件。
- **意见落到原文**：每条审稿意见都对应稿件里的具体位置，不用自己去找是哪一句。
- **每一处改动由你决定**：AI 不会直接改你的稿件，改稿卡逐条确认；存过的版本随时能比较。
- **模型自己选**：填自己的 API key（如 DeepSeek、OpenAI），或者接入本机已登录的 Claude Code、Codex、CodeBuddy。
- **稿件留在你的电脑上**：论文文件保存在本机；只有调用你选的模型时，稿件内容才会发给那个模型服务。
- **macOS 和 Windows 都支持**，外壳代码以 AGPL-3.0 开源。

## 下载安装

在 [GitHub Releases](https://github.com/saideao/PaperStation/releases) 下载 macOS（Apple 芯片）或 Windows（x64）安装包。官方安装包包含运行 PaperStation 所需的组件。

- **macOS**：打开磁盘映像，把 PaperStation 拖到「应用程序」，先打开一次。如果系统提示无法验证开发者，确认下载自官方发布页，再打开「系统设置 → 隐私与安全性 → 仍要打开」并确认。 [Apple 支持](https://support.apple.com/102445)
- **Windows**：打开下载的安装程序。如果 Microsoft Defender SmartScreen 提示「Windows 已保护你的电脑」，请确认文件来自官方发布页。看到「更多信息 → 仍要运行」时，可以点选继续。若设备策略阻止安装，请联系管理员。 [Microsoft 支持](https://support.microsoft.com/en-us/windows/security/windows-security/app-browser-control-in-the-windows-security-app)

## 使用前准备一个模型

你可以填写自己的 API key，例如 DeepSeek 或 OpenAI，也可以接入本机已登录的 Claude Code、Codex 或 CodeBuddy。

## 加入微信交流群

扫码加入「PaperStation 科研交流站」微信群，反馈问题、交流使用心得、第一时间获取更新。

<p align="center">
  <img src=".github/wechat-group.jpg" width="260" alt="PaperStation 科研交流站微信群二维码">
</p>

> 群二维码每 7 天更新一次；如果已过期，请在 [Issues](https://github.com/saideao/PaperStation/issues) 留言，我们会尽快更新。

## TODO

- [ ] **Word 插件**：在 Word 里直接使用 PaperStation 审稿和改稿。

## 本地构建

在 macOS 或 Windows 上安装 Node.js 24.9 或更新版本，以及 `package.json` 指定版本的 pnpm。发布源码树附带与外壳版本配套的闭源组件编译产物。

```sh
pnpm install --frozen-lockfile
pnpm run dev:desktop
```

若只需构建应用并运行类型检查，执行 `pnpm run build` 即可，无需打开桌面窗口。

## 许可

PaperStation 外壳采用 [AGPL-3.0](LICENSE)。DeepSeek Harness 和其他第三方组件沿用各自的许可。见 [DeepSeek Harness 原版权声明](licenses/LICENSE-DSH)和[第三方许可清单](licenses/THIRD_PARTY_NOTICES.md)。

稿件核心和本机 CLI 运行层为闭源组件，编译产物随安装包分发，也可按[专有组件许可](licenses/LICENSE-CORE.md)用于本地构建外壳。PaperStation 名称、标志和 Pal 形象的权利保留，均在 AGPL 授权范围之外。
