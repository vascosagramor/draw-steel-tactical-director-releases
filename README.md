# Draw Steel — Tactical Director Assistant

Public distribution for the independent Tactical Director Assistant module.

## Installation

In Foundry Setup, choose **Add-on Modules → Install Module** and paste the manifest URL:

```text
https://github.com/vascosagramor/draw-steel-tactical-director-releases/releases/latest/download/module.json
```

Enable in a Draw Steel world as GM, open an encounter and press **Alt+T**. If the shortcut conflicts, use a Script macro:

```js
await game.modules.get('draw-steel-tactical-director').api.open();
```

## Scope

Version 0.3.0 is an experimental GM-only read-only advisor for Foundry VTT 14 and Draw Steel system 1.2.3. Adds structured damage and potency estimates, condition-aware roll modifiers, baseline action budgets, bounded square-grid terrestrial routes for 1x1 attackers, native collision and line-of-effect queries, and experimental region cost previews. All suggestions require Director review. Larger attackers, mixed elevation, cover, concealment, damaging terrain, squad rules, future-position flanking, action history and complete ability legality are not resolved. No live Foundry validation of this version has been completed. No automatic actions. Diagnostic reports may contain private game data; review before sharing.

## Testing

Create an encounter with a square grid, 1x1 monsters, equal elevation and ordinary walking movement. Test a clear ranged shot, a closed/open door, a wall detour, a blocked Charge, and a configured difficult-terrain region. Use Exportar JSON for diagnostics. Unsupported or incomplete routes are not a proof of illegality. Runtime files are public; internal documentation, tests and world reports are not distributed.

Not affiliated with Foundry VTT or MCDM.
