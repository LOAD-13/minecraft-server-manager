# Cobbleverse Panel Additions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Inventory layout fix, mod item icons, a read-only Pokémon tab, server-list icon upload and SkinRestorer heads, on top of MSM v0.14.1.

**Architecture:** Extend existing services (`itemRegistry`, `skins`) and the existing icon upload; add one small service (`pokemon`) + router + tab partial + page script that mirror the Inventory tab.

**Tech Stack:** Node 24 CommonJS, Express 5, Handlebars, prismarine-nbt, yauzl, Tailwind v4, esbuild, node:test.

## Global Constraints

- No new dependencies; reuse existing helpers (`pickZipEntries`, `decodeTextures`, `assertUuid`, `textComponentToString`, `inventory.listPlayersWithData`, `worlds.activeLevelName`).
- Every path under the data dir goes through `dataPath` (path guard).
- House copy style (CLAUDE.md): Title Case buttons/headings/tabs, sentences end with a period, no `-`/`—` sentence dashes.
- Gates before deploy: `pnpm run lint`, `format:check`, `typecheck`, `test`, `build`.
- Commits authored as LOAD-13, no AI attribution trailers.

---

### Task 1: Inventory layout

**Files:** Modify `views/partials/server/inventory.hbs:47-67`

- [ ] Replace the `grid gap-6 lg:grid-cols-[minmax(0,auto)_1fr]` wrapper with `grid gap-6` so the Inventory card spans the width and the Ender Chest card sits below it (drop `h-max`).
- [ ] `pnpm run build:css`, open the Inventory tab: 9 columns visible, no clipped slots.
- [ ] Commit `feat(inventory): stack ender chest below the inventory`.

### Task 2: Mod item icons

**Files:** Modify `src/services/itemRegistry.js`, `src/web/routes/inventory.js`, `public/js/pages/inventory.js`; Test `test/itemRegistry-core.test.js`

**Produces:** `itemRegistry.pickTexture(textures) -> string|null`, `itemRegistry.getItemIcon(serverId, id) -> Promise<Buffer|null>`, route `GET /api/servers/:id/inventory/icon/:ns/:path`.

- [ ] Test `pickTexture`:

```js
test('pickTexture prefers layer0, follows #refs, falls back to any texture', () => {
  assert.equal(itemRegistry.pickTexture({ layer0: 'cobblemon:item/poke_ball' }), 'cobblemon:item/poke_ball');
  assert.equal(itemRegistry.pickTexture({ particle: '#side', side: 'mod:block/x_side' }), 'mod:block/x_side');
  assert.equal(itemRegistry.pickTexture({ all: 'mod:block/y' }), 'mod:block/y');
  assert.equal(itemRegistry.pickTexture({ weird: 'mod:block/z' }), 'mod:block/z');
  assert.equal(itemRegistry.pickTexture({ a: '#a' }), null);
  assert.equal(itemRegistry.pickTexture(null), null);
});
```

- [ ] Run `node --test test/itemRegistry-core.test.js` → FAIL (`pickTexture` undefined).
- [ ] Implement in `itemRegistry.js`:
  - In `scanJar`, the `want` callback also records `assets/<ns>/` prefixes seen (`ASSET_NS_RE = /^assets\/([a-z0-9_.-]+)\//`) into a per-jar Set; after the scan push the jar name into `nsJars[ns]`. Store `registry.nsJars`; bump fingerprint prefix `v2` → `v3`.
  - `pickTexture(textures)`: keys `['layer0','all','side','front','texture','top','particle']` then any value, dereferencing `#key` up to 5 levels.
  - `getItemIcon(serverId, id)`: in-memory LRU (cap 2000) keyed `serverId|id`; reads `assets/<ns>/models/item/<path>.json` from `nsJars[ns]`, walks non-`minecraft:`/`builtin/` parents up to 4 levels until `pickTexture` hits, then reads the first existing of `[texture, textures/item/<path>.png, textures/block/<path>.png]` from the jars of that asset's namespace. Errors → `null` (logged at debug once per miss).
- [ ] Route in `routes/inventory.js`:

```js
router.get(
  '/icon/:ns/:path',
  asyncHandler(async (req, res, next) => {
    const ns = z
      .string()
      .regex(/^[a-z0-9_.-]{1,64}$/)
      .parse(req.params.ns);
    const itemPath = z
      .string()
      .regex(/^[a-z0-9_.-]{1,120}$/)
      .parse(req.params.path);
    const { server } = await loadContext(req);
    const png = await itemRegistry.getItemIcon(server.id, `${ns}:${itemPath}`);
    if (!png) return res.sendStatus(404);
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'private, max-age=86400');
    res.send(png);
  })
);
```

- [ ] `inventory.js` slotCell: modded ids load `/api/servers/${serverId}/inventory/icon/${ns}/${path}`; on error remove the img (abbreviation stays); on load, taller-than-wide images (animated strips) get `object-cover object-top`.
- [ ] Tests pass; commit `feat(inventory): show mod item textures`.

### Task 3: Pokémon tab

**Files:** Create `src/services/pokemon.js`, `src/web/routes/pokemon.js`, `views/partials/server/pokemon.hbs`, `public/js/pages/pokemon.js`, `test/pokemon.test.js`; Modify `src/web/routes/api.js` (mount), `src/web/routes/index.js` (tab).

**Produces:** `pokemon.shapePokemon(compound, slot)`, `pokemon.parseParty(root)`, `pokemon.parsePc(root)`, `pokemon.readTrainer(serverId, uuid) -> {uuid, party, boxes, lastModified}`; routes `GET /api/servers/:id/pokemon/players`, `GET /api/servers/:id/pokemon/trainer/:uuid`.

- [ ] Test (simplified NBT shaped like a real Cobblemon 1.8 party file):

```js
const mon = {
  Species: 'cobblemon:pikachu',
  FormId: 'normal',
  Level: 24,
  Gender: 'FEMALE',
  Shiny: 1,
  Nature: 'cobblemon:hasty',
  Ability: { AbilityName: 'static' },
  CaughtBall: 'cobblemon:premier_ball',
  HeldItem: { id: 'cobblemon:exp_share', count: 1 },
  TeraType: 'cobblemon:electric',
  Friendship: 48,
  Health: 38,
  MoveSet: [{ MoveName: 'spark', MovePP: 14 }],
  IVs: { Base: { 'cobblemon:hp': 15, 'cobblemon:speed': 7 } },
  EVs: { 'cobblemon:attack': 3 },
  PokemonOriginalTrainer: '0ea9749a-f3eb-37b7-9a10-fbe7e6af7c00',
};
test('shapePokemon maps a Cobblemon compound', () => {
  const p = pokemon.shapePokemon(mon, 1);
  assert.equal(p.species, 'pikachu');
  assert.equal(p.level, 24);
  assert.equal(p.gender, 'female');
  assert.equal(p.shiny, true);
  assert.equal(p.nature, 'hasty');
  assert.equal(p.ability, 'static');
  assert.equal(p.heldItem, 'cobblemon:exp_share');
  assert.equal(p.ivs.hp, 15);
  assert.equal(p.ivs.attack, 0);
  assert.equal(p.evs.attack, 3);
  assert.deepEqual(p.moves, [{ name: 'spark', pp: 14 }]);
  assert.equal(p.form, null);
});
test('parseParty and parsePc read Slot/Box layouts and skip empties', () => {
  assert.deepEqual(
    pokemon.parseParty({ SlotCount: 6, Slot0: mon, Slot3: mon }).map((p) => p.slot),
    [0, 3]
  );
  const boxes = pokemon.parsePc({ BoxCount: 2, Box0: { BoxWallpaper: 'x', Slot29: mon }, Box1: { BoxWallpaper: 'x' } });
  assert.equal(boxes.length, 2);
  assert.equal(boxes[0][0].slot, 29);
  assert.equal(boxes[1].length, 0);
});
```

- [ ] Run → FAIL (module missing). Implement `services/pokemon.js` (file path `<level>/pokemon/<store>/<uuid[0:2]>/<uuid>.dat`, 404 when neither file exists, 422 when unreadable). Run → PASS.
- [ ] Router `routes/pokemon.js` (`mergeParams`, `asyncHandler`, `makeJsonErrorHandler('pokemon-api')`); `/players` returns `inventory.listPlayersWithData`; `/trainer/:uuid` returns `readTrainer`. Mount in `api.js` next to inventory: `router.use('/servers/:id/pokemon', require('./pokemon'));`.
- [ ] `index.js`: add `'pokemon'` to `SERVER_TABS` and the Players group tabs (after `inventory`), `SUB_LABELS.pokemon = 'Pokémon'`.
- [ ] `pokemon.hbs`: player select (`#pk-player`), Refresh button, saved-time chip, Party grid (`#pk-party`, 6 cards), PC card with box select (`#pk-box`) + 30-slot grid (`#pk-pc`), detail card (`#pk-detail`), empty and loading states.
- [ ] `public/js/pages/pokemon.js`: fetch players → select first; render cards (Showdown sprite `https://play.pokemonshowdown.com/sprites/gen5[-shiny]/<id>.png`, fallback to the species initials), click → detail (nature, ability, held item with Task 2 icon, ball, tera type, friendship, moves, IV/EV table).
- [ ] Build + manual check; commit `feat(players): read-only Pokémon tab for Cobblemon servers`.

### Task 4: Server-list icon

**Files:** Modify `src/web/routes/api.js` (icon upload handler).

- [ ] After the panel icon is stored, for non-SVG uploads copy it to `dataPath('servers', id, '.msm-server-icon.img')`; if `env.ICON` is not `/data/.msm-server-icon.img`, `servers.updateServer(id, { env: { ...env, ICON: '/data/.msm-server-icon.img', OVERRIDE_ICON: 'TRUE' } })`. Response gains `serverListIcon: true`; settings toast mentions it applies on the next start.
- [ ] Commit `feat(settings): custom icon also sets the Minecraft server-list icon`.

### Task 5: SkinRestorer heads

**Files:** Modify `src/services/skins.js`, `src/web/routes/players.js`; Test `test/skins.test.js`

- [ ] Test `skinFromSkinRestorer({ value: { value: <base64 textures with SKIN url> } })` → `{ url, model: 'wide' }`; garbage → `null`.
- [ ] Implement `skinFromSkinRestorer(json)` (uses `decodeTextures`) and `skinRestorerSkin(serverId, uuid)` (reads `<level>/skinrestorer/<dashed uuid>.json`). In `players.js`, `/skin`, `/skin-prefetch` and `/skin-image` use `skinFor(serverId, uuid)` = Mojang result or SkinRestorer fallback.
- [ ] Commit `feat(players): show SkinRestorer skins for offline-mode players`.

### Task 6: Gates and deploy

- [ ] `pnpm run lint && pnpm run format:check && pnpm run typecheck && pnpm test && pnpm run build`.
- [ ] Push branch; on the Pi `git clone -b cobbleverse`, `docker build -t msm-cobbleverse:0.14.1-cv1 .`, back up the CasaOS compose, set `image: msm-cobbleverse:0.14.1-cv1`, recreate the panel container, check each feature in the browser-less way (API calls with curl + panel logs) and hand over to the user for a visual check.
