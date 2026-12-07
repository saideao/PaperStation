# PaperStation

[English](README.md) · [发布说明](RELEASE-NOTES.zh.md)

PaperStation 是一站式科研和写作平台，助力科研投稿最后一公里。AI 审稿人读完整篇稿件，每条意见落到原文那一句；还有交叉审稿、导入期刊和导师意见、魔法对改，以及论文旁的助手 Pal 和 Code Agent。支持 Word、LaTeX 和 PDF。

[PaperStation 官网](https://paperstation.app)

## 使用前准备一个模型

你可以填写自己的 API key，例如 DeepSeek 或 OpenAI，或使用 PaperStation API（PaperStation 合作运营的 API 聚合站，按用量计费，key 在 [PaperStation 控制台](https://paperstationai.com) 获取），也可以接入本机已登录的 Claude Code、Codex 或 CodeBuddy。

## 安装

在 [GitHub Releases](https://github.com/saideao/PaperStation/releases) 下载 macOS（Apple 芯片）或 Windows（x64）安装包。官方安装包包含运行 PaperStation 所需的组件。

- **macOS**：打开磁盘映像，把 PaperStation 拖到「应用程序」，先打开一次。如果系统提示无法验证开发者，确认下载自官方发布页，再打开「系统设置 → 隐私与安全性 → 仍要打开」并确认。 [Apple 支持](https://support.apple.com/102445)
- **Windows**：打开下载的安装程序。如果 Microsoft Defender SmartScreen 提示「Windows 已保护你的电脑」，请确认文件来自官方发布页。看到「更多信息 → 仍要运行」时，可以点选继续。若设备策略阻止安装，请联系管理员。 [Microsoft 支持](https://support.microsoft.com/en-us/windows/security/windows-security/app-browser-control-in-the-windows-security-app)

## 本地构建

在 macOS 或 Windows 上安装 Node.js 24.9 或更新版本，以及 `package.json` 指定版本的 pnpm。发布源码树附带与外壳版本配套的闭源组件编译产物。

```sh
pnpm install --frozen-lockfile
pnpm run dev:desktop
```

若只需构建应用并运行类型检查，执行 `pnpm run build` 即可，无需打开桌面窗口。

提交改动前，请阅读[贡献说明](CONTRIBUTING.md)。

## 许可

PaperStation 外壳采用 [AGPL-3.0](LICENSE)。DeepSeek Harness 和其他第三方组件沿用各自的许可。见 [DeepSeek Harness 原版权声明](licenses/LICENSE-DSH)和[第三方许可清单](licenses/THIRD_PARTY_NOTICES.md)。

稿件核心和本机 CLI 运行层为闭源组件，编译产物随安装包分发，也可按[专有组件许可](licenses/LICENSE-CORE.md)用于本地构建外壳。PaperStation 名称、标志和 Pal 形象的权利保留，均在 AGPL 授权范围之外。

[隐私说明](PRIVACY.md) · [安全问题报告](SECURITY.md)
