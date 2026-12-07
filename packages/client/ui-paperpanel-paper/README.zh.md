---
description: "dsh 网页客户端的 PaperPanel 论文页：一篇论文的概览、看板和阅读视图，显示 PDF 页面和引文高亮。"
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-paperpanel-paper

[English](README.md) | 中文

## 概述

PaperPanel 把每篇论文（左栏「论文」组里的一个工作区）显示成主区的一页。顶栏有面包屑、概览 · 看板 · 阅读三个标签、版本号和「开始审稿」按钮。阅读标签用 PDF.js 画出论文页面——Word 由 LibreOffice 套件排版，LaTeX 编译，PDF 原样——并按 PaperPanel 定位器的结果画出审稿意见的高亮，右侧是 340px 的侧栏：意见、导师批注、我的标注和助手。

## 目录

- [使用](#use-this-package)
- [开发备注](#dev-note)

<a id="use-this-package"></a>
## 使用

ui-workspace 的论文布局在用户点论文行时发出 `paperpanel/open-paper`；本插件记下这篇论文，切到 `pp-paper` 主面板并显示它。页面来自 PaperPanel 桌面应用里的 `window.paperpanelPapers`（`pagePdf`、`placeQuotes`）；不在桌面应用里时，页面会说明论文服务不可用。

对话的模型切换分隔线使用已加载的模型名，缺少名称时显示型号 ID。

魔法对改按文件显示起始版本和选中轮次的 LaTeX 文本源文件差异。项目只有主文件时，继续显示逐行改动。

<a id="dev-note"></a>
## 开发备注

PDF.js 运行时（`src/client/pdf/`）从 ui-sidebar-documentpreview 复制而来，使用同一套构建期的 worker 源码和内嵌资源，不从网络取 PDF.js 数据。
