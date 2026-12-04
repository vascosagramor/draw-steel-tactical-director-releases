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

Version 0.4.1 — Tactical Consistency. Compare sampled geometric movement against simulated allowance and stable prepared Speed separately; uncertain or changed Speed is not treated as a measured allowance. Read-only next-step geometry/budget checks preserve the selected script; conditional alternate routes are separate options, not an automatic reroute. No fresh Advance budget assumed after movement observed in a pending planned step. Missing Goblin Mode premise and previous observed excess remain visible; observed use in the current round conservatively suppresses another hypothetical boost. Off-route attack with current reach/Line of Effect can remain geometrically compatible. Action-conversion opportunity costs, minion second Move labels, Malice deficit and tied focus targets. Individual ungrouped minions may get approach and fixed-damage Charge fallback; shown separately from focus-fire allocation. JSON schema 12. No full path revalidation, universal effect interpretation, true remaining movement accounting, causal attribution, squads/captains, positional-risk scoring, joint simulation, persistent memory or automatic execution. 183 automated tests passed; live Foundry validation pending. Export before reload; full reports may contain private world data.

## Testing

Use the mixed goblin/human encounter with two heroes. Pin the Underboss support plan before acting. In a test encounter, compare applying Goblin Mode correctly with leaving prepared Speed unchanged; inspect the pending Advance warning, then sample seven squares with recorded Speed 5. Confirm the steps and check the separate simulated and observed comparisons. Deviate from the original destination while remaining in Swordplay reach with Line of Effect; verify the script remains pinned and geometry is compatible. Repeat with blocked Line of Effect or out-of-range target. Abandon/replan after Move and Maneuver; check an additional Advance is distinguished from a normal Main Action. Inspect individual Human Guard approach/Charge options in Grupo and Advisor. Compare tied focus targets and zero-Malice deficits. Export schema 12 before reload. Internal documentation, tests and private world reports are not distributed.

Not affiliated with Foundry VTT or MCDM.
