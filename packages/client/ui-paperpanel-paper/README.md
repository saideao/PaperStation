---
description: "PaperPanel paper page for the dsh web client: one paper's overview, board and reading view, with PDF pages and quote highlights."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-paperpanel-paper

English | [中文](README.zh.md)

## Summary

PaperPanel shows each paper (a Workspace in the sidebar's 「论文」 group) as a page in the main column. The page has a top bar with the breadcrumb, the Overview · Board · Read tabs, the version, and the Start review button. The Read tab renders the paper's pages with PDF.js — Word laid out by the LibreOffice kit, LaTeX compiled, PDF as is — and draws review-comment highlights from the PaperPanel locator, beside a 340px side panel for comments, advisor notes, personal notes and the assistant.

## Table of Contents

- [Use this package](#use-this-package)
- [Dev Note](#dev-note)

<a id="use-this-package"></a>
## Use this package

The ui-workspace paper layout emits `paperpanel/open-paper` when the user clicks a paper row; this plugin stores the paper, selects the `pp-paper` main panel and renders it. The pages come from `window.paperpanelPapers` in the PaperPanel desktop app (`pagePdf`, `placeQuotes`); outside it the page reports that the paper service is unavailable.

Conversation model-switch dividers use already loaded model names and fall back to the model ID when a name is unavailable.

Magic revise compares the starting revision with the selected round across the LaTeX project’s saved text files. A project with only its main text file keeps the line-by-line display.

<a id="dev-note"></a>
## Dev Note

The PDF.js runtime (`src/client/pdf/`) is copied from ui-sidebar-documentpreview and uses the same build-owned worker source and inlined assets, so no PDF.js data is fetched from the network.
