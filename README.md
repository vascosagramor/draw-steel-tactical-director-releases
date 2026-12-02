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

Version 0.3.2 — Tactical Action Planner. Conditional turn plans for known Goblin Underboss support features: Get Reckless! with optional protection, ally range/native LOE and remaining activation indicator, Goblin Mode simulated speed boost and Swordplay. Standard melee Charge with fixed NPC Free Strike and Advance/Defend fallback for unsupported direct attacks. Independent plans with separate cost, damage, ally benefits and simulated remaining Malice; no common support-vs-damage ranking. Read-only. No generic buff interpreter, second Advance, squad support, action history, complete geometry, 3D or automatic execution. 112 automated tests passed; live validation pending. Diagnostic exports may contain private world data.

## Testing

With an ungrouped Goblin Underboss 8 squares from the heroes, two goblin allies within Burst 5, unobstructed square grid and 10 Malice, begin its turn and review the current-turn plans. Verify the conditional Goblin Mode branch, protected and unprotected Get Reckless! options, and standard Charge where a route exists. Change Malice to zero and test Dazed. Confirm no live mutation. Export JSON schema 7. Unsupported routes and timing remain conditional. Internal documentation, tests and private world reports are not distributed.

Not affiliated with Foundry VTT or MCDM.
