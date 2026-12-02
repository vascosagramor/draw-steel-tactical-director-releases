# Draw Steel — Tactical Director Assistant

Public distribution repository for the independent Tactical Director Assistant module for Foundry VTT v14 and Draw Steel.

## Installation

In Foundry Setup, open **Add-on Modules → Install Module**, then paste the Manifest URL:

```text
https://github.com/vascosagramor/draw-steel-tactical-director-releases/releases/latest/download/module.json
```

Enable the module in a Draw Steel world as GM. Open a scene and press **Alt+T**, or run this script macro:

```js
await game.modules.get('draw-steel-tactical-director').api.open();
```

Version 0.2.0 (alpha) adds the experimental Basic Tactical Advisor: ranked single-target attack candidates, gross expected damage, geometric movement estimates, and a shared Malice catalog. Suggestions require GM review; no automatic actions, verified paths, squad handling or complete rules adjudication. Live advisor integration remains unverified. Diagnostic exports may contain private game data; review before sharing.

## Releases

The GitHub Actions release workflow packages the runtime snapshot in `package/` and publishes `module.json` and `module.zip` as release assets. The latest manifest remains stable; the download URL is version-specific. The runtime JavaScript is necessarily visible to module users; private development documents and tests are excluded. A version bump and reviewed runtime snapshot are required for each release. This repository is not affiliated with Foundry VTT or MCDM.
