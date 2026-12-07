---
description: "PaperStation main chat Agent mode: Claude Code, Codex and CodeBuddy on this computer, through their own sessions and sign-in."
kind: "package-reference"
---

# @deepseek-ai/dsh-client-ui-paperpanel-native-agents

English | [中文](README.zh.md)

## Summary

In the main chat, PaperStation can act as the front end of a command-line agent on this computer — Claude Code, Codex or CodeBuddy — using the agent's own session, tools, permission modes and account. This package draws that mode: the 「Models / Local agents」 switch on the new-chat page, the agent panel with its text, thinking, tool rows, diffs and command output, the approval card, and stop.

## Table of Contents

- [Use this package](#use-this-package)
- [Dev Note](#dev-note)

<a id="use-this-package"></a>
## Use this package

Everything goes through `window.paperpanelNativeAgents.request(op, args)`, which the PaperStation desktop app exposes when `PAPERPANEL_NATIVE_AGENTS=1`. Without it (the Web build, or the switch off) the entry does not show. The panel re-reads the conversation's events from the Desktop Host by sequence number, so leaving the panel or reloading the window loses nothing.

The Code Agent page checks the selected Project’s terminal history in the background, at most once a minute per agent and folder. New drafts use the cached link state. Opening the link reads the current session list.

The Code Agent composer accepts up to four PNG, JPEG or WebP images from the Desktop file picker. Filenames remain visible on the sent message.

Desktop starts checking native agents when you enter Code Agent or open an Agent selector. The model menu can show its saved names, effort levels and options while the current settings load.

The Code Agent sidebar searches conversation titles and locally stored native messages through the Host. Legacy CLI conversations are searchable by title. Results include archived conversations and highlight the matching passage. Archive and unarchive change the local sidebar list, and an archive can be undone from its four-second notice.

The Code Agent page and paper sidebar show the same tool approval card. The bottom refusal button and Esc use the same action reported by the adapter. The header also offers Stop this turn when denying the tool can leave the turn running.

Claude Code plan choices use the action reported by the Desktop Host for localized labels and ordering. Choices without an action use the earlier option ID and kind rules. Unrecognized choices display the provider's label, and the last start choice becomes primary if none is recognized. Selecting a choice sends its original ID to the provider.

<a id="dev-note"></a>
## Dev Note

`src/fake/fake-bridge.ts` is a browser-only stand-in for the bridge used by tests and isolated test copies; the client entry never imports it. `src/client/contract.ts` mirrors the shared types until they are published as `@paperpanel/schemas/native-agents`.

The model route keeps the composer and model choice local until its first send. Changing the draft Project updates the destination for that send. The Desktop Host retires old model-only drafts in a one-time startup migration.
