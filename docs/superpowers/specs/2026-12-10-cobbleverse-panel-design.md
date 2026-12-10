# Cobbleverse panel additions (fork `LOAD-13/minecraft-server-manager`, branch `cobbleverse`)

Base: upstream tag `v0.14.1` (the version running on the Raspberry Pi). Rule for every change:
reuse what the panel already has; no new dependencies.

## 1. Inventory layout

`views/partials/server/inventory.hbs`: stop placing Inventory and Ender Chest side by side
(`lg:grid-cols-[minmax(0,auto)_1fr]` squeezed the inventory card and clipped its slots). Stack
them: Inventory card (main 3x9, hotbar, armor + offhand) on top, Ender Chest card below.

## 2. Mod item icons

Today only `minecraft:*` items get a bundled icon; everything else shows a text abbreviation.

- `services/itemRegistry.js`: while scanning jars for lang files, also record which jar(s) ship
  `assets/<ns>/` (`registry.nsJars`, fingerprint bumped so cached registries rebuild).
- New `itemRegistry.getItemIcon(serverId, id)`: reads `assets/<ns>/models/item/<path>.json` from
  the namespace's jars (existing `pickZipEntries`), resolves the texture (`layer0`, else the block
  model's `all`/`side`/`front`/`texture`/`particle`/first texture, following `#refs`), falls back
  to `textures/item|block/<path>.png`, returns the PNG bytes (or null). In-memory LRU.
- Route `GET /api/servers/:id/inventory/icon/:ns/:path` streams it (long cache).
- `public/js/pages/inventory.js`: non-`minecraft:` items load that URL; on error the existing
  abbreviation stays. Animated strips (taller than wide) show the first frame.

## 3. Pokémon tab (Players: Roster | Inventory | Stats | Pokémon)

- Read-only. Same player picker as Inventory (players with a party or PC file).
- `services/pokemon.js`: parse `<world>/pokemon/playerpartystore/<xx>/<uuid>.dat` (`Slot0..5`)
  and `pcstore/<xx>/<uuid>.dat` (`BoxN.SlotM`) with `prismarine-nbt` (already a dependency).
  Shape per Pokémon: species, form, nickname, level, gender, shiny, nature, ability, held item,
  moves, IVs, EVs, friendship, caught ball, tera type, original trainer, health.
- Routes `GET /api/servers/:id/pokemon/players` and `GET /api/servers/:id/pokemon/:uuid`.
- UI: party row of 6 cards, PC box selector with a 30-slot grid; click a Pokémon for full detail.
  Sprites from Pokémon Showdown by species id; held item / ball icons via section 2's route.
  Shows the file's saved time (data is as of the last world save).

## 4. Server icon in the Minecraft server list

The existing panel icon upload (`POST /servers/:id/icon`) also copies PNG/JPEG/WebP uploads to
`<server>/.msm-server-icon.img` and sets env `ICON=/data/.msm-server-icon.img` +
`OVERRIDE_ICON=TRUE` (only once; itzg converts it to a 64x64 `server-icon.png` on every start).
The upload toast says it applies on the next server start.

## 5. Player heads for offline-mode players

`resolveSkin(uuid)` only asks Mojang, which has no profile for offline UUIDs. The skin routes
(`/skin`, `/skin-prefetch`, `/skin-image`) fall back to SkinRestorer's
`<world>/skinrestorer/<uuid>.json` (`value.value` is the same base64 textures blob Mojang returns,
decoded by the existing `decodeTextures`).

## Verification

Unit tests: Pokémon NBT shaping (fixture from a real party/PC file), item model → texture
resolution, SkinRestorer fallback. All repo gates: lint, format:check, typecheck, test, build.
Then deploy the image on the Pi and check each feature in the panel.

## Deploy

Build `msm-cobbleverse:<tag>` on the Pi from the fork, point
`/var/lib/casaos/apps/minecraft-server-manager/docker-compose.yml` at it (backup kept), recreate
the panel container. Data directory untouched; rollback = restore the compose backup.
