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

Version 0.4.2 — Action Reconciliation (experimental). Independent pending/completed/skipped step states, explicit out-of-order confirmation, observation classification and undo of local records. Movement observations remain unassigned until Director classification; stable sampled Speed comparison assumes a single movement only conditionally. No automatic action consumption or world mutation. Evidence sequence IDs prevent double attribution. Changed consistency and reconciliation assessments recorded on full analysis. Known Malice utility and isolated marginal Exploit Opening Edge estimates use a heuristic, not a rules mandate. Report schema 13. 195 automated tests passed; live Foundry validation pending. Local bounded browser-session memory, no persistent state, true movement-cost reconstruction, universal effects interpreter, squad coordination or joint simulation. Export before reload; reports may contain private world data.

## Testing

Pin an Underboss support plan and confirm Goblin Mode. In a test encounter leave prepared Speed at 5 and move seven squares before confirming Get Reckless! Check the unassigned displacement warning, reconcile Advance out of order, skip Get Reckless! if not used, and confirm Swordplay only after execution. Inspect remaining action budget and Malice; undo a local record and verify evidence becomes available again without reverting the world. Compare classification of Forced Movement without action consumption. Inspect Log for changed consistency and unresolved observations after switching activation. Review known Malice utility in Grupo. Export schema 13 before reload. Internal tests and private world reports are not distributed.

Not affiliated with Foundry VTT or MCDM.
