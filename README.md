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

Version 0.4.3 — Activation Integrity (experimental). Explicitly append unassigned movement evidence to an existing recorded Advance within the same activation without consuming another slot. Separate new Move and non-action classification remain available. Undo releases only the appended evidence; plan verification incorporates extensions before resolution, activation summary includes later extensions even after release. Director-declared alternate target on pending attack, original plan immutable; geometry sampled at confirmation, not proof of actual target, hit or Line of Effect. Structural activation budget checks and historical conflict assessments remain visible after plan resolution or release. Other Stamina observations retained without causal attribution. Equivalent offensive focus targets use expected fraction of current Stamina plus temporary as secondary criterion, not threat ranking. Spatial query utilization warning at 85%. Report schema 14. 201 automated tests passed; live Foundry validation pending. No exact movement cost, automatic action/target attribution, retroactive condition adjudication, squad coordination, joint simulation or world mutation. Memory is local and volatile; export before reload.

## Testing

In a test encounter pin the Underboss support script, confirm Goblin Mode, skip Get Reckless!, sample six squares and confirm Advance. Move one more square and explicitly choose Complementar Advance rather than another Move. Inspect one Move slot, seven sampled squares and possible excess relative to stable prepared Speed 5; undo and reclassify the last square. Declare Laash instead of Brood on pending Swordplay if appropriate; verify original target remains in the plan and declared target in the confirmation record. Confirm attack, inspect structural budget and historical conflicts in Log, then release the script or switch activation. Test the alternative classification as a second independent Move in a separate test and confirm structural budget conflict remains visible if a Main was also recorded. Export schema 14 before reload. Internal tests and private world reports are not distributed.

Not affiliated with Foundry VTT or MCDM.
