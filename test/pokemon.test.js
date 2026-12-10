'use strict';

require('./helpers/env');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const nbt = require('prismarine-nbt');
const pokemon = require('../src/services/pokemon');
const app = require('./helpers/app');
const { dataPath } = require('../src/storage/pathGuard');

let cookie;
test.before(async () => {
  await app.start();
  cookie = await app.adminCookie();
});
test.after(async () => {
  await app.stop();
});

// Simplified (nbt.simplify) shape of a real Cobblemon 1.8 party slot.
const mon = {
  Species: 'cobblemon:pikachu',
  FormId: 'normal',
  Level: 24,
  Gender: 'FEMALE',
  Shiny: 1,
  Nature: 'cobblemon:hasty',
  Ability: { AbilityIndex: 0, AbilityName: 'static' },
  CaughtBall: 'cobblemon:premier_ball',
  HeldItem: { id: 'cobblemon:exp_share', count: 1 },
  TeraType: 'cobblemon:electric',
  Friendship: 48,
  Health: 38,
  MoveSet: [{ RaisedPPStages: 0, MoveName: 'spark', MovePP: 14 }],
  IVs: { HyperTrained: {}, Base: { 'cobblemon:hp': 15, 'cobblemon:speed': 7 } },
  EVs: { 'cobblemon:attack': 3 },
  PokemonOriginalTrainer: '0ea9749a-f3eb-37b7-9a10-fbe7e6af7c00',
};

test('shapePokemon maps a Cobblemon compound', () => {
  const p = pokemon.shapePokemon(mon, 1);
  assert.equal(p.slot, 1);
  assert.equal(p.species, 'pikachu');
  assert.equal(p.form, null);
  assert.equal(p.level, 24);
  assert.equal(p.gender, 'female');
  assert.equal(p.shiny, true);
  assert.equal(p.nature, 'hasty');
  assert.equal(p.ability, 'static');
  assert.equal(p.heldItem, 'cobblemon:exp_share');
  assert.equal(p.ball, 'cobblemon:premier_ball');
  assert.equal(p.teraType, 'electric');
  assert.equal(p.ivs.hp, 15);
  assert.equal(p.ivs.attack, 0);
  assert.equal(p.evs.attack, 3);
  assert.deepEqual(p.moves, [{ name: 'spark', pp: 14 }]);
});

test('shapePokemon returns null for an empty slot', () => {
  assert.equal(pokemon.shapePokemon(undefined, 0), null);
  assert.equal(pokemon.shapePokemon({ BoxWallpaper: 'x' }, 0), null);
});

test('parseParty and parsePc read the Slot/Box layouts and skip empties', () => {
  assert.deepEqual(
    pokemon.parseParty({ SlotCount: 6, Slot0: mon, Slot3: mon }).map((p) => p.slot),
    [0, 3]
  );
  const boxes = pokemon.parsePc({ BoxCount: 2, Box0: { BoxWallpaper: 'x', Slot29: mon }, Box1: { BoxWallpaper: 'x' } });
  assert.equal(boxes.length, 2);
  assert.equal(boxes[0][0].slot, 29);
  assert.equal(boxes[1].length, 0);
});

test('GET /pokemon/trainer reads the party file from the active world', async () => {
  const sid = app.seedServer('srv_pk01');
  const uuid = 'abcdef01-2345-3678-9abc-def012345678';
  const file = dataPath('servers', sid, 'world', 'pokemon', 'playerpartystore', 'ab', `${uuid}.dat`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const root = nbt.comp({
    SlotCount: nbt.int(6),
    Slot0: nbt.comp({ Species: nbt.string('cobblemon:eevee'), Level: nbt.int(5) }),
  });
  fs.writeFileSync(file, zlib.gzipSync(nbt.writeUncompressed(root)));

  const r = await app.req('GET', `/api/servers/${sid}/pokemon/trainer/${uuid}`, { cookie });
  assert.equal(r.status, 200);
  assert.equal(r.json.trainer.party[0].species, 'eevee');
  assert.deepEqual(r.json.trainer.boxes, []);

  const missing = await app.req('GET', `/api/servers/${sid}/pokemon/trainer/abcdef01-2345-3678-9abc-def012345679`, {
    cookie,
  });
  assert.equal(missing.status, 404);

  const page = await app.req('GET', `/servers/${sid}/pokemon`, { cookie, headers: { Accept: 'text/html' } });
  assert.equal(page.status, 200);
  assert.match(page.text, /data-pokemon-root/);
  assert.match(page.text, /Pokémon<\/a>|Pokémon\s*<\/a>/);
});
