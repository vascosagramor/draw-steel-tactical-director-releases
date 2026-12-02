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

Version 0.3.1 — Advisor UX: four separate tabs, visible expected damage and Stamina loss, action/target/cost/movement cards and expandable tier and route details. The current monster receives a separate conditional full-turn preview even after initiative is decremented. Verify the actual remaining actions; the module does not track action use. Future activations are ranked separately. The rules and bounded spatial estimates remain experimental, and squad/group support, cover, concealment, large attackers, 3D and actual action history are incomplete. No combat state is modified. Diagnostic exports may contain private world data.

## Testing

Start the turn of a single ungrouped monster, open Advisor and verify the current-turn card is separate from upcoming activations. Check the visible expected damage and expand the tier breakdown. Test tab navigation and automatic updates, then export JSON (schema 6). The 103 automated tests passed; live UI and active-turn behavior still require validation. No route in the supported subset does not prove impossibility. Internal documentation, tests and world reports are not distributed.

Not affiliated with Foundry VTT or MCDM.
