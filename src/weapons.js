import { RUN, WEAPON_DEFS } from './config.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function pointHitsWallOrPillar(x, y, radius, dungeon) {
  if (!dungeon) return false;
  const wt = dungeon.wallThickness || 64;
  if (
    x - radius < wt ||
    x + radius > dungeon.width - wt ||
    y - radius < wt ||
    y + radius > dungeon.height - wt
  ) {
    return true;
  }
  const pillars = dungeon.pillars;
  if (!pillars) return false;
  for (let i = 0; i < pillars.length; i++) {
    const p = pillars[i];
    const cx = clamp(x, p.x, p.x + p.w);
    const cy = clamp(y, p.y, p.y + p.h);
    const dx = x - cx;
    const dy = y - cy;
    if (dx * dx + dy * dy < radius * radius) return true;
  }
  return false;
}

function findNearestEnemy(x, y, enemies, maxRange, excludeIds = null) {
  let best = null;
  let bestD2 = maxRange * maxRange;
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i];
    if (!e || e.dead || e.hp <= 0) continue;
    if (excludeIds && excludeIds.has(e.id)) continue;
    const dx = e.x - x;
    const dy = e.y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      best = e;
    }
  }
  return best;
}

function generateCracks(cx, cy, radius, count) {
  const cracks = [];
  for (let i = 0; i < count; i++) {
    const baseAngle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const len = radius * (0.65 + Math.random() * 0.45);
    const segs = 4;
    const pts = [{ x: cx, y: cy }];
    let curA = baseAngle;
    for (let s = 1; s <= segs; s++) {
      const r = (len * s) / segs;
      curA += (Math.random() - 0.5) * 0.38;
      pts.push({
        x: cx + Math.cos(curA) * r,
        y: cy + Math.sin(curA) * r
      });
    }
    cracks.push(pts);
  }
  return cracks;
}

function rollDamage(baseDamage, playerStats, bonusCritChance = 0, bonusCritMult = 0) {
  const critChance = clamp((playerStats?.critChance ?? 0.08) + bonusCritChance, 0, 0.95);
  const isCrit = Math.random() < critChance;
  const critMult = (playerStats?.critMult ?? 1.75) + bonusCritMult;
  const variance = 0.94 + Math.random() * 0.12;
  const dmg = Math.max(1, Math.round(baseDamage * variance * (isCrit ? critMult : 1)));
  return { dmg, isCrit };
}

export function createWeaponSystem() {
  let weapons = [];
  let swingEffects = [];     // active bat & sword arcs
  let waveBeams = [];        // Phantom Blade piercing crescents
  let pendingSwings = [];    // follow-up double/triple swings
  let hammerTelegraphs = []; // windup shadows before impact
  let groundEffects = [];    // shockwave rings, cracks, explosions
  let projectiles = [];      // Fire Staff fireballs & Hex Inferno meteors
  let flailHitCooldowns = new Map(); // enemyId -> timer
  let flailTrails = [];      // ember trail history per orb
  let flailAngle = 0;
  let lastAreaMult = 1;
  let globalTime = 0;
  let nextProjId = 1;

  function makeWeaponState(id, level = 1) {
    const def = WEAPON_DEFS[id];
    if (!def) return null;
    return {
      id,
      level: clamp(level, 1, RUN.MAX_WEAPON_LEVEL),
      evolved: false,
      timer: id === 'flail' ? 0 : 0.15,
      swingDir: 1,
      activeSwing: null // { elapsed, duration, dir, weaponId }
    };
  }

  function reset(starterId = 'bat') {
    const validStarter = WEAPON_DEFS[starterId] ? starterId : 'bat';
    weapons = [makeWeaponState(validStarter, 1)];
    swingEffects = [];
    waveBeams = [];
    pendingSwings = [];
    hammerTelegraphs = [];
    groundEffects = [];
    projectiles = [];
    flailHitCooldowns.clear();
    flailTrails = [];
    flailAngle = 0;
    lastAreaMult = 1;
    globalTime = 0;
  }

  function getWeapon(id) {
    return weapons.find(w => w.id === id);
  }

  function hasWeapon(id) {
    return !!getWeapon(id);
  }

  function getWeapons() {
    return weapons.map(w => {
      const def = WEAPON_DEFS[w.id];
      return {
        id: w.id,
        level: w.level,
        evolved: w.evolved,
        cooldown: w.timer,
        name: def.name,
        evolvedName: def.evolvedName
      };
    });
  }

  function addOrUpgrade(id) {
    const def = WEAPON_DEFS[id];
    if (!def) return false;
    const existing = getWeapon(id);
    if (existing) {
      if (existing.level < RUN.MAX_WEAPON_LEVEL) {
        existing.level += 1;
        return true;
      }
      return false;
    }
    if (weapons.length >= RUN.MAX_WEAPONS) return false;
    weapons.push(makeWeaponState(id, 1));
    return true;
  }

  function evolveWeapon(id) {
    const w = getWeapon(id);
    if (!w || w.evolved) return false;
    w.level = RUN.MAX_WEAPON_LEVEL;
    w.evolved = true;
    w.timer = Math.min(w.timer, 0.08);
    return true;
  }

  function canEvolve(id, passives) {
    const w = getWeapon(id);
    if (!w || w.evolved) return false;
    if (w.level < RUN.MAX_WEAPON_LEVEL) return false;
    const def = WEAPON_DEFS[id];
    if (!def || !def.evolvePassive) return false;
    return (passives?.[def.evolvePassive] || 0) >= 1;
  }

  function getEvolvableIds(passives) {
    return weapons.filter(w => canEvolve(w.id, passives)).map(w => w.id);
  }

  function getComputedStats(weapon, playerStats = {}) {
    const w = typeof weapon === 'string' ? (getWeapon(weapon) || { id: weapon, level: 1, evolved: false }) : weapon;
    const def = WEAPON_DEFS[w.id] || WEAPON_DEFS.bat;
    const b = def.base;
    const lvl = w.level || 1;
    const ev = !!w.evolved;

    const dmgMult = playerStats.damageMult ?? 1;
    const hasteMult = playerStats.attackSpeedMult ?? playerStats.hasteMult ?? 1;
    const areaMult = playerStats.areaMult ?? 1;
    const kbMult = playerStats.knockbackMult ?? 1;

    let damage = b.damage;
    let cooldown = b.cooldown;
    let range = b.range;
    let arc = b.arc || 0;
    let knockback = b.knockback || 0;
    let count = b.count || 1;
    let blastRadius = b.blastRadius || 0;
    let speed = b.speed || 0;
    let stun = b.stun || 0;
    let orbitSpeed = b.orbitSpeed || 0;
    let orbRadius = b.orbRadius || 0;

    if (w.id === 'bat') {
      damage = b.damage * (1 + (lvl - 1) * 0.26) * (ev ? 1.68 : 1);
      cooldown = (b.cooldown / (1 + (lvl - 1) * 0.08)) * (ev ? 0.84 : 1);
      range = b.range * (1 + (lvl - 1) * 0.11) * (ev ? 1.36 : 1);
      arc = Math.min(Math.PI * 1.65, b.arc + (lvl - 1) * 0.14 + (ev ? 0.36 : 0));
      knockback = b.knockback * (1 + (lvl - 1) * 0.12) * (ev ? 1.48 : 1);
      count = ev ? 2 : (lvl >= 4 ? 2 : 1);
    } else if (w.id === 'sword') {
      damage = b.damage * (1 + (lvl - 1) * 0.24) * (ev ? 1.56 : 1);
      cooldown = (b.cooldown / (1 + (lvl - 1) * 0.09)) * (ev ? 0.78 : 1);
      range = b.range * (1 + (lvl - 1) * 0.10) * (ev ? 1.32 : 1);
      arc = Math.min(Math.PI * 1.25, b.arc + (lvl - 1) * 0.09 + (ev ? 0.22 : 0));
      knockback = b.knockback * (1 + (lvl - 1) * 0.08) * (ev ? 1.25 : 1);
      count = ev ? 3 : (lvl >= 5 ? 3 : lvl >= 3 ? 2 : 1);
    } else if (w.id === 'flail') {
      damage = b.damage * (1 + (lvl - 1) * 0.28) * (ev ? 1.72 : 1);
      cooldown = ev ? 0.26 : Math.max(0.32, 0.44 - (lvl - 1) * 0.025);
      range = b.range * (1 + (lvl - 1) * 0.09) * (ev ? 1.24 : 1);
      knockback = b.knockback * (1 + (lvl - 1) * 0.11) * (ev ? 1.45 : 1);
      count = ev ? (lvl >= 5 ? 3 : 2) : (lvl >= 5 ? 3 : lvl >= 3 ? 2 : 1);
      orbitSpeed = b.orbitSpeed * (1 + (lvl - 1) * 0.10) * (ev ? 1.3 : 1);
      orbRadius = (b.orbRadius + (lvl - 1) * 2 + (ev ? 7 : 0)) * (0.7 + 0.3 * areaMult);
    } else if (w.id === 'hammer') {
      damage = b.damage * (1 + (lvl - 1) * 0.28) * (ev ? 1.75 : 1);
      cooldown = (b.cooldown / (1 + (lvl - 1) * 0.08)) * (ev ? 0.85 : 1);
      range = b.range * (1 + (lvl - 1) * 0.12) * (ev ? 1.42 : 1);
      knockback = b.knockback * (1 + (lvl - 1) * 0.12) * (ev ? 1.42 : 1);
      stun = b.stun + (lvl - 1) * 0.15 + (ev ? 0.55 : 0);
      count = ev ? 2 : (lvl >= 5 ? 2 : 1);
    } else if (w.id === 'staff') {
      damage = b.damage * (1 + (lvl - 1) * 0.25) * (ev ? 1.62 : 1);
      cooldown = (b.cooldown / (1 + (lvl - 1) * 0.10)) * (ev ? 0.78 : 1);
      range = b.range * (1 + (lvl - 1) * 0.08) * (ev ? 1.25 : 1);
      blastRadius = b.blastRadius * (1 + (lvl - 1) * 0.11) * (ev ? 1.42 : 1);
      speed = b.speed * (1 + (lvl - 1) * 0.06) * (ev ? 1.15 : 1);
      knockback = b.knockback * (1 + (lvl - 1) * 0.10) * (ev ? 1.35 : 1);
      count = ev ? (lvl >= 5 ? 5 : 4) : (lvl >= 5 ? 4 : lvl >= 4 ? 3 : lvl >= 2 ? 2 : 1);
    }

    return {
      damage: Math.round(damage * dmgMult),
      cooldown: Math.max(0.14, cooldown / Math.max(0.3, hasteMult)),
      range: range * areaMult,
      arc,
      knockback: knockback * kbMult,
      count,
      blastRadius: blastRadius * areaMult,
      speed,
      stun,
      orbitSpeed,
      orbRadius
    };
  }

  function triggerPreviewSwing(id) {
    const w = getWeapon(id);
    if (!w) return;
    w.swingDir *= -1;
    w.activeSwing = { elapsed: 0, duration: id === 'sword' ? 0.22 : 0.28, dir: w.swingDir, weaponId: id };
  }

  function getActiveSwingVisual(weaponId) {
    const w = weaponId ? getWeapon(weaponId) : weapons.find(x => x.activeSwing);
    if (!w || !w.activeSwing) return null;
    const progress = clamp(w.activeSwing.elapsed / w.activeSwing.duration, 0, 1);
    return {
      progress,
      dir: w.activeSwing.dir,
      weaponId: w.activeSwing.weaponId
    };
  }

  function performBatSwing(w, stats, aimAngle, dir, ctxObj, isEcho = false) {
    const { player, playerStats, enemies, audio, onHitEnemy, onDamageProps, onShake, onHitstop, spawnParticle, spawnFloatingText } = ctxObj;
    const ev = w.evolved;
    const duration = ev ? 0.29 : 0.24;
    const range = stats.range * (isEcho ? 1.05 : 1);
    const arc = stats.arc;

    w.activeSwing = { elapsed: 0, duration, dir, weaponId: 'bat' };
    swingEffects.push({
      kind: 'bat',
      x: player.x,
      y: player.y,
      angle: aimAngle,
      arc,
      range,
      dir,
      elapsed: 0,
      duration,
      evolved: ev
    });

    if (audio?.playBonk) audio.playBonk(ev || isEcho);

    const halfArc = arc * 0.5;
    let hits = 0;
    let critHit = false;
    const hitSet = new Set();
    const enemySnapshot = enemies.slice();

    for (let i = 0; i < enemySnapshot.length; i++) {
      const e = enemySnapshot[i];
      if (!e || e.dead || e.hp <= 0) continue;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > range + (e.radius || 14)) continue;

      const angTo = Math.atan2(dy, dx);
      if (dist > (e.radius || 14) + 18 && Math.abs(angleDiff(angTo, aimAngle)) > halfArc + 0.14) continue;

      hitSet.add(e.id);
      const { dmg, isCrit } = rollDamage(stats.damage * (isEcho ? 0.85 : 1), playerStats, ev ? 0.08 : 0, ev ? 0.25 : 0);
      const pushAngle = Math.atan2(
        Math.sin(angTo) * 0.65 + Math.sin(aimAngle) * 0.35,
        Math.cos(angTo) * 0.65 + Math.cos(aimAngle) * 0.35
      );
      const kb = stats.knockback * (isCrit ? 1.2 : 1);
      onHitEnemy?.(e, dmg, {
        isCrit,
        knockbackX: Math.cos(pushAngle) * kb,
        knockbackY: Math.sin(pushAngle) * kb,
        stun: ev ? 0.28 : 0.14,
        sourceWeapon: 'bat',
        bowling: true
      });
      hits++;
      if (isCrit) critHit = true;

      if (spawnParticle) {
        for (let p = 0; p < (ev ? 5 : 3); p++) {
          const sa = pushAngle + (Math.random() - 0.5) * 1.1;
          const sp = 90 + Math.random() * 170;
          spawnParticle({
            x: e.x,
            y: e.y,
            vx: Math.cos(sa) * sp,
            vy: Math.sin(sa) * sp,
            life: 0.24 + Math.random() * 0.16,
            size: ev ? 5 : 4,
            color: ev ? (p % 2 ? '#ffae42' : '#ff5722') : (isCrit ? '#ffe066' : '#f2c078'),
            gravity: 0
          });
        }
      }
    }

    // Break props in swing center
    const propX = player.x + Math.cos(aimAngle) * (range * 0.55);
    const propY = player.y + Math.sin(aimAngle) * (range * 0.55);
    onDamageProps?.(propX, propY, range * 0.62, stats.damage);

    // Evolved Mega Bonk shockwave ring!
    if (ev && !isEcho) {
      const shockR = range * 0.94;
      groundEffects.push({
        kind: 'shockring',
        x: player.x,
        y: player.y,
        radius: shockR,
        elapsed: 0,
        duration: 0.36,
        color: '#ffae42',
        innerColor: '#ff5722',
        lineWidth: 10
      });
      for (let i = 0; i < enemySnapshot.length; i++) {
        const e = enemySnapshot[i];
        if (!e || e.dead || e.hp <= 0 || hitSet.has(e.id)) continue;
        const dx = e.x - player.x;
        const dy = e.y - player.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= shockR + (e.radius || 14)) {
          const ang = Math.atan2(dy, dx);
          const { dmg, isCrit } = rollDamage(stats.damage * 0.68, playerStats, 0.05, 0.15);
          onHitEnemy?.(e, dmg, {
            isCrit,
            knockbackX: Math.cos(ang) * stats.knockback * 0.95,
            knockbackY: Math.sin(ang) * stats.knockback * 0.95,
            stun: 0.22,
            sourceWeapon: 'bat',
            bowling: true
          });
          hits++;
        }
      }
      onDamageProps?.(player.x, player.y, shockR, stats.damage * 0.8);
      if (spawnParticle) {
        for (let i = 0; i < 14; i++) {
          const a = (Math.PI * 2 * i) / 14 + Math.random() * 0.2;
          spawnParticle({
            x: player.x + Math.cos(a) * 18,
            y: player.y + Math.sin(a) * 18,
            vx: Math.cos(a) * (200 + Math.random() * 140),
            vy: Math.sin(a) * (200 + Math.random() * 140),
            life: 0.28 + Math.random() * 0.12,
            size: 5,
            color: i % 2 === 0 ? '#ffd166' : '#ff6d3b'
          });
        }
      }
    }

    if (hits > 0) {
      onShake?.(ev ? Math.min(11, 5 + hits * 0.8) : Math.min(6, 2.5 + hits * 0.5));
      if (ev && (hits >= 3 || critHit)) {
        onHitstop?.(0.036);
      } else if (hits >= 5) {
        onHitstop?.(0.022);
      }
      if (ev && hits >= 2 && spawnFloatingText && Math.random() < 0.45) {
        spawnFloatingText(player.x, player.y - 36, 'MEGA BONK!', '#ffae42', 1.15);
      }
    }
  }

  function performSwordSlash(w, stats, aimAngle, dir, ctxObj, isEcho = false) {
    const { player, playerStats, enemies, audio, onHitEnemy, onDamageProps, onShake, onHitstop, spawnParticle } = ctxObj;
    const ev = w.evolved;
    const duration = ev ? 0.19 : 0.18;
    const range = stats.range * (isEcho ? 1.06 : 1);
    const arc = stats.arc;

    w.activeSwing = { elapsed: 0, duration, dir, weaponId: 'sword' };
    swingEffects.push({
      kind: 'sword',
      x: player.x,
      y: player.y,
      angle: aimAngle,
      arc,
      range,
      dir,
      elapsed: 0,
      duration,
      evolved: ev
    });

    const bonusCritChance = ev ? 0.20 : 0.15;
    const bonusCritMult = ev ? 0.55 : 0.35; // 1.75 + 0.35 = 2.1x crit dmg!
    const halfArc = arc * 0.5;
    let hits = 0;
    let anyCrit = false;

    const enemySnapshot = enemies.slice();
    for (let i = 0; i < enemySnapshot.length; i++) {
      const e = enemySnapshot[i];
      if (!e || e.dead || e.hp <= 0) continue;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > range + (e.radius || 14)) continue;

      const angTo = Math.atan2(dy, dx);
      if (dist > (e.radius || 14) + 14 && Math.abs(angleDiff(angTo, aimAngle)) > halfArc + 0.12) continue;

      const { dmg, isCrit } = rollDamage(stats.damage * (isEcho ? 0.85 : 1), playerStats, bonusCritChance, bonusCritMult);
      onHitEnemy?.(e, dmg, {
        isCrit,
        knockbackX: Math.cos(angTo) * stats.knockback,
        knockbackY: Math.sin(angTo) * stats.knockback,
        stun: 0.05,
        sourceWeapon: 'sword',
        bowling: false
      });
      hits++;
      if (isCrit) anyCrit = true;

      if (spawnParticle) {
        for (let p = 0; p < (isCrit ? 5 : 2); p++) {
          const sa = angTo + (Math.random() - 0.5) * 1.4;
          spawnParticle({
            x: e.x,
            y: e.y,
            vx: Math.cos(sa) * (120 + Math.random() * 140),
            vy: Math.sin(sa) * (120 + Math.random() * 140),
            life: 0.18 + Math.random() * 0.12,
            size: isCrit ? 4 : 3,
            color: ev ? (p % 2 ? '#69f0ff' : '#ffffff') : (isCrit ? '#fff3a1' : '#c8e4f7')
          });
        }
      }
    }

    if (audio?.playSlash) audio.playSlash(anyCrit || ev);

    const propX = player.x + Math.cos(aimAngle) * (range * 0.55);
    const propY = player.y + Math.sin(aimAngle) * (range * 0.55);
    onDamageProps?.(propX, propY, range * 0.58, stats.damage);

    // Evolved Phantom Blade launches piercing glowing cyan crescent wave beam(s)!
    if (ev && !isEcho) {
      const beamCount = stats.count >= 3 ? 3 : 1;
      const spread = 0.24;
      for (let b = 0; b < beamCount; b++) {
        const offset = beamCount === 1 ? 0 : (b - (beamCount - 1) * 0.5) * spread;
        const ba = aimAngle + offset;
        waveBeams.push({
          x: player.x + Math.cos(ba) * 24,
          y: player.y + Math.sin(ba) * 24,
          angle: ba,
          vx: Math.cos(ba) * 620,
          vy: Math.sin(ba) * 620,
          radius: 40 + (playerStats?.areaMult ? (playerStats.areaMult - 1) * 22 : 0),
          damage: stats.damage * (beamCount > 1 ? 0.72 : 0.92),
          knockback: stats.knockback * 0.85,
          life: 0.92,
          maxLife: 0.92,
          hitIds: new Set(),
          bonusCritChance: 0.20,
          bonusCritMult: 0.55
        });
      }
    }

    if (hits > 0 && anyCrit) {
      onShake?.(ev ? 4.5 : 2.8);
      if (ev) onHitstop?.(0.018);
    }
  }

  function spawnHammerSlam(w, stats, aimAngle, ctxObj, delayOffset = 0, sideAngle = 0) {
    const { player, enemies } = ctxObj;
    const ev = w.evolved;
    let targetAngle = aimAngle + sideAngle;

    if (sideAngle === 0) {
      const nearest = findNearestEnemy(player.x, player.y, enemies, stats.range + 150);
      if (nearest) {
        targetAngle = Math.atan2(nearest.y - player.y, nearest.x - player.x);
      }
    }

    const forwardDist = Math.min(92, stats.range * 0.52);
    const tx = player.x + Math.cos(targetAngle) * forwardDist;
    const ty = player.y + Math.sin(targetAngle) * forwardDist;
    const windup = (ev ? 0.24 : 0.30) + delayOffset;

    hammerTelegraphs.push({
      x: tx,
      y: ty,
      radius: stats.range,
      elapsed: 0,
      duration: windup,
      damage: stats.damage,
      knockback: stats.knockback,
      stun: stats.stun,
      evolved: ev
    });
    w.activeSwing = { elapsed: 0, duration: Math.min(0.32, windup), dir: w.swingDir, weaponId: 'hammer' };
    w.swingDir *= -1;
  }

  function detonateHammerSlam(h, ctxObj) {
    const { enemies, playerStats, audio, onHitEnemy, onDamageProps, onShake, onHitstop, spawnParticle, spawnFloatingText } = ctxObj;
    const ev = h.evolved;
    const r = h.radius;

    if (audio?.playHammer) audio.playHammer();
    onShake?.(ev ? 10 : 7);

    groundEffects.push({
      kind: 'hammer_impact',
      x: h.x,
      y: h.y,
      radius: r,
      elapsed: 0,
      duration: ev ? 1.15 : 0.85,
      evolved: ev,
      cracks: generateCracks(h.x, h.y, r, ev ? 9 : 6)
    });

    let hits = 0;
    const enemySnapshot = enemies.slice();
    for (let i = 0; i < enemySnapshot.length; i++) {
      const e = enemySnapshot[i];
      if (!e || e.dead || e.hp <= 0) continue;
      const dx = e.x - h.x;
      const dy = e.y - h.y;
      const dist = Math.hypot(dx, dy);
      if (dist > r + (e.radius || 14)) continue;

      const ang = dist > 1 ? Math.atan2(dy, dx) : Math.random() * Math.PI * 2;
      const { dmg, isCrit } = rollDamage(h.damage, playerStats, ev ? 0.08 : 0.02, ev ? 0.3 : 0);
      onHitEnemy?.(e, dmg, {
        isCrit,
        knockbackX: Math.cos(ang) * h.knockback,
        knockbackY: Math.sin(ang) * h.knockback,
        stun: h.stun,
        sourceWeapon: 'hammer',
        bowling: ev
      });
      hits++;
    }

    onDamageProps?.(h.x, h.y, r, h.damage * 1.15);

    if (spawnParticle) {
      const pCount = ev ? 22 : 14;
      for (let i = 0; i < pCount; i++) {
        const a = (Math.PI * 2 * i) / pCount + (Math.random() - 0.5) * 0.3;
        const sp = 70 + Math.random() * 190;
        spawnParticle({
          x: h.x + Math.cos(a) * (r * 0.25),
          y: h.y + Math.sin(a) * (r * 0.25),
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 30,
          life: 0.35 + Math.random() * 0.25,
          size: 4 + Math.random() * 4,
          color: ev
            ? (i % 3 === 0 ? '#ffd166' : i % 2 === 0 ? '#c77dff' : '#7b2cbf')
            : (i % 2 === 0 ? '#9c82d9' : '#6c5a7a'),
          gravity: 220
        });
      }
    }

    if (ev) {
      // Extra delayed fissure tremor ring!
      groundEffects.push({
        kind: 'shockring',
        x: h.x,
        y: h.y,
        radius: r * 1.28,
        elapsed: -0.14,
        duration: 0.42,
        color: '#ffd166',
        innerColor: '#c77dff',
        lineWidth: 9
      });
      if (hits >= 3) onHitstop?.(0.032);
      if (hits >= 4 && spawnFloatingText && Math.random() < 0.5) {
        spawnFloatingText(h.x, h.y - 32, 'QUAKE!', '#d99bff', 1.15);
      }
    } else if (hits >= 4) {
      onHitstop?.(0.022);
    }
  }

  function fireStaffVolley(w, stats, aimAngle, ctxObj) {
    const { player, enemies, audio } = ctxObj;
    const ev = w.evolved;
    const count = stats.count;
    const nearest = findNearestEnemy(player.x, player.y, enemies, stats.range);
    const baseAngle = nearest ? Math.atan2(nearest.y - player.y, nearest.x - player.x) : aimAngle;

    if (audio?.playFireball) audio.playFireball();
    w.activeSwing = { elapsed: 0, duration: 0.20, dir: 1, weaponId: 'staff' };

    for (let i = 0; i < count; i++) {
      const spread = count === 1 ? 0 : (i - (count - 1) * 0.5) * 0.22;
      const a = baseAngle + spread;
      projectiles.push({
        id: nextProjId++,
        x: player.x + Math.cos(a) * 20,
        y: player.y + Math.sin(a) * 20,
        vx: Math.cos(a) * stats.speed,
        vy: Math.sin(a) * stats.speed,
        speed: stats.speed,
        radius: ev ? 13 : 9,
        damage: stats.damage,
        blastRadius: stats.blastRadius,
        knockback: stats.knockback,
        life: ev ? 2.4 : 1.7,
        maxLife: ev ? 2.4 : 1.7,
        bouncesLeft: ev ? 2 : 0,
        hitCooldownIds: new Map(), // enemyId -> time before can re-hit on bounce
        evolved: ev,
        trail: []
      });
    }
  }

  function explodeFireball(proj, ctxObj, primaryHitId = null) {
    const { enemies, playerStats, audio, onHitEnemy, onDamageProps, onShake, spawnParticle } = ctxObj;
    const ev = proj.evolved;
    const r = proj.blastRadius;

    if (audio?.playExplosion) audio.playExplosion();
    onShake?.(ev ? 4.8 : 2.6);

    groundEffects.push({
      kind: 'explosion',
      x: proj.x,
      y: proj.y,
      radius: r,
      elapsed: 0,
      duration: ev ? 0.36 : 0.28,
      evolved: ev
    });

    const enemySnapshot = enemies.slice();
    for (let i = 0; i < enemySnapshot.length; i++) {
      const e = enemySnapshot[i];
      if (!e || e.dead || e.hp <= 0) continue;
      const dx = e.x - proj.x;
      const dy = e.y - proj.y;
      const dist = Math.hypot(dx, dy);
      if (dist > r + (e.radius || 14)) continue;

      const ang = dist > 1 ? Math.atan2(dy, dx) : Math.random() * Math.PI * 2;
      const isPrimary = e.id === primaryHitId;
      const falloff = isPrimary ? 1.0 : clamp(1.0 - (dist / (r + 24)) * 0.35, 0.55, 1.0);
      const { dmg, isCrit } = rollDamage(proj.damage * falloff, playerStats, ev ? 0.08 : 0, ev ? 0.2 : 0);
      onHitEnemy?.(e, dmg, {
        isCrit,
        knockbackX: Math.cos(ang) * proj.knockback,
        knockbackY: Math.sin(ang) * proj.knockback,
        stun: ev ? 0.12 : 0,
        sourceWeapon: 'staff',
        bowling: false
      });
    }

    onDamageProps?.(proj.x, proj.y, r, proj.damage);

    if (spawnParticle) {
      const cnt = ev ? 14 : 9;
      for (let i = 0; i < cnt; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 50 + Math.random() * (ev ? 170 : 120);
        spawnParticle({
          x: proj.x,
          y: proj.y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp,
          life: 0.25 + Math.random() * 0.22,
          size: 3 + Math.random() * (ev ? 5 : 3),
          color: ev
            ? (i % 3 === 0 ? '#fff3a1' : i % 2 === 0 ? '#ffd166' : '#ff5722')
            : (i % 3 === 0 ? '#5a5058' : i % 2 === 0 ? '#ff9f43' : '#ff5252')
        });
      }
    }
  }

  function updateFlail(dt, w, stats, ctxObj) {
    const { player, playerStats, enemies, onHitEnemy, onDamageProps, audio, spawnParticle } = ctxObj;
    const ev = w.evolved;
    flailAngle = normAngle(flailAngle + stats.orbitSpeed * dt);

    // Tick down per-enemy hit cooldowns
    for (const [id, t] of flailHitCooldowns.entries()) {
      const nt = t - dt;
      if (nt <= 0) flailHitCooldowns.delete(id);
      else flailHitCooldowns.set(id, nt);
    }

    while (flailTrails.length < stats.count) flailTrails.push([]);
    if (flailTrails.length > stats.count) flailTrails.length = stats.count;

    for (let i = 0; i < stats.count; i++) {
      const a = flailAngle + (Math.PI * 2 * i) / stats.count;
      const ox = player.x + Math.cos(a) * stats.range;
      const oy = player.y + Math.sin(a) * stats.range;

      // Trail ribbon
      const trail = flailTrails[i];
      trail.push({ x: ox, y: oy });
      const maxLen = ev ? 11 : 6;
      if (trail.length > maxLen) trail.shift();

      if (ev && spawnParticle && Math.random() < 0.55) {
        spawnParticle({
          x: ox + (Math.random() - 0.5) * 10,
          y: oy + (Math.random() - 0.5) * 10,
          vx: (Math.random() - 0.5) * 40,
          vy: -25 - Math.random() * 45,
          life: 0.22 + Math.random() * 0.14,
          size: 3 + Math.random() * 3,
          color: Math.random() < 0.5 ? '#ffae42' : '#ff5722'
        });
      }

      // Hit enemies (snapshot so split children skip same tick)
      const enemySnapshot = enemies.slice();
      for (let j = 0; j < enemySnapshot.length; j++) {
        const e = enemySnapshot[j];
        if (!e || e.dead || e.hp <= 0) continue;
        if (flailHitCooldowns.has(e.id)) continue;

        const dx = e.x - ox;
        const dy = e.y - oy;
        const hitR = stats.orbRadius + (e.radius || 14);
        if (dx * dx + dy * dy <= hitR * hitR) {
          flailHitCooldowns.set(e.id, stats.cooldown);
          const ang = Math.atan2(e.y - player.y, e.x - player.x);
          const { dmg, isCrit } = rollDamage(stats.damage, playerStats, ev ? 0.08 : 0.02, ev ? 0.25 : 0);
          onHitEnemy?.(e, dmg, {
            isCrit,
            knockbackX: Math.cos(ang) * stats.knockback,
            knockbackY: Math.sin(ang) * stats.knockback,
            stun: ev ? 0.12 : 0.04,
            sourceWeapon: 'flail',
            bowling: ev
          });
          if (audio?.playBonk && Math.random() < 0.35) audio.playBonk(false);
          if (spawnParticle) {
            for (let p = 0; p < (ev ? 4 : 2); p++) {
              const pa = ang + (Math.random() - 0.5) * 1.4;
              spawnParticle({
                x: e.x,
                y: e.y,
                vx: Math.cos(pa) * (90 + Math.random() * 110),
                vy: Math.sin(pa) * (90 + Math.random() * 110),
                life: 0.18 + Math.random() * 0.12,
                size: 3.5,
                color: ev ? '#ffae42' : '#d8dce8'
              });
            }
          }
        }
      }

      onDamageProps?.(ox, oy, stats.orbRadius + 4, stats.damage);
    }
  }

  function update(dt, ctxObj) {
    globalTime += dt;
    const { player, playerStats, enemies, dungeon, onHitEnemy, onDamageProps, spawnParticle } = ctxObj;
    const aimAngle = player?.aimAngle ?? 0;
    lastAreaMult = playerStats?.areaMult ?? 1;

    // 1. Update each equipped weapon
    for (let i = 0; i < weapons.length; i++) {
      const w = weapons[i];
      const stats = getComputedStats(w, playerStats);

      if (w.activeSwing) {
        w.activeSwing.elapsed += dt;
        if (w.activeSwing.elapsed >= w.activeSwing.duration) {
          w.activeSwing = null;
        }
      }

      if (w.id === 'flail') {
        updateFlail(dt, w, stats, ctxObj);
        continue;
      }

      w.timer -= dt;
      if (w.timer > 0) continue;

      w.timer = stats.cooldown;

      if (w.id === 'bat') {
        const dir = w.swingDir;
        w.swingDir *= -1;
        performBatSwing(w, stats, aimAngle, dir, ctxObj, false);
        if (stats.count >= 2) {
          pendingSwings.push({
            delay: 0.14,
            weapon: w,
            stats,
            aimAngle,
            angleOffset: w.evolved ? Math.PI : 0,
            dir: -dir,
            kind: 'bat'
          });
        }
      } else if (w.id === 'sword') {
        const dir = w.swingDir;
        w.swingDir *= -1;
        performSwordSlash(w, stats, aimAngle, dir, ctxObj, false);
        if (!w.evolved && stats.count >= 2) {
          pendingSwings.push({
            delay: 0.11,
            weapon: w,
            stats,
            aimAngle,
            angleOffset: (Math.random() - 0.5) * 0.12,
            dir: -dir,
            kind: 'sword'
          });
        }
        if (!w.evolved && stats.count >= 3) {
          pendingSwings.push({
            delay: 0.22,
            weapon: w,
            stats,
            aimAngle,
            angleOffset: Math.PI,
            dir,
            kind: 'sword'
          });
        }
      } else if (w.id === 'hammer') {
        spawnHammerSlam(w, stats, aimAngle, ctxObj, 0, 0);
        if (stats.count >= 2) {
          spawnHammerSlam(w, stats, aimAngle, ctxObj, 0.12, w.evolved ? Math.PI : Math.PI * 0.65);
        }
      } else if (w.id === 'staff') {
        fireStaffVolley(w, stats, aimAngle, ctxObj);
      }
    }

    // 2. Process pending follow-up swings
    for (let i = pendingSwings.length - 1; i >= 0; i--) {
      const ps = pendingSwings[i];
      ps.delay -= dt;
      if (ps.delay <= 0) {
        pendingSwings.splice(i, 1);
        const curAim = player?.aimAngle ?? ps.aimAngle;
        const angle = curAim + (ps.angleOffset || 0);
        if (ps.kind === 'bat') {
          performBatSwing(ps.weapon, ps.stats, angle, ps.dir, ctxObj, true);
        } else if (ps.kind === 'sword') {
          performSwordSlash(ps.weapon, ps.stats, angle, ps.dir, ctxObj, true);
        }
      }
    }

    // 3. Hammer windup telegraphs
    for (let i = hammerTelegraphs.length - 1; i >= 0; i--) {
      const h = hammerTelegraphs[i];
      h.elapsed += dt;
      if (h.elapsed >= h.duration) {
        hammerTelegraphs.splice(i, 1);
        detonateHammerSlam(h, ctxObj);
      }
    }

    // 4. Phantom Blade wave beams
    for (let i = waveBeams.length - 1; i >= 0; i--) {
      const b = waveBeams[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;

      if (spawnParticle && Math.random() < 0.4) {
        spawnParticle({
          x: b.x + (Math.random() - 0.5) * 20,
          y: b.y + (Math.random() - 0.5) * 20,
          vx: -b.vx * 0.1 + (Math.random() - 0.5) * 30,
          vy: -b.vy * 0.1 + (Math.random() - 0.5) * 30,
          life: 0.2,
          size: 3,
          color: '#69f0ff'
        });
      }

      const enemySnapshot = enemies.slice();
      for (let j = 0; j < enemySnapshot.length; j++) {
        const e = enemySnapshot[j];
        if (!e || e.dead || e.hp <= 0 || b.hitIds.has(e.id)) continue;
        const dx = e.x - b.x;
        const dy = e.y - b.y;
        const hitR = b.radius * 0.72 + (e.radius || 14);
        if (dx * dx + dy * dy <= hitR * hitR) {
          b.hitIds.add(e.id);
          const { dmg, isCrit } = rollDamage(b.damage, playerStats, b.bonusCritChance, b.bonusCritMult);
          onHitEnemy?.(e, dmg, {
            isCrit,
            knockbackX: Math.cos(b.angle) * b.knockback,
            knockbackY: Math.sin(b.angle) * b.knockback,
            stun: 0.06,
            sourceWeapon: 'sword',
            bowling: false
          });
        }
      }

      onDamageProps?.(b.x, b.y, b.radius * 0.6, b.damage * 0.8);

      if (b.life <= 0 || pointHitsWallOrPillar(b.x, b.y, 10, dungeon)) {
        waveBeams.splice(i, 1);
      }
    }

    // 5. Fire Staff homing fireballs & Hex Inferno bouncing meteors
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.life -= dt;

      for (const [eid, t] of p.hitCooldownIds.entries()) {
        if (t - dt <= 0) p.hitCooldownIds.delete(eid);
        else p.hitCooldownIds.set(eid, t - dt);
      }

      // Homing steering
      const target = findNearestEnemy(p.x, p.y, enemies, 420, p.hitCooldownIds);
      if (target) {
        const desired = Math.atan2(target.y - p.y, target.x - p.x);
        const current = Math.atan2(p.vy, p.vx);
        const diff = angleDiff(desired, current);
        const turnRate = (p.evolved ? 6.8 : 4.2) * dt;
        const nextA = current + clamp(diff, -turnRate, turnRate);
        p.vx = Math.cos(nextA) * p.speed;
        p.vy = Math.sin(nextA) * p.speed;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      p.trail.push({ x: p.x, y: p.y });
      if (p.trail.length > (p.evolved ? 10 : 7)) p.trail.shift();

      if (spawnParticle && Math.random() < 0.45) {
        spawnParticle({
          x: p.x + (Math.random() - 0.5) * 6,
          y: p.y + (Math.random() - 0.5) * 6,
          vx: (Math.random() - 0.5) * 35,
          vy: (Math.random() - 0.5) * 35,
          life: 0.18 + Math.random() * 0.1,
          size: p.evolved ? 4 : 3,
          color: p.evolved ? '#ffd166' : '#ff7043'
        });
      }

      let hitEnemy = null;
      const enemySnapshot = enemies.slice();
      for (let j = 0; j < enemySnapshot.length; j++) {
        const e = enemySnapshot[j];
        if (!e || e.dead || e.hp <= 0 || p.hitCooldownIds.has(e.id)) continue;
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const hitR = p.radius + (e.radius || 14);
        if (dx * dx + dy * dy <= hitR * hitR) {
          hitEnemy = e;
          break;
        }
      }

      if (hitEnemy) {
        explodeFireball(p, ctxObj, hitEnemy.id);
        if (p.bouncesLeft > 0) {
          p.bouncesLeft -= 1;
          p.hitCooldownIds.set(hitEnemy.id, 0.28);
          p.life = Math.max(p.life, 0.85);
          const nextTarget = findNearestEnemy(p.x, p.y, enemies, 380, p.hitCooldownIds);
          const bounceAngle = nextTarget
            ? Math.atan2(nextTarget.y - p.y, nextTarget.x - p.x)
            : Math.atan2(p.vy, p.vx) + (Math.random() > 0.5 ? 0.9 : -0.9);
          p.vx = Math.cos(bounceAngle) * p.speed * 1.05;
          p.vy = Math.sin(bounceAngle) * p.speed * 1.05;
          continue;
        }
        projectiles.splice(i, 1);
        continue;
      }

      if (pointHitsWallOrPillar(p.x, p.y, p.radius * 0.7, dungeon)) {
        explodeFireball(p, ctxObj, null);
        if (p.bouncesLeft > 0) {
          p.bouncesLeft -= 1;
          p.vx = -p.vx;
          p.vy = -p.vy;
          p.x += p.vx * dt * 2.2;
          p.y += p.vy * dt * 2.2;
          continue;
        }
        projectiles.splice(i, 1);
        continue;
      }

      if (p.life <= 0) {
        explodeFireball(p, ctxObj, null);
        projectiles.splice(i, 1);
      }
    }

    // 6. Active swing trails & ground effects
    for (let i = swingEffects.length - 1; i >= 0; i--) {
      swingEffects[i].elapsed += dt;
      if (swingEffects[i].elapsed >= swingEffects[i].duration) {
        swingEffects.splice(i, 1);
      }
    }

    for (let i = groundEffects.length - 1; i >= 0; i--) {
      groundEffects[i].elapsed += dt;
      if (groundEffects[i].elapsed >= groundEffects[i].duration) {
        groundEffects.splice(i, 1);
      }
    }
  }

  function drawSwingArc(ctx, s, player) {
    const t = clamp(s.elapsed / s.duration, 0, 1);
    const alpha = 1 - t * t;
    const cx = player.x;
    const cy = player.y;

    const start = s.dir >= 0 ? s.angle - s.arc * 0.5 : s.angle + s.arc * 0.5;
    const end = s.dir >= 0 ? s.angle + s.arc * 0.5 : s.angle - s.arc * 0.5;
    const eased = 1 - Math.pow(1 - t, 3);
    const sweepCur = start + (end - start) * eased;
    const sweepTail = start + (end - start) * Math.max(0, eased - 0.55);

    ctx.save();
    ctx.globalAlpha = alpha;

    if (s.kind === 'bat') {
      const a0 = Math.min(sweepTail, sweepCur);
      const a1 = Math.max(sweepTail, sweepCur);

      // Outer motion smear
      ctx.beginPath();
      ctx.arc(cx, cy, s.range * 0.86, a0, a1);
      ctx.strokeStyle = s.evolved ? '#ff6d3b' : '#e09a4e';
      ctx.lineWidth = (s.evolved ? 34 : 24) * (1 - t * 0.45);
      ctx.lineCap = 'round';
      ctx.stroke();

      // Inner bright core
      ctx.beginPath();
      ctx.arc(cx, cy, s.range * 0.90, a0, a1);
      ctx.strokeStyle = s.evolved ? '#fff3a1' : '#fff0cc';
      ctx.lineWidth = (s.evolved ? 12 : 8) * (1 - t * 0.4);
      ctx.stroke();

      // Sweeping chunky pixel bat silhouette
      ctx.translate(cx, cy);
      ctx.rotate(sweepCur);
      const batLen = s.range * 0.95;
      ctx.fillStyle = '#2d1c12';
      ctx.fillRect(14, -4, batLen - 22, 8);
      ctx.fillStyle = s.evolved ? '#ff8b3d' : '#c68341';
      ctx.fillRect(16, -3, batLen - 34, 6);
      // Chunky club barrel
      ctx.fillStyle = s.evolved ? '#ffd166' : '#e6a863';
      ctx.fillRect(batLen - 26, -7, 24, 14);
      ctx.strokeStyle = '#14101c';
      ctx.lineWidth = 2;
      ctx.strokeRect(batLen - 26, -7, 24, 14);
      // Spikes / iron bands
      ctx.fillStyle = s.evolved ? '#fff8d6' : '#cfd6e3';
      ctx.fillRect(batLen - 18, -11, 4, 5);
      ctx.fillRect(batLen - 10, -10, 4, 4);
      ctx.fillRect(batLen - 18, 6, 4, 5);
      ctx.fillRect(batLen - 10, 6, 4, 4);
    } else if (s.kind === 'sword') {
      const a0 = Math.min(sweepTail, sweepCur);
      const a1 = Math.max(sweepTail, sweepCur);

      // Crescent slash glow
      ctx.beginPath();
      ctx.arc(cx, cy, s.range * 0.88, a0, a1);
      ctx.strokeStyle = s.evolved ? '#00e5ff' : '#9ad5f5';
      ctx.lineWidth = (s.evolved ? 22 : 14) * (1 - t * 0.5);
      ctx.lineCap = 'butt';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, s.range * 0.92, a0, a1);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = (s.evolved ? 8 : 5) * (1 - t * 0.5);
      ctx.stroke();

      // Blade glint at leading edge
      const gx = cx + Math.cos(sweepCur) * (s.range * 0.90);
      const gy = cy + Math.sin(sweepCur) * (s.range * 0.90);
      ctx.fillStyle = s.evolved ? '#a8ffff' : '#ffffff';
      ctx.beginPath();
      ctx.arc(gx, gy, s.evolved ? 7 : 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawFlails(ctx, player, time) {
    const w = getWeapon('flail');
    if (!w) return;
    const stats = getComputedStats(w, { areaMult: lastAreaMult });
    // Render using visual orbit radius matching equipped level + approximate scaling
    // Note: actual combat positions match flailTrails latest point when updated!
    const ev = w.evolved;
    for (let i = 0; i < flailTrails.length; i++) {
      const trail = flailTrails[i];
      if (!trail || trail.length === 0) continue;
      const head = trail[trail.length - 1];
      const ox = head.x;
      const oy = head.y;
      const orbR = Math.max(stats.orbRadius, ev ? 21 : 15);

      ctx.save();
      // Fire trail ribbon on evolved
      if (trail.length > 1) {
        for (let t = 0; t < trail.length - 1; t++) {
          const frac = (t + 1) / trail.length;
          ctx.beginPath();
          ctx.moveTo(trail[t].x, trail[t].y);
          ctx.lineTo(trail[t + 1].x, trail[t + 1].y);
          ctx.strokeStyle = ev ? `rgba(255, ${Math.round(90 + 110 * frac)}, 40, ${frac * 0.72})` : `rgba(180, 195, 220, ${frac * 0.25})`;
          ctx.lineWidth = (ev ? orbR * 1.15 : 8) * frac;
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      }

      // Pixel chain links from player to ball
      const links = 7;
      for (let l = 1; l < links; l++) {
        const f = l / links;
        const lx = player.x + (ox - player.x) * f;
        const ly = player.y + (oy - player.y) * f;
        ctx.fillStyle = '#14101c';
        ctx.fillRect(lx - 4, ly - 4, 8, 8);
        ctx.fillStyle = ev ? (l % 2 === 0 ? '#ff9842' : '#705858') : (l % 2 === 0 ? '#8c96ad' : '#586073');
        ctx.fillRect(lx - 2.5, ly - 2.5, 5, 5);
      }

      // Ball glow on evolved
      if (ev) {
        const grad = ctx.createRadialGradient(ox, oy, 2, ox, oy, orbR * 1.85);
        grad.addColorStop(0, 'rgba(255, 238, 130, 0.9)');
        grad.addColorStop(0.5, 'rgba(255, 92, 34, 0.55)');
        grad.addColorStop(1, 'rgba(255, 50, 10, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(ox, oy, orbR * 1.85, 0, Math.PI * 2);
        ctx.fill();
      }

      // Shadow underneath
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(ox, oy + 12, orbR * 0.85, orbR * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();

      // Rotating spiked iron ball
      ctx.translate(ox, oy);
      ctx.rotate(time * (ev ? 9 : 6) + i);
      const spikes = ev ? 8 : 6;
      for (let s = 0; s < spikes; s++) {
        const sa = (Math.PI * 2 * s) / spikes;
        ctx.save();
        ctx.rotate(sa);
        ctx.fillStyle = '#14101c';
        ctx.beginPath();
        ctx.moveTo(orbR - 4, -5);
        ctx.lineTo(orbR + (ev ? 10 : 7), 0);
        ctx.lineTo(orbR - 4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = ev ? '#ffd166' : '#d0d7e6';
        ctx.beginPath();
        ctx.moveTo(orbR - 2, -2.5);
        ctx.lineTo(orbR + (ev ? 7 : 5), 0);
        ctx.lineTo(orbR - 2, 2.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      ctx.beginPath();
      ctx.arc(0, 0, orbR, 0, Math.PI * 2);
      ctx.fillStyle = ev ? '#591e12' : '#3a404f';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#14101c';
      ctx.stroke();

      // Core highlight
      ctx.beginPath();
      ctx.arc(-orbR * 0.28, -orbR * 0.28, orbR * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = ev ? '#ffae42' : '#7b859c';
      ctx.fill();

      ctx.restore();
    }
  }

  function draw(ctx, player, time = globalTime) {
    // 1. Ground effects (cracks, shockrings, explosions)
    for (let i = 0; i < groundEffects.length; i++) {
      const g = groundEffects[i];
      if (g.elapsed < 0) continue;
      const t = clamp(g.elapsed / g.duration, 0, 1);

      ctx.save();
      if (g.kind === 'shockring') {
        const r = g.radius * (0.28 + 0.72 * (1 - Math.pow(1 - t, 3)));
        ctx.globalAlpha = (1 - t) * 0.92;
        ctx.beginPath();
        ctx.arc(g.x, g.y, r, 0, Math.PI * 2);
        ctx.strokeStyle = g.innerColor || g.color;
        ctx.lineWidth = g.lineWidth * (1 - t * 0.5);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(g.x, g.y, r * 0.94, 0, Math.PI * 2);
        ctx.strokeStyle = g.color;
        ctx.lineWidth = Math.max(2, g.lineWidth * 0.45 * (1 - t * 0.5));
        ctx.stroke();
      } else if (g.kind === 'hammer_impact') {
        // Fading ground cracks
        const crackAlpha = t < 0.25 ? 0.95 : (1 - (t - 0.25) / 0.75) * 0.95;
        ctx.globalAlpha = Math.max(0, crackAlpha);
        ctx.lineWidth = g.evolved ? 4 : 3;
        ctx.strokeStyle = g.evolved ? '#2a1038' : '#1b1624';
        ctx.lineCap = 'round';
        for (const pts of g.cracks) {
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
          ctx.stroke();
          if (g.evolved) {
            ctx.strokeStyle = '#d99bff';
            ctx.lineWidth = 1.6;
            ctx.stroke();
            ctx.strokeStyle = '#2a1038';
            ctx.lineWidth = 4;
          }
        }
        // Expanding shockwave ring in early phase
        if (t < 0.45) {
          const rt = t / 0.45;
          const rr = g.radius * (0.2 + 0.85 * (1 - Math.pow(1 - rt, 3)));
          ctx.globalAlpha = (1 - rt) * 0.9;
          ctx.beginPath();
          ctx.arc(g.x, g.y, rr, 0, Math.PI * 2);
          ctx.fillStyle = g.evolved ? 'rgba(199, 125, 255, 0.22)' : 'rgba(126, 102, 184, 0.18)';
          ctx.fill();
          ctx.strokeStyle = g.evolved ? '#ffd166' : '#c77dff';
          ctx.lineWidth = (g.evolved ? 11 : 7) * (1 - rt * 0.5);
          ctx.stroke();
        }
      } else if (g.kind === 'explosion') {
        const rr = g.radius * (0.25 + 0.8 * (1 - Math.pow(1 - t, 3)));
        ctx.globalAlpha = (1 - t) * 0.92;
        const grad = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, rr);
        grad.addColorStop(0, g.evolved ? '#fff9c4' : '#ffe082');
        grad.addColorStop(0.55, g.evolved ? '#ff9100' : '#ff5722');
        grad.addColorStop(1, 'rgba(180, 30, 10, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(g.x, g.y, rr, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = g.evolved ? '#fff176' : '#ffab40';
        ctx.lineWidth = 4 * (1 - t);
        ctx.beginPath();
        ctx.arc(g.x, g.y, rr * 0.9, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Hammer windup telegraphs & falling hammer
    for (let i = 0; i < hammerTelegraphs.length; i++) {
      const h = hammerTelegraphs[i];
      const t = clamp(h.elapsed / h.duration, 0, 1);
      ctx.save();
      // Target ground ring
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
      ctx.fillStyle = h.evolved
        ? `rgba(199, 125, 255, ${0.12 + t * 0.22})`
        : `rgba(126, 102, 184, ${0.10 + t * 0.16})`;
      ctx.fill();
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = h.evolved ? '#ffd166' : '#c77dff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.setLineDash([]);

      // Shrinking shadow / inner lock-in ring
      ctx.beginPath();
      ctx.arc(h.x, h.y, h.radius * (1 - t * 0.72), 0, Math.PI * 2);
      ctx.strokeStyle = h.evolved ? 'rgba(255, 209, 102, 0.75)' : 'rgba(220, 180, 255, 0.65)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Overhead falling pixel hammer
      const dropY = h.y - (1 - t * t) * 140;
      const scale = 1.0 + (1 - t) * 0.4;
      ctx.translate(h.x, dropY);
      ctx.scale(scale, scale);
      ctx.rotate(-0.6 + t * 1.15);
      // Handle
      ctx.fillStyle = '#5c3c24';
      ctx.fillRect(-3, -4, 6, 32);
      // Hammer head
      ctx.fillStyle = '#14101c';
      ctx.fillRect(-20, -18, 40, 22);
      ctx.fillStyle = h.evolved ? '#9b4dca' : '#5e4c8c';
      ctx.fillRect(-17, -15, 34, 16);
      ctx.fillStyle = h.evolved ? '#ffd166' : '#c77dff';
      ctx.fillRect(-14, -12, 8, 10);
      ctx.fillRect(6, -12, 8, 10);
      ctx.restore();
    }

    // 3. Orbiting Flails
    if (player) {
      drawFlails(ctx, player, time);
    }

    // 4. Active bat/sword swing arcs
    if (player) {
      for (let i = 0; i < swingEffects.length; i++) {
        drawSwingArc(ctx, swingEffects[i], player);
      }
    }

    // 5. Phantom Blade crescent wave beams
    for (let i = 0; i < waveBeams.length; i++) {
      const b = waveBeams[i];
      const alpha = clamp(b.life / 0.25, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle);

      ctx.beginPath();
      ctx.arc(-16, 0, b.radius * 0.85, -1.05, 1.05);
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(-12, 0, b.radius * 0.82, -0.95, 0.95);
      ctx.strokeStyle = '#e0ffff';
      ctx.lineWidth = 5;
      ctx.stroke();

      ctx.restore();
    }

    // 6. Fire Staff fireballs & Hex Inferno meteors
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      ctx.save();
      // Trail
      for (let t = 0; t < p.trail.length - 1; t++) {
        const f = (t + 1) / p.trail.length;
        ctx.beginPath();
        ctx.arc(p.trail[t].x, p.trail[t].y, p.radius * f * 0.95, 0, Math.PI * 2);
        ctx.fillStyle = p.evolved
          ? `rgba(255, ${Math.round(110 + 120 * f)}, 40, ${f * 0.65})`
          : `rgba(255, 100, 40, ${f * 0.5})`;
        ctx.fill();
      }

      // Outer halo
      const grad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.radius * 2.1);
      grad.addColorStop(0, p.evolved ? '#fff9c4' : '#ffe082');
      grad.addColorStop(0.5, p.evolved ? '#ff9100' : '#ff5722');
      grad.addColorStop(1, 'rgba(255, 80, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 2.1, 0, Math.PI * 2);
      ctx.fill();

      // Core orb
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = p.evolved ? '#ffd166' : '#ff7043';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#14101c';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(p.x - 2, p.y - 2, p.radius * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = '#fffde7';
      ctx.fill();

      ctx.restore();
    }
  }

  return {
    reset,
    getWeapons,
    hasWeapon,
    getWeapon,
    addOrUpgrade,
    evolveWeapon,
    canEvolve,
    getEvolvableIds,
    getComputedStats,
    triggerPreviewSwing,
    update,
    draw,
    getActiveSwingVisual
  };
}
