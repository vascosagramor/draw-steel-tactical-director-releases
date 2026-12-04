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

Version 0.3.5 — Execution Verification. Observational comparison of a pinned plan with sampled Malice decreases/increases, known Goblin Mode Speed evidence, ability invocations and accumulated geometric displacement. Get Reckless! Edge/protection remain explicitly unverified; manual confirmation does not prove effects. Temporal windows are not causal; unique ability observations can be matched across delayed confirmations. Movement is a sampled planar lower bound, not actual movement cost or proof of action type or legality. Original plan preserved; completed comparisons freeze at last confirmation, undo reduces confidence; historical comparisons in Log. JSON schema 10. Local, bounded browser-session memory. No automatic combat changes, complete path revalidation, universal effect interpreter, true remaining movement accounting, persistence or multi-GM synchronization. 154 automated tests passed, including a synthetic regression based on the reported Underboss scenario; live Foundry validation pending. Export before reload; full reports may contain private world data.

## Testing

Start a fresh Goblin Underboss activation and pin the support plan. Confirm each step after native execution. Compare Malice and Speed when applying Goblin Mode; compare the additional Malice for Get Reckless!; follow the movement route, then repeat with an intentional additional square in a test encounter. Check the observed movement, simulated allowance and potential divergence. Verify plan remains pinned and warnings are observational. End the activation and check Log; export schema 10 before reload. Repeat with correct resource spending and Speed and with delayed confirmations. Internal documentation, tests and private world reports are not distributed.

Not affiliated with Foundry VTT or MCDM.
