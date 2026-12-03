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

Version 0.3.4 — Combat Memory. Combat Log and JSON schema 9 retain activation boundaries, selected plans, manual confirmations, undo/replanning, unconfirmed ability observations, warnings and compact observed Malice, position, Stamina, conditions and Speed changes. First/last observed activation values are not necessarily exact rule boundaries. Observations have no damage or resource causality attribution. Local GM browser session only; 3 observed scene/combat segments, 1200 events per segment and 150 combatant tokens per frame, with explicit retention counters. Native hook sampling continues when Advisor is closed or Auto off; no tactical search in lightweight sampling. Warnings sampled on full analysis only. No retroactive history, persistence across reload, multi-GM sync, complete event capture, automatic action deductions or new tactical rules. Locked Plan and manual action ledger remain. 141 automated tests passed; live Foundry validation pending. Export before reload; reports can contain private world data.

## Testing

Start a fresh encounter and an individual Goblin Underboss activation. Confirm the fresh start, select a support plan and manually confirm its steps after execution. Spend Malice, move, use the attack and change Stamina. Open Log after switching to Goblin Sniper, then after changing round. Check the previous activation, original plan and confirmation history remain. Close the Advisor or disable Auto, change a token and reopen Log to check lightweight observations. Export JSON schema 9 after ending combat, before reloading the browser. No actual combat state is mutated. Internal documentation, tests and private world reports are not distributed.

Not affiliated with Foundry VTT or MCDM.
