---
description: "PaperStation 主对话的 Agent 模式：用这台电脑上的 Claude Code、Codex 和 CodeBuddy，走它们自己的会话和登录。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-paperpanel-native-agents

[English](README.md) | 中文

## 概述

在主对话里，PaperStation 可以当这台电脑上命令行 Agent（Claude Code、Codex、CodeBuddy）的前端，用它们自己的会话、工具、权限模式和账号。这个包画这一模式：新对话页的「模型 / 本机 Agent」切换、Agent 面板里的文字、思考、工具行、diff 和命令输出、审批卡，以及停止。

## 目录

- [使用](#use-this-package)
- [开发备注](#dev-note)

<a id="use-this-package"></a>
## 使用

所有操作都经过 `window.paperpanelNativeAgents.request(op, args)`，PaperStation 桌面应用在 `PAPERPANEL_NATIVE_AGENTS=1` 时提供它。没有它（网页版，或开关关闭）时入口不出现。面板按序号从 Desktop Host 重读对话事件，所以离开面板或刷新窗口不会丢内容。

进入 Code Agent 页或切换 Project 时在后台检查终端历史，同一 Agent 和目录最多每分钟一次。新会话读取缓存决定是否显示链接，点击链接时读取最新会话列表。

进入 Code Agent 或打开 Agent 选择器时，桌面才开始检查本机 Agent。模型菜单会先显示上次保存的模型名、思考档和选项，同时更新当前设置。

Code Agent 左栏通过本机 Host 搜索会话标题和原生 Agent 的本地消息。旧 CLI 会话按标题搜索。结果包含已归档会话，并高亮匹配片段。归档和取消归档只改本机左栏列表。归档后可在四秒提示内撤销。

Code Agent 页和论文边栏共用工具审批卡。底部的拒绝按钮与 Esc 都执行适配层声明的同一动作。拒绝后可以继续时，卡片顶栏还提供「停止本轮」。

Claude Code 计划卡按桌面宿主提供的动作显示本地化文案并排列按钮。没有动作字段的选项沿用原来的 ID 和类型规则。未知选项保留供应方的名称，所有开始选项都无法识别时将最后一项设为主按钮。选中后将原选项 ID 交回供应方。

<a id="dev-note"></a>
## 开发备注

`src/fake/fake-bridge.ts` 是只在浏览器里用的假实现，给测试和隔离测试副本用，客户端入口从不导入它。`src/client/contract.ts` 在共享类型发布为 `@paperpanel/schemas/native-agents` 之前先照抄一份。

模型会话在首条消息发送前只保留本地输入和模型选择。切换草稿的 Project 会更新发送目的地。桌面 Host 在启动时做一次迁移，清理以前只有模型选择的空会话。
