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

Version 0.4.0 — Group Tactical Intelligence. Group tab with conditional priority among remaining individual activations, support-before-beneficiary opportunities, independent focus-fire choices under one shared bounded Malice budget, a free attack alternative and a support-first budget alternative. Outstanding pinned-plan costs conservatively deducted from future attack budget. Known Goblin Mode, Tiny Stabs, Exploit Opening and Staying Power scopes shown as alternative opportunities, not automatic effects or spending. No eligible opponent warning, Defend invocation verification with unverified defensive effect, remaining action display and manual Advance without invented route, separate activation-wide movement and action history. JSON schema 11. No joint pathfinding, combined damage probabilities, automatic side/initiative enforcement, universal effect interpretation, squads/captains, villain actions, actual movement-cost tracking, persistent memory or automatic execution. 167 automated tests passed; live validation pending. Export before reload; full reports may contain private world data.

## Testing

Include heroes or set opposing NPC factions explicitly in Ficha and add them to the combat. Start a mixed goblin/human encounter with ungrouped individual combatants. Inspect Grupo before selecting a monster activation; compare free attacks, paid focus-fire and support-first budgets. Pin a support plan and inspect future Malice after outstanding costs. Confirm each executed step manually; review remaining actions after completion and release the script to choose complementary actions without resetting the ledger. Verify Defend appears as observed if a native card was invoked; its effect remains unverified. Check activation-wide movement separately in Log. Test no opponents, zero Malice, and spent activations. Export schema 11 before reload. Internal documentation, tests and private world reports are not distributed.

Not affiliated with Foundry VTT or MCDM.
