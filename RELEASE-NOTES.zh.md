# PaperStation 发布说明

[English](RELEASE-NOTES.md)

PaperStation 是一站式科研和写作平台，助力科研投稿最后一公里。读稿、审稿、改稿和管理版本，都在同一个桌面应用里完成。

## 0.1.2 有什么变化

- **只用自带 API Key：** 从 0.1.2 起，使用在线模型要在「设置 → 模型」里填入你自己的 API Key。原来内置的模型服务已经去掉，升级时它和连到同一服务的自定义条目会自动删除，保存的 key 也一起删掉（别的服务商还在用的 key 会保留）。如果你正在用的模型来自它，会自动换成你已添加的其他模型；一个都没有的话，按提示添加模型提供商就行。

## 这一版可以做什么

- **读稿和审稿：** 打开 Word（.docx）、LaTeX 项目或 PDF，让 AI 通读整篇稿件，点审稿意见就能跳到对应原文。还可以请多位 AI 审稿人交叉审稿，或者导入期刊、导师的意见，在稿件旁边逐条处理。
- **改稿和存版本：** 在论文边栏和助手 Pal 讨论意见。改动以改稿卡的形式给出，逐条采用或放弃，满意后把草稿存成新版本，不同版本之间可以比较。
- **魔法对改：** 让 AI 一轮轮审稿、改稿。可以在作者备注里划定能改的范围；结果页按文件列出各个 LaTeX 源文件的改动，没改的条目也能展开看原因。
- **对话和 Code Agent：** 在「对话」里直接向模型提问；在 Code Agent 页选一个项目文件夹，让 AI 帮你处理代码。也可以接入本机已安装并登录的 Claude Code、Codex 或 CodeBuddy。
- **Skills：** 在 Skills 页安装 Skill，之后在对话里输入 / 就能用。

## 系统要求

- **macOS：** 适用于 Apple 芯片的 Mac。本版只在 macOS 26.1 上测试过，其他 macOS 版本还没有测试。
- **Windows：** 适用于 x64 电脑，已在 Windows 11 x64 上测试过。
- **AI 功能：** 在「设置」里填入你自己的模型 API key，或者使用本机已安装并登录的 CLI。CLI 最低版本：Claude Code 2.1.323、Codex 0.166.0、CodeBuddy 2.179.3。使用在线模型需要联网。
- **LaTeX 编译：** 本机需要装好 LaTeX 工具链，包括 `latexmk` 和你的项目用到的 TeX 引擎。要在源码和 PDF 之间精确跳转，还需要 SyncTeX。

## 安装

从 PaperStation 官方 GitHub Releases 页面下载对应系统的安装包。如果安装包没有签名，第一次打开时可能会出现系统提示。请先确认安装包是从官方页面下载的，再按下面对应系统的步骤操作。

- **macOS：** 打开 `.dmg`，把 PaperStation 拖进「应用程序」文件夹，然后打开它。如果系统提示无法验证这个 App，先关掉提示，再打开「系统设置 → 隐私与安全性」，在页面下方点「仍要打开」，然后按提示确认打开。（[Apple 支持](https://support.apple.com/102445)）
- **Windows：** 双击 `.exe` 安装程序。如果出现「Windows 已保护你的电脑」，点「更多信息」；如果这时出现「仍要运行」，点它继续安装。如果电脑的管理策略不允许安装，请联系管理员。（[Microsoft Learn](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/publish-first-app#step-6-handle-smartscreen-for-new-apps)）

## 已知限制

- **LaTeX 预览编译不在沙箱里：** 导入 LaTeX 项目或存版本时，生成 PDF 预览的编译不在系统沙箱里运行（已关闭 shell escape）。请只打开你信任的 LaTeX 项目。
- **Word 改稿卡只改文字：** 改稿卡只能改现有段落里的文字。拆分或合并段落、改格式、改表格结构、换图片，请在 Word 里做。
- **只有 PDF 时不能写回：** 只有 PDF 的稿件可以阅读和审稿；要用改稿卡或魔法对改把改动写回稿件，需要 Word 或 LaTeX 源文件。
- **Windows 论文边栏里的本机 Agent 不在沙箱里：** PaperStation 不会给它额外加系统沙箱。它能做什么，取决于这个 CLI 自己的权限设置，以及 PaperStation 对论文操作的限制。
- **Windows 上的 CodeBuddy 还没有经过实机测试。**
- **Mac 论文边栏暂时不能用 CodeBuddy：** 请到 Code Agent 页使用。另外，边栏里的本机 Agent 只能通过 443 端口或本机代理联网；如果你的网络需要直连其他端口的远程代理，边栏里的 Agent 会连不上。
- **本机 CLI 登录过期：** 如果 CLI 刷新登录失败，请在终端里用这个 CLI 重新登录，再回到 PaperStation 重试。
- **没有自动更新：** 有新版本时，软件会在右下角提醒，也可以在「设置」里点「检查更新」。点「去下载」后，从官方 GitHub Releases 页面下载新的安装包自己安装。如果电脑只能通过系统代理上网，可能收不到提醒。
