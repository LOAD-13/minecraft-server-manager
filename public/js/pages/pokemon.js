// Pokémon tab (Cobblemon servers): a read-only view of one trainer's party and
// PC boxes, picked from the same player list the Inventory tab uses. Sprites
// come from Pokémon Showdown by species id; held items and balls reuse the
// inventory icon route (textures read out of the mod jars).
import { toast } from '../lib/toast.js';
import { friendlyError } from '../lib/errors.js';
import { escapeHtml as esc } from '../lib/format.js';

const root = document.querySelector('[data-pokemon-root]');
if (root) init(root);

function init(root) {
  const serverId = root.dataset.serverId;
  const base = `/api/servers/${serverId}/pokemon`;
  const el = (id) => document.getElementById(id);
  const playerSel = el('pk-player');
  const boxSel = el('pk-box');
  let trainer = null;

  async function api(path) {
    const res = await fetch(base + path);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) throw new Error(data.error || friendlyError(res, { action: 'load the Pokémon' }));
    return data;
  }

  const pretty = (s) =>
    String(s || '')
      .split(':')
      .pop()
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());
  const showdownId = (s) => String(s || '').replace(/[^a-z0-9]/g, '');

  function spriteUrls(p) {
    const dir = p.shiny ? 'gen5-shiny' : 'gen5';
    const id = showdownId(p.species);
    const urls = [`https://play.pokemonshowdown.com/sprites/${dir}/${id}.png`];
    if (p.form) urls.unshift(`https://play.pokemonshowdown.com/sprites/${dir}/${id}-${showdownId(p.form)}.png`);
    return urls;
  }

  /** <img> that walks its fallback URLs, then leaves the species initials showing. */
  function sprite(p, cls) {
    const img = document.createElement('img');
    const urls = spriteUrls(p);
    img.className = `${cls} object-contain [image-rendering:pixelated]`;
    img.alt = '';
    img.loading = 'lazy';
    img.src = urls.shift();
    img.addEventListener('error', () => (urls.length ? (img.src = urls.shift()) : img.remove()));
    return img;
  }

  function itemIcon(id) {
    if (!id) return '';
    const [ns, p] = id.split(':');
    const src =
      ns === 'minecraft'
        ? `/icons/mc-items/${p}.png`
        : `/api/servers/${serverId}/inventory/icon/${encodeURIComponent(ns)}/${encodeURIComponent(p)}`;
    // No inline onerror: the CSP blocks inline handlers (wired in showDetail).
    return `<img src="${esc(src)}" alt="" data-pk-icon class="inline size-5 align-middle [image-rendering:pixelated]">`;
  }

  /** Clickable tile: sprite + level (+ name when `big`). */
  function tile(p, { big = false } = {}) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      'relative grid place-items-center rounded border border-line-strong bg-inset text-center transition hover:ring-2 hover:ring-diamond-400/60 focus-visible:ring-2 focus-visible:ring-diamond-400 ' +
      (big ? 'gap-1 p-2' : 'size-14');
    btn.dataset.tip = `${p.nickname || pretty(p.species)} · Lv. ${p.level}${p.shiny ? ' · Shiny' : ''}`;
    btn.innerHTML = `<span class="absolute inset-0 grid place-items-center text-[11px] font-semibold text-ink-faint">${esc(pretty(p.species).slice(0, 3).toUpperCase())}</span>`;
    btn.appendChild(sprite(p, big ? 'relative size-20' : 'relative size-12'));
    if (big) {
      const label = document.createElement('div');
      label.className = 'relative text-xs';
      label.innerHTML = `<div class="font-semibold">${p.shiny ? '<span class="text-warn">★</span> ' : ''}${esc(p.nickname || pretty(p.species))}</div><div class="text-ink-faint">Lv. ${esc(p.level)}</div>`;
      btn.appendChild(label);
    } else {
      btn.insertAdjacentHTML(
        'beforeend',
        `<span class="absolute bottom-0 right-0.5 text-[9px] font-bold">${esc(p.level)}</span>`
      );
    }
    btn.addEventListener('click', () => showDetail(p));
    return btn;
  }

  const STAT_LABELS = [
    ['hp', 'HP'],
    ['attack', 'Atk'],
    ['defence', 'Def'],
    ['special_attack', 'SpA'],
    ['special_defence', 'SpD'],
    ['speed', 'Spe'],
  ];

  function showDetail(p) {
    const d = el('pk-detail');
    const gender = p.gender === 'male' ? '♂' : p.gender === 'female' ? '♀' : '';
    const facts = [
      ['Nature', pretty(p.nature)],
      ['Ability', pretty(p.ability)],
      ['Held Item', p.heldItem ? `${itemIcon(p.heldItem)} ${esc(pretty(p.heldItem))}` : 'None'],
      ['Ball', p.ball ? `${itemIcon(p.ball)} ${esc(pretty(p.ball))}` : '-'],
      ['Tera Type', pretty(p.teraType)],
      ['Friendship', esc(p.friendship)],
      ['HP', esc(p.health)],
    ];
    d.innerHTML = `
      <div class="flex flex-wrap items-start gap-4">
        <div class="grid size-28 place-items-center rounded border border-line bg-inset" data-pk-sprite></div>
        <div class="min-w-0 flex-1">
          <h3 class="font-semibold">${p.shiny ? '<span class="text-warn">★</span> ' : ''}${esc(p.nickname || pretty(p.species))} <span class="text-ink-faint">${gender}</span></h3>
          <div class="text-sm text-ink-faint">${esc(pretty(p.species))}${p.form ? ` (${esc(pretty(p.form))})` : ''} · Lv. ${esc(p.level)}</div>
          <dl class="mt-3 grid grid-cols-1 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            ${facts.map(([k, v]) => `<div class="flex gap-2"><dt class="w-24 shrink-0 text-ink-faint">${k}</dt><dd>${k === 'Held Item' || k === 'Ball' ? v : esc(v)}</dd></div>`).join('')}
          </dl>
        </div>
      </div>
      <div class="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <div class="mb-1 eyebrow">Moves</div>
          <ul class="text-sm">${p.moves.map((m) => `<li>${esc(pretty(m.name))} <span class="text-ink-faint">· ${esc(m.pp)} PP</span></li>`).join('') || '<li class="text-ink-faint">None</li>'}</ul>
        </div>
        <div class="overflow-x-auto">
          <table class="table-base text-sm">
            <thead><tr><th></th>${STAT_LABELS.map(([, l]) => `<th>${l}</th>`).join('')}</tr></thead>
            <tbody>
              <tr><td class="text-ink-faint">IVs</td>${STAT_LABELS.map(([k]) => `<td>${esc(p.ivs[k])}</td>`).join('')}</tr>
              <tr><td class="text-ink-faint">EVs</td>${STAT_LABELS.map(([k]) => `<td>${esc(p.evs[k])}</td>`).join('')}</tr>
            </tbody>
          </table>
        </div>
      </div>`;
    d.querySelector('[data-pk-sprite]').appendChild(sprite(p, 'size-24'));
    for (const img of d.querySelectorAll('img[data-pk-icon]')) img.addEventListener('error', () => img.remove());
    d.classList.remove('hidden');
    d.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderBox() {
    const grid = el('pk-pc');
    grid.innerHTML = '';
    const mons = (trainer && trainer.boxes[Number(boxSel.value)]) || [];
    const bySlot = new Map(mons.map((p) => [p.slot, p]));
    for (let i = 0; i < 30; i++) {
      const p = bySlot.get(i);
      if (p) grid.appendChild(tile(p));
      else grid.insertAdjacentHTML('beforeend', '<div class="size-14 rounded border border-line bg-inset/40"></div>');
    }
  }

  function render() {
    const party = el('pk-party');
    party.innerHTML = '';
    for (const p of trainer.party) party.appendChild(tile(p, { big: true }));
    if (!trainer.party.length) party.innerHTML = '<p class="text-sm text-ink-faint">No Pokémon in the party.</p>';

    const keep = boxSel.value;
    boxSel.innerHTML = trainer.boxes
      .map((b, i) => `<option value="${i}">Box ${i + 1}${b.length ? ` (${b.length})` : ''}</option>`)
      .join('');
    const firstFull = trainer.boxes.findIndex((b) => b.length);
    boxSel.value = keep && trainer.boxes[Number(keep)] ? keep : String(Math.max(0, firstFull));
    renderBox();

    const total = trainer.party.length + trainer.boxes.reduce((n, b) => n + b.length, 0);
    el('pk-meta').innerHTML = [`Pokémon: ${total}`, `Saved: ${new Date(trainer.lastModified).toLocaleString()}`]
      .map((c) => `<span class="chip">${esc(c)}</span>`)
      .join('');
    el('pk-detail').classList.add('hidden');
  }

  function showState(state, message = '') {
    el('pk-loading').classList.toggle('hidden', state !== 'loading');
    el('pk-view').classList.toggle('hidden', state !== 'view');
    el('pk-empty').classList.toggle('hidden', state !== 'empty');
    if (state === 'empty') el('pk-empty').textContent = message;
  }

  async function loadTrainer() {
    if (!playerSel.value) return;
    showState('loading');
    try {
      trainer = (await api(`/trainer/${encodeURIComponent(playerSel.value)}`)).trainer;
      render();
      showState('view');
    } catch (err) {
      showState('empty', err.message);
    }
  }

  async function loadPlayers() {
    try {
      const { players } = await api('/players');
      if (!players.length) {
        playerSel.innerHTML = '<option value="">No players yet</option>';
        return showState('empty', 'No player data yet. Pokémon appear after the first trainer joins this server.');
      }
      playerSel.innerHTML = players
        .map((p) => `<option value="${esc(p.uuid)}">${esc(p.name || p.uuid)}</option>`)
        .join('');
      await loadTrainer();
    } catch (err) {
      toast(err.message, { kind: 'error' });
      showState('empty', err.message);
    }
  }

  playerSel.addEventListener('change', loadTrainer);
  boxSel.addEventListener('change', renderBox);
  el('pk-refresh').addEventListener('click', loadTrainer);
  loadPlayers();
}
