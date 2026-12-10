'use strict';

// Read-only Cobblemon Pokémon API. Mounted at /api/servers/:id/pokemon
// (mergeParams carries :id down from the mount point).

const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const { makeJsonErrorHandler } = require('../middleware/jsonErrorHandler');
const httpError = require('../../utils/httpError');
const servers = require('../../services/servers');
const inventory = require('../../services/inventory');
const pokemon = require('../../services/pokemon');

const router = express.Router({ mergeParams: true });

/** @param {import('express').Request} req */
function requireServer(req) {
  const server = servers.getServer(String(req.params.id));
  if (!server) throw httpError(404, 'Server not found');
  return server;
}

// Same player list as the Inventory tab: everyone with saved player data.
router.get(
  '/players',
  asyncHandler(async (req, res) => {
    res.json({ ok: true, players: await inventory.listPlayersWithData(requireServer(req).id) });
  })
);

router.get(
  '/trainer/:uuid',
  asyncHandler(async (req, res) => {
    res.json({ ok: true, trainer: await pokemon.readTrainer(requireServer(req).id, String(req.params.uuid)) });
  })
);

router.use(makeJsonErrorHandler('pokemon-api'));

module.exports = router;
