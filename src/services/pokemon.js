'use strict';

// Read-only view of a Cobblemon player's Pokémon: the party file
// (<world>/pokemon/playerpartystore/<xx>/<uuid>.dat, Slot0..5) and the PC
// (<world>/pokemon/pcstore/<xx>/<uuid>.dat, BoxN.SlotM). Both are gzip'd NBT,
// written by the server on world save, so an online player's data is as of
// the last save - the same contract as the Inventory tab.

const fsp = require('node:fs/promises');
const nbt = require('prismarine-nbt');
const httpError = require('../utils/httpError');
const { dataPath } = require('../storage/pathGuard');
const { assertUuid, textComponentToString } = require('./inventory/nbt');

const STATS = ['hp', 'attack', 'defence', 'special_attack', 'special_defence', 'speed'];
const PARTY_SIZE = 6;
const BOX_SIZE = 30;

/** "cobblemon:hasty" -> "hasty". @param {unknown} v */
function stripNs(v) {
  return typeof v === 'string' ? v.replace(/^[a-z0-9_.-]+:/, '') : null;
}

/** @param {any} src cobblemon:<stat> -> number map */
function statBlock(src) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const s of STATS) out[s] = Number((src && src[`cobblemon:${s}`]) ?? 0);
  return out;
}

/**
 * One simplified Cobblemon Pokémon compound -> the panel's shape (null for an empty slot).
 * @param {any} p
 * @param {number} slot
 */
function shapePokemon(p, slot) {
  if (!p || typeof p !== 'object' || typeof p.Species !== 'string') return null;
  const held =
    p.HeldItem && typeof p.HeldItem.id === 'string' && p.HeldItem.id !== 'minecraft:air' ? p.HeldItem.id : null;
  return {
    slot,
    species: stripNs(p.Species),
    form: p.FormId && p.FormId !== 'normal' ? String(p.FormId) : null,
    nickname: p.Nickname ? textComponentToString(p.Nickname) : null,
    level: Number(p.Level) || 1,
    gender: typeof p.Gender === 'string' ? p.Gender.toLowerCase() : null,
    shiny: Boolean(p.Shiny),
    nature: stripNs(p.Nature),
    ability: (p.Ability && p.Ability.AbilityName) || null,
    heldItem: held,
    ball: typeof p.CaughtBall === 'string' ? p.CaughtBall : null,
    teraType: stripNs(p.TeraType),
    friendship: Number(p.Friendship ?? 0),
    health: Number(p.Health ?? 0),
    moves: (Array.isArray(p.MoveSet) ? p.MoveSet : [])
      .filter((m) => m && m.MoveName)
      .map((m) => ({ name: String(m.MoveName), pp: Number(m.MovePP ?? 0) })),
    ivs: statBlock(p.IVs && p.IVs.Base),
    evs: statBlock(p.EVs),
    originalTrainer: p.PokemonOriginalTrainerName || p.PokemonOriginalTrainer || null,
  };
}

/** @param {any} root simplified party file */
function parseParty(root) {
  const out = [];
  for (let i = 0; i < PARTY_SIZE; i++) {
    const p = shapePokemon(root && root[`Slot${i}`], i);
    if (p) out.push(p);
  }
  return out;
}

/** @param {any} root simplified PC file -> one array of Pokémon per box */
function parsePc(root) {
  const boxes = [];
  const count = Number(root && root.BoxCount) || 0;
  for (let b = 0; b < count; b++) {
    const box = root[`Box${b}`] || {};
    const mons = [];
    for (let s = 0; s < BOX_SIZE; s++) {
      const p = shapePokemon(box[`Slot${s}`], s);
      if (p) mons.push(p);
    }
    boxes.push(mons);
  }
  return boxes;
}

/** @param {string} serverId @param {string} store @param {string} uuid */
function storeFile(serverId, store, uuid) {
  const server = require('./servers').getServer(serverId);
  if (!server) throw httpError(404, 'Server not found');
  const level = require('./worlds').activeLevelName(server);
  return dataPath('servers', serverId, level, 'pokemon', store, uuid.slice(0, 2), `${uuid}.dat`);
}

/** @param {string} file @returns {Promise<{root: any, mtime: number} | null>} */
async function readStore(file) {
  let stat;
  try {
    stat = await fsp.stat(file);
  } catch {
    return null; // this player has no file for this store yet
  }
  try {
    const { parsed } = await nbt.parse(await fsp.readFile(file));
    return { root: nbt.simplify(parsed), mtime: stat.mtimeMs };
  } catch {
    throw httpError(422, "That player's Pokémon data could not be read. It may be from an incompatible version.");
  }
}

/**
 * Party + PC boxes for one player.
 * @param {string} serverId
 * @param {string} rawUuid
 */
async function readTrainer(serverId, rawUuid) {
  const uuid = assertUuid(rawUuid);
  const party = await readStore(storeFile(serverId, 'playerpartystore', uuid));
  const pc = await readStore(storeFile(serverId, 'pcstore', uuid));
  if (!party && !pc) throw httpError(404, 'This player has no Pokémon yet.');
  return {
    uuid,
    party: party ? parseParty(party.root) : [],
    boxes: pc ? parsePc(pc.root) : [],
    lastModified: Math.max(party ? party.mtime : 0, pc ? pc.mtime : 0),
  };
}

module.exports = { readTrainer, shapePokemon, parseParty, parsePc };
