'use strict';

require('./helpers/env');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const app = require('./helpers/app');
const servers = require('../src/services/servers');
const { dataPath } = require('../src/storage/pathGuard');

// 1x1 transparent PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

let cookie;
test.before(async () => {
  await app.start();
  cookie = await app.adminCookie();
});
test.after(async () => {
  await app.stop();
});

test('a raster icon upload also becomes the Minecraft server-list icon', async () => {
  const sid = app.seedServer('srv_icon01');
  fs.mkdirSync(dataPath('servers', sid), { recursive: true });
  const form = new FormData();
  form.append('icon', new Blob([PNG], { type: 'image/png' }), 'icon.png');

  const r = await app.req('POST', `/api/servers/${sid}/icon`, { form, cookie });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.serverListIcon, true);
  assert.deepEqual(fs.readFileSync(dataPath('servers', sid, '.msm-server-icon.img')), PNG);
  const env = servers.getServer(sid).env;
  assert.equal(env.ICON, '/data/.msm-server-icon.img');
  assert.equal(env.OVERRIDE_ICON, 'TRUE');
});
