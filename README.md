# Draw Steel — Tactical Director Assistant

Independent GM-only read-only advisor for Foundry VTT 14 and Draw Steel system 1.2.3.

## Installation

In Foundry Setup, choose **Add-on Modules → Install Module** and paste the manifest URL:

```text
https://github.com/vascosagramor/draw-steel-tactical-director-releases/releases/latest/download/module.json
```

Existing users can update the module. Enable it in the world as GM, open an encounter and press **Alt+T**. Alternatively use a Script macro:

```js
await game.modules.get('draw-steel-tactical-director').api.open();
```

## Scope

Version 0.3.3 — Turn State & Locked Plan. Choose Seguir este plano for an individual active NPC to pin a specific ordered script and original estimates, then execute and confirm each step manually. Live updates retain the script and flag changed circumstances; replanning retains confirmed action records. GM-local session ledger with manual baseline, extra Main, action recording, undo, Malice timing and local Draw Steel 1.2.3 ability-use observations. Chat card creation is evidence only, not proof of execution. No automatic combat changes, action deduction, movement classification, partial movement tracking, group support, persistence across browser reloads or multi-GM synchronization. Estimates and spatial routes remain conditional and are not fully revalidated after changes. Report schema 8. 130 automated tests passed; live Foundry validation pending. Diagnostic exports may contain private world data.

## Testing

Begin a single ungrouped Goblin Underboss activation before using any action, confirm the fresh start, select a support plan and verify the script stays fixed while using Malice, applying effects and moving. Confirm each step after execution. Check the pending costs and warnings, undo the last local record if needed, and abandon/replan to verify completed actions remain recorded. End the turn and verify the next activation starts with a new ledger. Export JSON schema 8. If the support plan is unavailable, first verify allies are within Burst 5 and the Malice balance and position allow the plan. Internal documentation, tests and private world reports are not distributed.

Not affiliated with Foundry VTT or MCDM.
