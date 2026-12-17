// Page glue: setup screen, keyboard, mouse and touch, the turn loop, shop and scores.
(function (root) {
  'use strict';
  const C = root.Crumble;
  const Game = C.game;
  const AI = C.ai;
  const Weapons = C.weapons;
  const Physics = C.physics;
  const Audio = C.audio;

  const $ = (id) => document.getElementById(id);
  const canvas = $('game');
  const renderer = C.render.createRenderer(canvas);

  const BEETLE_NAMES = ['Ivy', 'Bramble', 'Thistle', 'Nettle', 'Clover', 'Sorrel'];
  const COLOR_NAMES = ['Ember', 'Sky', 'Pollen', 'Fern', 'Plum', 'Blossom', 'Lagoon', 'Chalk'];
  const SKILL_LABELS = { rookie: 'Rookie', gunner: 'Gunner', veteran: 'Veteran', ace: 'Ace' };
  const STORE_KEY = 'crumblecrag.setup';

  let game = null;
  let lastSetup = null;
  let time = 0;
  let lastFrame = performance.now();
  let aiTurn = null;
  let roundOverTimer = 0;
  let shopQueue = [];
  let bannerTimer = 0;
  let dragging = false;
  const held = {}; // action -> seconds held
  let moveAcc = 0;

  // ---------- setup screen ----------

  function defaultSetup() {
    return {
      players: [
        { name: 'Ivy', type: 'human', skill: 'gunner', color: Game.COLORS[0] },
        { name: 'Bramble', type: 'cpu', skill: 'gunner', color: Game.COLORS[1] },
        { name: 'Thistle', type: 'cpu', skill: 'veteran', color: Game.COLORS[2] },
      ],
      rounds: 5,
      startMoney: 10000,
      wind: 'breezy',
      windShifts: true,
      gravity: 'normal',
      walls: 'open',
      terrain: 'random',
    };
  }

  function loadSetup() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        if (s && Array.isArray(s.players) && s.players.length >= 2) return Object.assign(defaultSetup(), s);
      }
    } catch (e) {
      /* ignore */
    }
    return defaultSetup();
  }

  function saveSetup(s) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(s));
    } catch (e) {
      /* ignore */
    }
  }

  let setupPlayers = [];

  function renderPlayerRows() {
    const wrap = $('player-rows');
    wrap.innerHTML = '';
    setupPlayers.forEach((p, i) => {
      const row = document.createElement('div');
      row.className = 'player-row';

      const sw = document.createElement('button');
      sw.type = 'button';
      sw.className = 'swatch';
      sw.style.background = p.color;
      sw.style.padding = '0';
      const ci = Math.max(0, Game.COLORS.indexOf(p.color));
      sw.title = `Colour: ${COLOR_NAMES[ci]} (tap to change)`;
      sw.setAttribute('aria-label', sw.title);
      sw.onclick = () => {
        const used = setupPlayers.map((q) => q.color);
        let k = Game.COLORS.indexOf(p.color);
        for (let n = 0; n < Game.COLORS.length; n++) {
          k = (k + 1) % Game.COLORS.length;
          if (!used.includes(Game.COLORS[k])) break;
        }
        p.color = Game.COLORS[k];
        renderPlayerRows();
      };

      const name = document.createElement('input');
      name.type = 'text';
      name.maxLength = 12;
      name.value = p.name;
      name.setAttribute('aria-label', `Beetle ${i + 1} name`);
      name.oninput = () => (p.name = name.value);

      const type = document.createElement('select');
      type.setAttribute('aria-label', `Beetle ${i + 1} player`);
      type.innerHTML = '<option value="human">Human</option><option value="cpu">Computer</option>';
      type.value = p.type;
      type.onchange = () => {
        p.type = type.value;
        renderPlayerRows();
      };

      const skill = document.createElement('select');
      skill.className = 'skill';
      skill.setAttribute('aria-label', `Beetle ${i + 1} skill`);
      skill.innerHTML = Game.SKILLS.map((s) => `<option value="${s}">${SKILL_LABELS[s]}</option>`).join('');
      skill.value = p.skill;
      skill.disabled = p.type !== 'cpu';
      skill.style.visibility = p.type === 'cpu' ? 'visible' : 'hidden';
      skill.onchange = () => (p.skill = skill.value);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = '✕';
      remove.title = 'Remove this beetle';
      remove.setAttribute('aria-label', `Remove beetle ${i + 1}`);
      remove.disabled = setupPlayers.length <= 2;
      remove.onclick = () => {
        setupPlayers.splice(i, 1);
        renderPlayerRows();
      };

      row.append(sw, name, type, skill, remove);
      wrap.appendChild(row);
    });
    $('add-player').disabled = setupPlayers.length >= 6;
  }

  function showSetup() {
    hideAll();
    game = null;
    const s = lastSetup || loadSetup();
    setupPlayers = s.players.map((p) => Object.assign({}, p));
    $('opt-rounds').value = s.rounds;
    $('opt-money').value = String(s.startMoney);
    $('opt-wind').value = s.wind;
    $('opt-shifts').checked = !!s.windShifts;
    $('opt-gravity').value = s.gravity;
    $('opt-walls').value = s.walls;
    $('opt-terrain').value = s.terrain;
    renderPlayerRows();
    $('setup').hidden = false;
    $('hud').hidden = true;
    $('controls').hidden = true;
  }

  function readSetup() {
    const rounds = Math.max(1, Math.min(20, parseInt($('opt-rounds').value, 10) || 5));
    return {
      players: setupPlayers.map((p, i) => ({
        name: (p.name || '').trim() || BEETLE_NAMES[i] || `Beetle ${i + 1}`,
        type: p.type,
        skill: p.skill,
        color: p.color,
      })),
      rounds,
      startMoney: parseInt($('opt-money').value, 10) || 0,
      wind: $('opt-wind').value,
      windShifts: $('opt-shifts').checked,
      gravity: $('opt-gravity').value,
      walls: $('opt-walls').value,
      terrain: $('opt-terrain').value,
    };
  }

  function startGame(setup) {
    lastSetup = setup;
    saveSetup(setup);
    const opts = Object.assign({}, setup, { seed: (Math.random() * 2 ** 31) >>> 0 });
    delete opts.players;
    game = Game.createGame(opts, setup.players);
    Audio.resume();
    beginRound();
  }

  function beginRound() {
    hideAll();
    Game.startRound(game);
    aiTurn = null;
    roundOverTimer = 0;
    $('hud').hidden = false;
    $('controls').hidden = false;
  }

  function hideAll() {
    for (const id of ['setup', 'roundover', 'shop', 'gameover', 'pause']) $(id).hidden = true;
  }

  // ---------- banner ----------

  function showBanner(text, seconds) {
    const b = $('banner');
    b.textContent = text;
    b.hidden = false;
    bannerTimer = seconds || 1.5;
  }

  // ---------- turns ----------

  function isHumanTurn() {
    return game && game.phase === 'aim' && !game.paused && Game.current(game).type === 'human';
  }

  function doFire() {
    if (!isHumanTurn()) return;
    Audio.resume();
    Game.fire(game);
  }

  function nudge(action, amount) {
    if (!isHumanTurn()) return;
    const p = Game.current(game);
    switch (action) {
      case 'angleUp':
        Game.setAngle(game, p.angle + amount);
        break;
      case 'angleDown':
        Game.setAngle(game, p.angle - amount);
        break;
      case 'powerUp':
        Game.setPower(game, p.power + amount * 10);
        break;
      case 'powerDown':
        Game.setPower(game, p.power - amount * 10);
        break;
      default:
        break;
    }
  }

  function handleHeld(dt, fine) {
    if (!isHumanTurn()) return;
    const p = Game.current(game);
    for (const action of Object.keys(held)) {
      held[action] += dt;
      const t = held[action];
      if (action === 'moveLeft' || action === 'moveRight') {
        moveAcc += dt * 40;
        while (moveAcc >= 1) {
          moveAcc -= 1;
          Game.moveTank(game, action === 'moveLeft' ? -1 : 1);
        }
        continue;
      }
      if (t < 0.25) continue;
      const speedUp = Math.min(3, 1 + (t - 0.25) * 1.5);
      const angleRate = (fine ? 6 : 30) * speedUp;
      const powerRate = (fine ? 50 : 260) * speedUp;
      if (action === 'angleUp') Game.setAngle(game, p.angle + angleRate * dt);
      if (action === 'angleDown') Game.setAngle(game, p.angle - angleRate * dt);
      if (action === 'powerUp') Game.setPower(game, p.power + powerRate * dt);
      if (action === 'powerDown') Game.setPower(game, p.power - powerRate * dt);
    }
  }

  function startHold(action) {
    if (held[action] != null) return;
    held[action] = 0;
    moveAcc = 1; // first crawl step happens at once
    nudge(action, 1);
  }

  function stopHold(action) {
    delete held[action];
  }

  function stopAllHolds() {
    for (const k of Object.keys(held)) delete held[k];
  }

  function runComputerTurn(dt) {
    const p = Game.current(game);
    if (!aiTurn || aiTurn.playerId !== p.id || aiTurn.turn !== game.turnCount || aiTurn.round !== game.round) {
      const plan = AI.planShot(game, p);
      Game.selectWeapon(game, plan.weapon);
      aiTurn = { playerId: p.id, turn: game.turnCount, round: game.round, plan, t: 0 };
    }
    aiTurn.t += dt;
    if (aiTurn.t < 0.45) return; // a moment to "think"
    const plan = aiTurn.plan;
    const da = plan.angle - p.angle;
    const dp = plan.power - p.power;
    const stepA = 70 * dt;
    const stepP = 700 * dt;
    p.angle = Math.abs(da) <= stepA ? plan.angle : p.angle + Math.sign(da) * stepA;
    p.power = Math.abs(dp) <= stepP ? plan.power : p.power + Math.sign(dp) * stepP;
    if (p.angle === plan.angle && p.power === plan.power && aiTurn.t > 0.9) {
      Game.fire(game);
      aiTurn = null;
    }
  }

  // ---------- pointer aiming ----------

  function pointerToGame(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * canvas.width,
      y: ((e.clientY - r.top) / r.height) * canvas.height,
    };
  }

  function aimAt(pt) {
    const p = Game.current(game);
    const dx = pt.x - p.x;
    const dy = p.y - 2 - pt.y;
    let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (angle < 0) angle = dx >= 0 ? 0 : 180;
    Game.setAngle(game, Math.round(angle));
    Game.setPower(game, Math.round(Math.hypot(dx, dy) * 4));
  }

  canvas.addEventListener('pointerdown', (e) => {
    Audio.resume();
    if (!isHumanTurn()) return;
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
    aimAt(pointerToGame(e));
  });
  canvas.addEventListener('pointermove', (e) => {
    if (dragging && isHumanTurn()) aimAt(pointerToGame(e));
  });
  const endDrag = () => (dragging = false);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // ---------- buttons ----------

  for (const btn of document.querySelectorAll('[data-hold]')) {
    const action = btn.dataset.hold;
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      Audio.resume();
      btn.setPointerCapture(e.pointerId);
      startHold(action);
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(ev, () => stopHold(action));
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  for (const btn of document.querySelectorAll('[data-tap]')) {
    btn.addEventListener('click', () => {
      if (!isHumanTurn()) return;
      Game.cycleWeapon(game, btn.dataset.tap === 'weaponPrev' ? -1 : 1);
    });
  }
  $('btn-fire').addEventListener('click', doFire);
  $('btn-pause').addEventListener('click', togglePause);
  $('btn-mute').addEventListener('click', toggleMute);
  $('add-player').addEventListener('click', () => {
    if (setupPlayers.length >= 6) return;
    const used = setupPlayers.map((p) => p.color);
    const usedNames = setupPlayers.map((p) => p.name);
    const color = Game.COLORS.find((c) => !used.includes(c)) || Game.COLORS[0];
    const name = BEETLE_NAMES.find((n) => !usedNames.includes(n)) || `Beetle ${setupPlayers.length + 1}`;
    setupPlayers.push({ name, type: 'cpu', skill: 'gunner', color });
    renderPlayerRows();
  });
  $('start-game').addEventListener('click', () => startGame(readSetup()));
  $('ro-continue').addEventListener('click', afterRoundOver);
  $('shop-done').addEventListener('click', nextShopper);
  $('go-again').addEventListener('click', () => startGame(lastSetup));
  $('go-setup').addEventListener('click', showSetup);
  $('pause-resume').addEventListener('click', togglePause);
  $('pause-quit').addEventListener('click', showSetup);

  function togglePause() {
    if (!game || game.phase === 'shop' || game.phase === 'gameOver' || game.phase === 'roundOver') return;
    game.paused = !game.paused;
    $('pause').hidden = !game.paused;
    stopAllHolds();
  }

  function toggleMute() {
    Audio.setMuted(!Audio.isMuted());
    updateMuteButton();
  }

  function updateMuteButton() {
    $('btn-mute').textContent = Audio.isMuted() ? 'Sound off' : 'Sound on';
  }

  // ---------- keyboard ----------

  const KEY_HOLDS = {
    ArrowLeft: 'angleUp',
    ArrowRight: 'angleDown',
    ArrowUp: 'powerUp',
    ArrowDown: 'powerDown',
    KeyA: 'moveLeft',
    KeyD: 'moveRight',
  };

  function typingInField(e) {
    const t = e.target;
    return t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA');
  }

  document.addEventListener('keydown', (e) => {
    if (typingInField(e)) return;
    if (e.code === 'KeyM') {
      toggleMute();
      return;
    }
    if (!game) return;
    if (e.code === 'KeyP' || e.code === 'Escape') {
      e.preventDefault();
      togglePause();
      return;
    }
    if (game.paused) return;
    const hold = KEY_HOLDS[e.code];
    if (hold) {
      e.preventDefault();
      if (!e.repeat) {
        Audio.resume();
        startHold(hold);
        if (e.shiftKey && held[hold] != null) held[hold] = 0;
      }
      return;
    }
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'NumpadEnter') {
      if (isHumanTurn()) {
        e.preventDefault();
        doFire();
      }
      return;
    }
    if (e.code === 'KeyQ' || e.code === 'KeyE' || e.code === 'Tab') {
      if (isHumanTurn()) {
        e.preventDefault();
        Game.cycleWeapon(game, e.code === 'KeyQ' || (e.code === 'Tab' && e.shiftKey) ? -1 : 1);
      }
    }
  });

  document.addEventListener('keyup', (e) => {
    const hold = KEY_HOLDS[e.code];
    if (hold) stopHold(hold);
  });

  window.addEventListener('blur', stopAllHolds);

  // ---------- round over, shop and final scores ----------

  function money(n) {
    return '$' + Math.round(n).toLocaleString('en-US');
  }

  function fillScoreTable(tbody, rows, withRank) {
    tbody.innerHTML = '';
    rows.forEach((p, i) => {
      const tr = document.createElement('tr');
      if (withRank && i === 0) tr.className = 'winner';
      const cells = [];
      if (withRank) cells.push(String(i + 1));
      cells.push(`<span class="swatch" style="background:${p.color}"></span> ${escapeHtml(p.name)}`);
      cells.push(String(Math.round(p.score)));
      cells.push(String(p.kills));
      cells.push(String(p.roundWins));
      if (!withRank) cells.push(money(p.money));
      tr.innerHTML = cells.map((c) => `<td>${c}</td>`).join('');
      tbody.appendChild(tr);
    });
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function showRoundOver() {
    const winner = game.roundWinnerId == null ? null : game.players[game.roundWinnerId];
    $('ro-title').textContent = `Round ${game.round} of ${game.settings.rounds} is over`;
    $('ro-message').textContent = winner
      ? `${winner.name} is the last beetle standing.`
      : game.players.some((p) => p.alive)
        ? 'The round ran long and ended in a draw.'
        : 'Nobody survived that one.';
    fillScoreTable($('ro-table'), Game.standings(game), false);
    $('ro-continue').textContent = Game.isLastRound(game) ? 'See final standings' : 'To the shop';
    $('roundover').hidden = false;
    stopAllHolds();
  }

  function afterRoundOver() {
    $('roundover').hidden = true;
    const next = Game.finishRound(game);
    if (next === 'gameOver') return showGameOver();
    shopQueue = game.players.slice();
    nextShopper();
  }

  function nextShopper() {
    $('shop').hidden = true;
    while (shopQueue.length) {
      const p = shopQueue.shift();
      if (p.type === 'cpu') {
        AI.shop(game, p);
        continue;
      }
      return openShop(p);
    }
    beginRound();
  }

  function openShop(p) {
    $('shop-name').textContent = p.name;
    $('shop-swatch').style.background = p.color;
    renderShop(p);
    $('shop').hidden = false;
  }

  function renderShop(p) {
    $('shop-money').textContent = money(p.money);
    const list = $('shop-list');
    list.innerHTML = '';
    for (const item of Weapons.catalog()) {
      const box = document.createElement('div');
      box.className = 'shop-item';
      const have = Weapons.owned(p, item.id);
      const unit = item.id === 'shield' ? ` (${have} of 150)` : item.id === 'fuel' ? ` (${have} steps)` : ` (you have ${have})`;
      const amount = item.id === 'shield' ? `+${item.amount} shield` : item.id === 'fuel' ? `+${item.amount} steps` : `×${item.amount}`;
      box.innerHTML = `
        <div class="top"><b>${escapeHtml(item.name)}</b><span>${money(item.price)}</span></div>
        <div class="blurb">${escapeHtml(item.blurb)}</div>
        <div class="bottom"><span class="muted">${amount}${unit}</span></div>`;
      const btn = document.createElement('button');
      btn.type = 'button';
      const why = Weapons.cannotBuy(p, item.id);
      btn.textContent = why ? why : 'Buy';
      btn.disabled = !!why;
      if (!why) btn.className = 'primary';
      btn.onclick = () => {
        if (Weapons.buy(p, item.id)) {
          Audio.play('buy');
          renderShop(p);
        }
      };
      box.querySelector('.bottom').appendChild(btn);
      list.appendChild(box);
    }
  }

  function showGameOver() {
    const table = Game.standings(game);
    fillScoreTable($('go-table'), table, true);
    const top = table[0];
    const tied = table.length > 1 && Math.round(table[1].score) === Math.round(top.score) && table[1].roundWins === top.roundWins;
    $('go-message').textContent = tied ? 'A dead heat at the top!' : `${top.name} rules the crags with ${Math.round(top.score)} points.`;
    $('gameover').hidden = false;
    $('hud').hidden = true;
    $('controls').hidden = true;
    Audio.play('roundOver');
  }

  // ---------- HUD ----------

  const hudCache = {};
  function setText(id, text) {
    if (hudCache[id] !== text) {
      hudCache[id] = text;
      $(id).textContent = text;
    }
  }

  function windText(w) {
    if (!w) return 'calm';
    return (w < 0 ? '← ' : '') + Math.abs(w) + (w > 0 ? ' →' : '');
  }

  function updateHud() {
    if (!game || !game.terrain) return;
    const p = game.phase === 'aim' ? Game.current(game) : game.players[game.shooterId != null ? game.shooterId : game.turnIndex];
    $('hud-swatch').style.background = p.color;
    setText('hud-name', p.name + (p.type === 'cpu' ? ` (${SKILL_LABELS[p.skill]})` : ''));
    setText('hud-health', `${Math.ceil(p.health)} hp` + (p.shield ? ` · ${p.shield} shield` : '') + (p.chutes ? ` · ${p.chutes} puff` : ''));
    setText('hud-angle', `${Math.round(p.angle)}°`);
    setText('hud-power', String(Math.round(p.power)));
    const mp = Physics.maxPowerFor(p.health);
    setText('hud-maxpower', mp < 1000 ? ` / ${mp}` : '');
    const w = Weapons.getWeapon(p.weapon);
    const count = p.inventory[p.weapon];
    setText('hud-weapon', w.name + (count === Infinity ? '' : ` ×${count}`));
    setText('hud-wind', windText(game.wind));
    setText('hud-money', money(p.money));
    setText('hud-round', `Round ${game.round} of ${game.settings.rounds}`);
    const human = isHumanTurn();
    $('controls').classList.toggle('disabled', !human);
    $('btn-fire').disabled = !human;
    $('move-group').hidden = !(p.fuel > 0);
  }

  // ---------- events to sounds ----------

  function handleEvents() {
    let roundStart = null;
    for (const e of Game.takeEvents(game)) {
      Audio.play(e.type, e);
      if (e.type === 'roundStart') roundStart = e.round;
      if (e.type === 'turn' && game.phase === 'aim') {
        const p = game.players[e.playerId];
        if (roundStart != null) showBanner(`Round ${roundStart} of ${game.settings.rounds} · ${p.name} goes first`, 2.2);
        else showBanner(`${p.name}'s turn`, 1.2);
      }
    }
  }

  // ---------- main loop ----------

  let fineHeld = false;
  document.addEventListener('keydown', (e) => (fineHeld = e.shiftKey));
  document.addEventListener('keyup', (e) => (fineHeld = e.shiftKey));

  function frame(now) {
    const dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    time += dt;
    if (game && game.terrain) {
      if (!game.paused) {
        if (game.phase === 'aim') {
          if (Game.current(game).type === 'cpu') runComputerTurn(dt);
          else handleHeld(dt, fineHeld);
        }
        Game.update(game, dt);
        handleEvents();
        if (game.phase === 'roundOver' && $('roundover').hidden && $('gameover').hidden) {
          roundOverTimer += dt;
          if (roundOverTimer > 1.3) {
            roundOverTimer = 0;
            showRoundOver();
          }
        }
        if (bannerTimer > 0) {
          bannerTimer -= dt;
          if (bannerTimer <= 0) $('banner').hidden = true;
        }
      }
      renderer.draw(game, { time, showGuide: isHumanTurn() });
      updateHud();
    } else {
      renderer.draw({ terrain: null }, { time });
    }
    requestAnimationFrame(frame);
  }

  updateMuteButton();
  showSetup();
  requestAnimationFrame(frame);
})(typeof globalThis !== 'undefined' ? globalThis : this);
