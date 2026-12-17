// Draws the game on a canvas: dusk sky, layered dirt, beetles, shells and blasts.
(function (root) {
  'use strict';
  const ns = (root.Crumble = root.Crumble || {});
  const Physics = ns.physics;
  const Weapons = ns.weapons;

  const PALETTES = {
    hills: { moss: [118, 160, 74], soil: [[122, 88, 56], [108, 77, 50], [134, 98, 62], [96, 68, 46]] },
    crags: { moss: [140, 150, 120], soil: [[112, 104, 98], [98, 90, 86], [126, 116, 106], [86, 80, 78]] },
    mesas: { moss: [204, 150, 90], soil: [[178, 96, 62], [160, 84, 56], [196, 118, 76], [142, 74, 52]] },
    valley: { moss: [96, 150, 98], soil: [[110, 84, 64], [96, 74, 58], [124, 96, 72], [84, 64, 52]] },
  };

  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const terrainCanvas = document.createElement('canvas');
    terrainCanvas.width = W;
    terrainCanvas.height = H;
    const tctx = terrainCanvas.getContext('2d');
    const image = tctx.createImageData(W, H);
    const pixels = new Uint32Array(image.data.buffer);
    const little = new Uint8Array(new Uint32Array([0x0a0b0c0d]).buffer)[0] === 0x0d;
    let drawnVersion = -1;
    let drawnTerrain = null;
    let sky = null;
    let skyRound = -1;
    let stars = [];

    function rgba(r, g, b, a) {
      return little ? ((a << 24) | (b << 16) | (g << 8) | r) >>> 0 : ((r << 24) | (g << 16) | (b << 8) | a) >>> 0;
    }

    function buildSky(g) {
      sky = document.createElement('canvas');
      sky.width = W;
      sky.height = H;
      const s = sky.getContext('2d');
      const grad = s.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#141a33');
      grad.addColorStop(0.45, '#3b3363');
      grad.addColorStop(0.8, '#a8607a');
      grad.addColorStop(1, '#e39a6d');
      s.fillStyle = grad;
      s.fillRect(0, 0, W, H);
      // Stars, fixed for the round.
      let seed = g.round * 7919 + 13;
      const rnd = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      stars = [];
      for (let i = 0; i < 70; i++) stars.push({ x: rnd() * W, y: rnd() * H * 0.45, r: rnd() * 1.3 + 0.3, tw: rnd() * 6 });
      // A big low moon.
      s.fillStyle = 'rgba(255, 236, 200, 0.85)';
      s.beginPath();
      s.arc(W * (0.15 + rnd() * 0.7), H * 0.2, 26, 0, Math.PI * 2);
      s.fill();
      // Far ridges.
      for (let layer = 0; layer < 2; layer++) {
        s.fillStyle = layer === 0 ? 'rgba(60, 46, 90, 0.75)' : 'rgba(90, 58, 100, 0.65)';
        s.beginPath();
        s.moveTo(0, H);
        const base = H * (0.5 + layer * 0.08);
        const f1 = 1 + rnd() * 2;
        const f2 = 3 + rnd() * 4;
        const ph = rnd() * 6;
        for (let x = 0; x <= W; x += 8) {
          const y = base - Math.sin((x / W) * Math.PI * f1 + ph) * 40 - Math.sin((x / W) * Math.PI * f2 + ph * 2) * 14;
          s.lineTo(x, y);
        }
        s.lineTo(W, H);
        s.closePath();
        s.fill();
      }
      skyRound = g.round;
    }

    function redrawTerrain(g) {
      const t = g.terrain;
      const pal = PALETTES[g.terrainStyle] || PALETTES.hills;
      const moss = rgba(pal.moss[0], pal.moss[1], pal.moss[2], 255);
      const mossDark = rgba(pal.moss[0] * 0.75, pal.moss[1] * 0.75, pal.moss[2] * 0.75, 255);
      const soil = [];
      for (let shade = 0; shade < 8; shade++) {
        const k = 1 - shade * 0.07;
        soil.push(pal.soil.map((c) => rgba(c[0] * k, c[1] * k, c[2] * k, 255)));
      }
      const cells = t.cells;
      pixels.fill(0);
      for (let x = 0; x < W; x++) {
        let run = 0;
        const wob = Math.sin(x * 0.045) * 5 + Math.sin(x * 0.13) * 2;
        for (let y = 0; y < H; y++) {
          const i = y * W + x;
          if (!cells[i]) {
            run = 0;
            continue;
          }
          run++;
          if (run <= 3) pixels[i] = moss;
          else if (run <= 5) pixels[i] = mossDark;
          else {
            const band = Math.floor((y + wob) / 13) & 3;
            const shade = Math.min(7, Math.floor((y / H) * 8));
            const speck = ((x * 73856093) ^ (y * 19349663)) & 31;
            pixels[i] = speck === 0 ? soil[Math.min(7, shade + 2)][band] : soil[shade][band];
          }
        }
      }
      tctx.putImageData(image, 0, 0);
      drawnVersion = t.version;
      drawnTerrain = t;
    }

    function drawBeetle(p, isCurrent, time) {
      const x = p.x;
      const y = p.y;
      const facing = p.angle <= 90 ? 1 : -1;
      ctx.save();
      ctx.translate(x, y);
      // Legs.
      ctx.strokeStyle = '#1b1410';
      ctx.lineWidth = 1.5;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * 5, 2);
        ctx.lineTo(i * 5 - 3, 6);
        ctx.moveTo(i * 5, 2);
        ctx.lineTo(i * 5 + 3, 6);
        ctx.stroke();
      }
      // Mortar barrel.
      const a = (p.angle * Math.PI) / 180;
      ctx.strokeStyle = '#2a211b';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.lineTo(Math.cos(a) * Physics.BARREL_LENGTH, -2 - Math.sin(a) * Physics.BARREL_LENGTH);
      ctx.stroke();
      ctx.strokeStyle = '#8b7d6b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -2);
      ctx.lineTo(Math.cos(a) * (Physics.BARREL_LENGTH - 1), -2 - Math.sin(a) * (Physics.BARREL_LENGTH - 1));
      ctx.stroke();
      // Head.
      ctx.fillStyle = '#1f1813';
      ctx.beginPath();
      ctx.arc(facing * 10, 1, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#1f1813';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(facing * 12, -1);
      ctx.quadraticCurveTo(facing * 17, -6, facing * 19, -3);
      ctx.stroke();
      // Shell.
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, 11, 7, 0, Math.PI, 0);
      ctx.lineTo(11, 2);
      ctx.lineTo(-11, 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -7);
      ctx.lineTo(0, 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(-4, -3.5, 3, 1.6, -0.3, 0, Math.PI * 2);
      ctx.fill();
      // Leaf shield.
      if (p.shield > 0) {
        const s = Math.min(1, p.shield / 150);
        ctx.strokeStyle = `rgba(140, 230, 120, ${0.35 + s * 0.45})`;
        ctx.fillStyle = `rgba(120, 210, 110, ${0.08 + s * 0.12})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, -2, 19, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      // Name and health.
      ctx.save();
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(x - 14, y - 26, 28, 4);
      ctx.fillStyle = p.health > 50 ? '#8be06a' : p.health > 25 ? '#f2c230' : '#ef5a4a';
      ctx.fillRect(x - 14, y - 26, 28 * (p.health / 100), 4);
      ctx.fillStyle = '#fff';
      ctx.shadowColor = 'rgba(0,0,0,0.8)';
      ctx.shadowBlur = 3;
      ctx.fillText(p.name, x, y - 30);
      if (isCurrent) {
        const bob = Math.sin(time * 5) * 3;
        ctx.fillStyle = '#ffe680';
        ctx.beginPath();
        ctx.moveTo(x - 6, y - 52 + bob);
        ctx.lineTo(x + 6, y - 52 + bob);
        ctx.lineTo(x, y - 44 + bob);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    function drawAimGuide(p) {
      const a = (p.angle * Math.PI) / 180;
      const m = Physics.muzzlePoint(p.x, p.y, p.angle);
      const len = 20 + (p.power / 1000) * 90;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 240, 200, 0.7)';
      ctx.setLineDash([3, 5]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(m.x, m.y);
      ctx.lineTo(m.x + Math.cos(a) * len, m.y - Math.sin(a) * len);
      ctx.stroke();
      ctx.restore();
    }

    function drawProjectiles(g) {
      for (const pr of g.projectiles) {
        const w = Weapons.getWeapon(pr.weapon);
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 230, 180, 0.35)';
        ctx.lineWidth = 1.5;
        if (pr.trail.length > 1) {
          ctx.beginPath();
          ctx.moveTo(pr.trail[0].x, pr.trail[0].y);
          for (const pt of pr.trail) ctx.lineTo(pt.x, pt.y);
          ctx.lineTo(pr.x, pr.y);
          ctx.stroke();
        }
        ctx.fillStyle = w.color;
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, pr.kind === 'seed' ? 2.5 : w.size, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.restore();
        // Arrow at the top edge when the shell is above the screen.
        if (pr.y < 0) {
          ctx.fillStyle = 'rgba(255,240,200,0.8)';
          ctx.beginPath();
          ctx.moveTo(pr.x, 4);
          ctx.lineTo(pr.x - 5, 12);
          ctx.lineTo(pr.x + 5, 12);
          ctx.closePath();
          ctx.fill();
        }
      }
    }

    function drawEffects(g) {
      for (const e of g.effects) {
        const f = e.t / e.dur;
        ctx.save();
        if (e.type === 'blast') {
          const grow = Math.min(1, f / 0.35);
          const alpha = 1 - Math.max(0, (f - 0.35) / 0.65);
          const r = e.r * (0.3 + 0.7 * grow);
          const grad = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, r);
          grad.addColorStop(0, `rgba(255, 250, 220, ${alpha})`);
          grad.addColorStop(0.4, `rgba(255, 190, 80, ${alpha * 0.9})`);
          grad.addColorStop(1, `rgba(220, 70, 40, ${alpha * 0.2})`);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
          ctx.fill();
        } else if (e.type === 'dirt' || e.type === 'puff') {
          ctx.fillStyle = e.type === 'dirt' ? `rgba(150, 110, 70, ${0.6 * (1 - f)})` : `rgba(255, 220, 230, ${0.6 * (1 - f)})`;
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.r * (0.8 + f * 0.5), 0, Math.PI * 2);
          ctx.fill();
        } else if (e.type === 'tunnel') {
          ctx.strokeStyle = `rgba(255, 200, 120, ${0.8 * (1 - f)})`;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.lineTo(e.x + (e.x2 - e.x) * Math.min(1, f * 2), e.y + (e.y2 - e.y) * Math.min(1, f * 2));
          ctx.stroke();
        } else if (e.type === 'text') {
          ctx.font = 'bold 14px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = e.color || '#fff';
          ctx.globalAlpha = 1 - f;
          ctx.shadowColor = 'rgba(0,0,0,0.9)';
          ctx.shadowBlur = 4;
          ctx.fillText(e.text, e.x, e.y - f * 24);
        }
        ctx.restore();
      }
    }

    function draw(g, view) {
      const time = view.time || 0;
      if (!g.terrain) {
        ctx.fillStyle = '#141a33';
        ctx.fillRect(0, 0, W, H);
        return;
      }
      if (skyRound !== g.round || !sky) buildSky(g);
      ctx.drawImage(sky, 0, 0);
      for (const s of stars) {
        ctx.fillStyle = `rgba(255,255,240,${0.4 + 0.4 * Math.sin(time * 1.5 + s.tw)})`;
        ctx.fillRect(s.x, s.y, s.r, s.r);
      }
      if (drawnTerrain !== g.terrain || drawnVersion !== g.terrain.version) redrawTerrain(g);
      ctx.drawImage(terrainCanvas, 0, 0);
      const cur = g.phase === 'aim' ? g.players[g.turnIndex] : null;
      for (const p of g.players) if (p.alive) drawBeetle(p, p === cur, time);
      if (cur && view.showGuide) drawAimGuide(cur);
      drawProjectiles(g);
      drawEffects(g);
    }

    return { draw };
  }

  ns.render = { createRenderer };
})(typeof globalThis !== 'undefined' ? globalThis : this);
