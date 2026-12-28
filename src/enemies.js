import { ENEMY_DEFS, RUN } from './config.js';
import { drawEnemy } from './sprites.js';
import { resolveCircleWorld, findSafeSpawnPoint } from './dungeon.js';

const MAX_NON_BOSS_ENEMIES = 160;
const CELL_SIZE = 68;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function getRunScaling(elapsed, endless) {
  const t = Math.max(0, elapsed || 0);
  const baseMin = Math.min(t, 300) / 60; // 0..5
  let hpMult = 1 + baseMin * 0.28 + Math.pow(baseMin, 1.3) * 0.06;
  let dmgMult = 1 + baseMin * 0.11;
  let speedMult = 1 + baseMin * 0.04;

  if (endless && t > RUN.FINAL_BOSS_TIME) {
    const extraMin = (t - RUN.FINAL_BOSS_TIME) / 60;
    hpMult *= 1 + extraMin * 0.52;
    dmgMult *= 1 + extraMin * 0.22;
    speedMult *= Math.min(1.45, 1 + extraMin * 0.08);
  }
  return { hpMult, dmgMult, speedMult };
}

export function createEnemySystem() {
  const enemies = [];
  const projectiles = [];
  const puddles = [];
  const bossEffects = []; // ground slam shockwaves / telegraph rings
  const bowlingPairCooldowns = new Map();

  let nextId = 1;
  let spawnTimer = 0.4;
  let boss1Spawned = false;
  let boss2Spawned = false;
  let finalBossSpawned = false;
  let nextEndlessBossTime = RUN.FINAL_BOSS_TIME + 90;
  let endlessBossToggle = 0;
  let globalTime = 0;

  function reset() {
    enemies.length = 0;
    projectiles.length = 0;
    puddles.length = 0;
    bossEffects.length = 0;
    bowlingPairCooldowns.clear();
    nextId = 1;
    spawnTimer = 0.4;
    boss1Spawned = false;
    boss2Spawned = false;
    finalBossSpawned = false;
    nextEndlessBossTime = RUN.FINAL_BOSS_TIME + 90;
    endlessBossToggle = 0;
    globalTime = 0;
  }

  function getActiveBoss() {
    // Prioritize final boss, then any mini-boss
    let fallback = null;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.dead && e.boss) {
        if (e.finalBoss) return e;
        if (!fallback) fallback = e;
      }
    }
    return fallback;
  }

  function createEnemyEntity(kind, x, y, elapsed = 0, endless = false, isSplitChild = false) {
    const def = ENEMY_DEFS[kind] || ENEMY_DEFS.zombie;
    const { hpMult, dmgMult, speedMult } = getRunScaling(elapsed, endless);
    const maxHp = Math.max(8, Math.round(def.hp * hpMult * (def.boss ? 1.0 : 1.0)));

    return {
      id: nextId++,
      kind: def.id,
      type: def.id,
      name: def.name,
      x,
      y,
      vx: 0,
      vy: 0,
      kbVx: 0,
      kbVy: 0,
      speed: def.speed * speedMult,
      damage: Math.max(4, Math.round(def.damage * dmgMult)),
      radius: def.radius,
      hp: maxHp,
      maxHp,
      xp: def.xp,
      gold: def.gold,
      mass: def.mass || 1,
      score: def.score || 10,
      boss: !!def.boss,
      miniBoss: !!def.miniBoss,
      finalBoss: !!def.finalBoss,
      splits: !!def.splits && !isSplitChild,
      canCharge: !!def.canCharge,
      ranged: !!def.ranged,
      facing: 1,
      hitFlash: 0,
      stunTimer: 0,
      bowlingTimer: 0,
      lastHitDmg: 0,
      dead: false,
      swayPhase: Math.random() * Math.PI * 2,
      // AI states
      aiState: 'chase', // 'chase' | 'telegraph_charge' | 'charge' | 'telegraph_slam'
      aiTimer: 1.5 + Math.random() * 2.2,
      chargeAngle: 0,
      chargeDuration: 0,
      telegraph: 0,
      telegraphLength: 0,
      slamRadius: 0,
      attackCooldown: 1.4 + Math.random() * 1.6,
      puddleCooldown: 3.5 + Math.random() * 2.5,
      summonCooldown: 8.5,
      teleportCooldown: 7.0,
      phase2: false,
      contactCooldown: 0,
      bossPatternIndex: 0
    };
  }

  function spawnEnemyAt(kind, dungeon, player, elapsed, endless, minDist = 420, maxDist = 660) {
    const def = ENEMY_DEFS[kind] || ENEMY_DEFS.zombie;
    const pos = findSafeSpawnPoint(dungeon, player.x, player.y, minDist, maxDist, def.radius + 4);
    const e = createEnemyEntity(kind, pos.x, pos.y, elapsed, endless);
    enemies.push(e);
    return e;
  }

  function spawnBossNow(kind, dungeon, player, audio, spawnFloatingText, elapsed = 0, endless = false) {
    const safeKind = ENEMY_DEFS[kind] ? kind : 'giant_brute';
    const def = ENEMY_DEFS[safeKind];
    const pos = findSafeSpawnPoint(dungeon, player.x, player.y, 340, 480, def.radius + 10);
    const boss = createEnemyEntity(safeKind, pos.x, pos.y, elapsed, endless);
    // Boss spawns get dramatic puff & audio
    enemies.push(boss);
    if (audio?.playBossSpawn) audio.playBossSpawn();
    if (spawnFloatingText) {
      spawnFloatingText(boss.x, boss.y - boss.radius - 20, `${boss.name.toUpperCase()}!`, '#ff6d6d', 1.35);
    }
    bossEffects.push({
      kind: 'shockring',
      x: boss.x,
      y: boss.y,
      radius: boss.radius * 3.2,
      elapsed: 0,
      duration: 0.55,
      color: boss.finalBoss ? '#ff6d3b' : '#d96bff'
    });
    return boss;
  }

  function pickWaveEnemyKind(elapsed, endless) {
    const r = Math.random();
    if (elapsed < 45) {
      if (r < 0.72) return 'zombie';
      if (r < 0.87) return 'sprinter';
      return 'slime';
    }
    if (elapsed < 90) {
      if (r < 0.44) return 'zombie';
      if (r < 0.65) return 'sprinter';
      if (r < 0.82) return 'slime';
      if (r < 0.92) return 'ogre';
      return 'witch';
    }
    if (elapsed < 210) {
      if (r < 0.30) return 'zombie';
      if (r < 0.52) return 'sprinter';
      if (r < 0.68) return 'slime';
      if (r < 0.84) return 'ogre';
      return 'witch';
    }
    if (endless && elapsed > 300) {
      if (r < 0.18) return 'zombie';
      if (r < 0.42) return 'sprinter';
      if (r < 0.56) return 'slime';
      if (r < 0.78) return 'ogre';
      return 'witch';
    }
    // 3:30 - 5:00 dungeon siege
    if (r < 0.24) return 'zombie';
    if (r < 0.46) return 'sprinter';
    if (r < 0.62) return 'slime';
    if (r < 0.80) return 'ogre';
    return 'witch';
  }

  function spawnHexOrb(x, y, angle, speed, damage, color = '#c77dff', radius = 8, life = 3.2, kind = 'hex') {
    projectiles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius,
      damage,
      life,
      maxLife: life,
      color,
      kind
    });
  }

  function spawnPoisonPuddle(x, y, radius, damage, duration = 4.6) {
    puddles.push({
      x,
      y,
      radius,
      damage,
      elapsed: 0,
      duration,
      tickTimer: 0.25
    });
  }

  function damageEnemy(enemy, amount, opts = {}, ctxObj = {}) {
    if (!enemy || enemy.dead || enemy.hp <= 0) return false;
    const dmg = Math.max(1, Math.round(amount));
    enemy.hp -= dmg;
    enemy.hitFlash = 0.11;
    enemy.lastHitDmg = dmg;

    const { audio, spawnFloatingText, spawnParticle, onEnemyDeath, dungeon } = ctxObj;
    const kbX = opts.knockbackX || 0;
    const kbY = opts.knockbackY || 0;
    const kbMag = Math.hypot(kbX, kbY);

    if (kbMag > 0) {
      const resist = enemy.boss ? Math.max(0.14, 1 / (enemy.mass * 1.15)) : 1 / Math.max(0.65, enemy.mass);
      enemy.kbVx += kbX * resist;
      enemy.kbVy += kbY * resist;
      // Cap insane velocity spikes
      const kSpd = Math.hypot(enemy.kbVx, enemy.kbVy);
      if (kSpd > 760) {
        const s = 760 / kSpd;
        enemy.kbVx *= s;
        enemy.kbVy *= s;
      }
      if (opts.bowling || kbMag > 220) {
        enemy.bowlingTimer = enemy.boss ? 0.22 : 0.45;
      }
    } else if (opts.bowling) {
      enemy.bowlingTimer = Math.max(enemy.bowlingTimer, 0.35);
    }

    if ((opts.stun || 0) > 0) {
      const stunAmt = enemy.boss ? opts.stun * 0.35 : opts.stun;
      enemy.stunTimer = Math.max(enemy.stunTimer, stunAmt);
      if (!enemy.boss && enemy.aiState === 'telegraph_charge' && opts.stun > 0.3) {
        enemy.aiState = 'chase';
        enemy.telegraph = 0;
      }
    }

    if (spawnFloatingText && !opts.silentText) {
      const color = opts.isBowling ? '#ff9f43' : opts.isCrit ? '#ffe066' : '#fff5e6';
      const label = opts.isCrit ? `${dmg}!` : `${dmg}`;
      const scale = opts.isCrit ? 1.25 : opts.isBowling ? 1.05 : 0.92;
      spawnFloatingText(
        enemy.x + (Math.random() - 0.5) * 14,
        enemy.y - enemy.radius - 6,
        label,
        color,
        scale
      );
    }

    if (audio?.playEnemyHit && !opts.silentAudio) {
      audio.playEnemyHit(!!opts.isCrit);
    }

    if (enemy.hp <= 0) {
      enemy.dead = true;
      enemy.hp = 0;

      if (audio?.playEnemyDeath) {
        audio.playEnemyDeath(!!enemy.boss);
      }

      if (spawnParticle) {
        const burst = enemy.boss ? 34 : 9;
        const pCol = enemy.kind === 'slime' || enemy.kind === 'mini_slime'
          ? '#6ee376'
          : enemy.kind === 'witch' || enemy.kind === 'elder_witch'
          ? '#b86bff'
          : enemy.kind === 'warden'
          ? '#ff7043'
          : enemy.kind === 'ogre' || enemy.kind === 'giant_brute'
          ? '#9ea87a'
          : '#7fa86f';
        for (let i = 0; i < burst; i++) {
          const a = Math.random() * Math.PI * 2;
          const sp = (enemy.boss ? 90 : 50) + Math.random() * (enemy.boss ? 260 : 120);
          spawnParticle({
            x: enemy.x,
            y: enemy.y,
            vx: Math.cos(a) * sp,
            vy: Math.sin(a) * sp,
            life: (enemy.boss ? 0.55 : 0.28) + Math.random() * 0.25,
            size: (enemy.boss ? 6 : 3.5) + Math.random() * 3,
            color: i % 3 === 0 ? '#ffe082' : pCol
          });
        }
      }

      // Slime splits into 2 mini slimes on death!
      if (enemy.splits && enemies.filter(x => !x.dead && !x.boss).length < MAX_NON_BOSS_ENEMIES + 6) {
        for (let s = 0; s < 2; s++) {
          const ang = Math.random() * Math.PI * 2;
          const sx = enemy.x + Math.cos(ang) * 14;
          const sy = enemy.y + Math.sin(ang) * 14;
          const child = createEnemyEntity('mini_slime', sx, sy, ctxObj.elapsed || 0, !!ctxObj.endless, true);
          const resolved = dungeon ? resolveCircleWorld(child.x, child.y, child.radius, dungeon) : { x: sx, y: sy };
          child.x = resolved.x;
          child.y = resolved.y;
          child.kbVx = Math.cos(ang) * 150;
          child.kbVy = Math.sin(ang) * 150;
          enemies.push(child);
        }
      }

      if (onEnemyDeath) {
        onEnemyDeath(enemy, !!enemy.finalBoss);
      }
      return true;
    }

    return false;
  }

  function update(dt, ctxObj) {
    globalTime += dt;
    const {
      elapsed = 0,
      endless = false,
      dungeon,
      player,
      audio,
      onPlayerHit,
      onBossSpawn,
      spawnParticle,
      spawnFloatingText,
      onShake
    } = ctxObj;

    // 1. Boss Schedule
    if (!boss1Spawned && elapsed >= RUN.MINI_BOSS_1_TIME) {
      boss1Spawned = true;
      const b = spawnBossNow('giant_brute', dungeon, player, audio, spawnFloatingText, elapsed, endless);
      onBossSpawn?.(b);
    }
    if (!boss2Spawned && elapsed >= RUN.MINI_BOSS_2_TIME) {
      boss2Spawned = true;
      const b = spawnBossNow('elder_witch', dungeon, player, audio, spawnFloatingText, elapsed, endless);
      onBossSpawn?.(b);
    }
    if (!finalBossSpawned && elapsed >= RUN.FINAL_BOSS_TIME) {
      finalBossSpawned = true;
      const b = spawnBossNow('warden', dungeon, player, audio, spawnFloatingText, elapsed, endless);
      onBossSpawn?.(b);
    }
    if (endless && elapsed > RUN.FINAL_BOSS_TIME && elapsed >= nextEndlessBossTime && !getActiveBoss()) {
      nextEndlessBossTime = elapsed + 90;
      const kind = endlessBossToggle % 2 === 0 ? 'giant_brute' : 'elder_witch';
      endlessBossToggle++;
      const b = spawnBossNow(kind, dungeon, player, audio, spawnFloatingText, elapsed, endless);
      onBossSpawn?.(b);
    }

    // 2. Wave spawning
    let nonBossCount = 0;
    for (let i = 0; i < enemies.length; i++) {
      if (!enemies[i].dead && !enemies[i].boss) nonBossCount++;
    }

    spawnTimer -= dt;
    if (spawnTimer <= 0 && nonBossCount < MAX_NON_BOSS_ENEMIES) {
      const progress = Math.min(elapsed / 300, 1);
      let interval = 1.05 - progress * 0.56;
      let packSize = 1 + Math.floor(progress * 2.6 + Math.random() * 1.4);

      if (endless && elapsed > 300) {
        const extra = (elapsed - 300) / 120;
        interval = Math.max(0.32, interval - extra * 0.12);
        packSize = Math.min(7, packSize + Math.floor(extra * 1.5));
      }

      spawnTimer = Math.max(0.32, interval);
      const count = Math.min(packSize, MAX_NON_BOSS_ENEMIES - nonBossCount);
      for (let k = 0; k < count; k++) {
        const kind = pickWaveEnemyKind(elapsed, endless);
        spawnEnemyAt(kind, dungeon, player, elapsed, endless, 430, 670);
      }
    }

    // Tick bowling pair cooldowns
    for (const [key, t] of bowlingPairCooldowns.entries()) {
      if (t - dt <= 0) bowlingPairCooldowns.delete(key);
      else bowlingPairCooldowns.set(key, t - dt);
    }

    // 3. Build spatial hash grid for fast separation & bowling collision
    const grid = new Map();
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead) continue;
      const gx = Math.floor(e.x / CELL_SIZE);
      const gy = Math.floor(e.y / CELL_SIZE);
      const k = `${gx},${gy}`;
      let arr = grid.get(k);
      if (!arr) {
        arr = [];
        grid.set(k, arr);
      }
      arr.push(e);
    }

    // 4. Update each enemy (snapshot so newly split mini_slime children skip this frame)
    const enemySnapshot = enemies.slice();
    for (let i = 0; i < enemySnapshot.length; i++) {
      const e = enemySnapshot[i];
      if (e.dead) continue;

      if (e.hitFlash > 0) e.hitFlash -= dt;
      if (e.stunTimer > 0) e.stunTimer -= dt;
      if (e.bowlingTimer > 0) e.bowlingTimer -= dt;
      if (e.contactCooldown > 0) e.contactCooldown -= dt;

      const dx = player.x - e.x;
      const dy = player.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      const angToPlayer = Math.atan2(dy, dx);

      // Soft reposition if drifted super far from player
      if (!e.boss && dist > 980) {
        const p = findSafeSpawnPoint(dungeon, player.x, player.y, 480, 640, e.radius + 4);
        e.x = p.x;
        e.y = p.y;
        continue;
      }

      let moveX = 0;
      let moveY = 0;

      if (e.stunTimer > 0) {
        e.telegraph = 0;
      } else if (e.kind === 'ogre') {
        e.aiTimer -= dt;
        if (e.aiState === 'chase') {
          moveX = Math.cos(angToPlayer) * e.speed;
          moveY = Math.sin(angToPlayer) * e.speed;
          if (e.aiTimer <= 0 && dist < 340 && dist > 75) {
            e.aiState = 'telegraph_charge';
            e.aiTimer = 0.65;
            e.chargeAngle = angToPlayer;
            e.telegraphLength = 240;
          }
        } else if (e.aiState === 'telegraph_charge') {
          e.telegraph = Math.max(0.05, e.aiTimer);
          e.facing = Math.cos(e.chargeAngle) >= 0 ? 1 : -1;
          if (e.aiTimer <= 0) {
            e.aiState = 'charge';
            e.aiTimer = 0.56;
            e.telegraph = 0;
          }
        } else if (e.aiState === 'charge') {
          const chargeSpd = e.speed * 4.5;
          moveX = Math.cos(e.chargeAngle) * chargeSpd;
          moveY = Math.sin(e.chargeAngle) * chargeSpd;
          if (spawnParticle && Math.random() < 0.45) {
            spawnParticle({
              x: e.x,
              y: e.y + e.radius * 0.4,
              vx: -moveX * 0.15 + (Math.random() - 0.5) * 40,
              vy: (Math.random() - 0.5) * 30,
              life: 0.25,
              size: 4,
              color: '#ff9e7d'
            });
          }
          if (e.aiTimer <= 0) {
            e.aiState = 'chase';
            e.aiTimer = 2.6 + Math.random() * 1.4;
          }
        }
      } else if (e.kind === 'witch') {
        // Keep medium range (170 - 320px)
        const strafe = Math.sin(globalTime * 1.8 + e.swayPhase) * 0.48;
        if (dist < 170) {
          const away = angToPlayer + Math.PI + strafe;
          moveX = Math.cos(away) * e.speed * 1.05;
          moveY = Math.sin(away) * e.speed * 1.05;
        } else if (dist > 320) {
          moveX = Math.cos(angToPlayer + strafe * 0.5) * e.speed;
          moveY = Math.sin(angToPlayer + strafe * 0.5) * e.speed;
        } else {
          const tangent = angToPlayer + (strafe >= 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
          moveX = Math.cos(tangent) * e.speed * 0.65;
          moveY = Math.sin(tangent) * e.speed * 0.65;
        }

        e.attackCooldown -= dt;
        if (e.attackCooldown <= 0 && dist < 480) {
          e.attackCooldown = 2.5 + Math.random() * 0.8;
          spawnHexOrb(e.x, e.y, angToPlayer, 205, Math.round(e.damage * 0.95), '#c77dff', 8, 3.4, 'hex');
          if (audio?.playWitchZap) audio.playWitchZap();
        }

        e.puddleCooldown -= dt;
        if (e.puddleCooldown <= 0 && dist < 420) {
          e.puddleCooldown = 5.4 + Math.random() * 2.0;
          spawnPoisonPuddle(player.x + (Math.random() - 0.5) * 40, player.y + (Math.random() - 0.5) * 40, 44, Math.max(5, Math.round(e.damage * 0.5)), 4.6);
        }
      } else if (e.kind === 'giant_brute') {
        e.aiTimer -= dt;
        e.summonCooldown -= dt;
        if (e.aiState === 'chase') {
          moveX = Math.cos(angToPlayer) * e.speed;
          moveY = Math.sin(angToPlayer) * e.speed;
          if (e.aiTimer <= 0) {
            if (dist < 175) {
              e.aiState = 'telegraph_slam';
              e.aiTimer = 0.85;
              e.slamRadius = 155;
            } else {
              e.aiState = 'telegraph_charge';
              e.aiTimer = 0.72;
              e.chargeAngle = angToPlayer;
              e.telegraphLength = 310;
            }
          }
          if (e.summonCooldown <= 0 && nonBossCount < MAX_NON_BOSS_ENEMIES - 3) {
            e.summonCooldown = 10.5;
            const cnt = 2 + (Math.random() < 0.5 ? 1 : 0);
            for (let s = 0; s < cnt; s++) {
              const a = (Math.PI * 2 * s) / cnt + Math.random() * 0.4;
              const sp = createEnemyEntity('sprinter', e.x + Math.cos(a) * 58, e.y + Math.sin(a) * 58, elapsed, endless);
              const rpos = resolveCircleWorld(sp.x, sp.y, sp.radius, dungeon);
              sp.x = rpos.x;
              sp.y = rpos.y;
              enemies.push(sp);
            }
            spawnFloatingText?.(e.x, e.y - e.radius - 16, 'SUMMON!', '#a3e635', 1.05);
          }
        } else if (e.aiState === 'telegraph_charge') {
          e.telegraph = Math.max(0.05, e.aiTimer);
          e.facing = Math.cos(e.chargeAngle) >= 0 ? 1 : -1;
          if (e.aiTimer <= 0) {
            e.aiState = 'charge';
            e.aiTimer = 0.65;
            e.telegraph = 0;
          }
        } else if (e.aiState === 'charge') {
          moveX = Math.cos(e.chargeAngle) * e.speed * 4.2;
          moveY = Math.sin(e.chargeAngle) * e.speed * 4.2;
          if (e.aiTimer <= 0) {
            e.aiState = 'chase';
            e.aiTimer = 2.4;
          }
        } else if (e.aiState === 'telegraph_slam') {
          e.telegraph = Math.max(0.05, e.aiTimer);
          if (e.aiTimer <= 0) {
            e.telegraph = 0;
            e.aiState = 'chase';
            e.aiTimer = 2.8;
            onShake?.(9);
            if (audio?.playSlam) audio.playSlam();
            bossEffects.push({
              kind: 'shockring',
              x: e.x,
              y: e.y,
              radius: e.slamRadius,
              elapsed: 0,
              duration: 0.42,
              color: '#ff6d3b'
            });
            if (Math.hypot(player.x - e.x, player.y - e.y) <= e.slamRadius + (player.radius || 15)) {
              if ((player.jumpZ || 0) <= 18) {
                onPlayerHit?.(e.damage, e);
              }
            }
          }
        }
      } else if (e.kind === 'elder_witch') {
        const strafe = Math.sin(globalTime * 1.4 + e.swayPhase) * 0.6;
        if (dist < 190) {
          moveX = Math.cos(angToPlayer + Math.PI + strafe * 0.5) * e.speed;
          moveY = Math.sin(angToPlayer + Math.PI + strafe * 0.5) * e.speed;
        } else if (dist > 340) {
          moveX = Math.cos(angToPlayer) * e.speed;
          moveY = Math.sin(angToPlayer) * e.speed;
        } else {
          const tan = angToPlayer + Math.PI * 0.5 * (strafe >= 0 ? 1 : -1);
          moveX = Math.cos(tan) * e.speed * 0.85;
          moveY = Math.sin(tan) * e.speed * 0.85;
        }

        e.attackCooldown -= dt;
        if (e.attackCooldown <= 0) {
          e.bossPatternIndex = (e.bossPatternIndex + 1) % 3;
          if (e.bossPatternIndex === 0) {
            // Rotating ring of hex orbs
            const n = 10;
            const offset = globalTime * 1.3;
            for (let k = 0; k < n; k++) {
              spawnHexOrb(e.x, e.y, offset + (Math.PI * 2 * k) / n, 195, Math.round(e.damage * 0.85), '#e06bff', 9, 3.8, 'hex');
            }
            e.attackCooldown = 2.6;
          } else {
            // Aimed spread of 5 fast hex orbs
            for (let k = -2; k <= 2; k++) {
              spawnHexOrb(e.x, e.y, angToPlayer + k * 0.22, 235, Math.round(e.damage * 0.9), '#c77dff', 9, 3.4, 'hex');
            }
            e.attackCooldown = 2.1;
          }
          if (audio?.playWitchZap) audio.playWitchZap();
        }

        e.puddleCooldown -= dt;
        if (e.puddleCooldown <= 0) {
          e.puddleCooldown = 4.6;
          for (let p = 0; p < 2; p++) {
            const ox = p === 0 ? 0 : (Math.random() - 0.5) * 140;
            const oy = p === 0 ? 0 : (Math.random() - 0.5) * 140;
            spawnPoisonPuddle(player.x + ox, player.y + oy, 54, Math.max(6, Math.round(e.damage * 0.45)), 5.2);
          }
        }

        e.teleportCooldown -= dt;
        if (e.teleportCooldown <= 0) {
          e.teleportCooldown = 7.5;
          if (spawnParticle) {
            for (let p = 0; p < 16; p++) {
              const a = Math.random() * Math.PI * 2;
              spawnParticle({
                x: e.x,
                y: e.y,
                vx: Math.cos(a) * (60 + Math.random() * 120),
                vy: Math.sin(a) * (60 + Math.random() * 120),
                life: 0.4,
                size: 5,
                color: '#d97dff'
              });
            }
          }
          const tp = findSafeSpawnPoint(dungeon, player.x, player.y, 240, 380, e.radius + 8);
          e.x = tp.x;
          e.y = tp.y;
          if (spawnParticle) {
            for (let p = 0; p < 14; p++) {
              const a = Math.random() * Math.PI * 2;
              spawnParticle({
                x: e.x,
                y: e.y,
                vx: Math.cos(a) * (50 + Math.random() * 100),
                vy: Math.sin(a) * (50 + Math.random() * 100),
                life: 0.35,
                size: 5,
                color: '#e0aaff'
              });
            }
          }
        }
      } else if (e.kind === 'warden') {
        // Phase 2 below 50% HP!
        if (!e.phase2 && e.hp <= e.maxHp * 0.5) {
          e.phase2 = true;
          e.speed *= 1.24;
          spawnFloatingText?.(e.x, e.y - e.radius - 26, 'PHASE 2: ENRAGED!', '#ff5722', 1.35);
          onShake?.(12);
          bossEffects.push({
            kind: 'shockring',
            x: e.x,
            y: e.y,
            radius: 260,
            elapsed: 0,
            duration: 0.6,
            color: '#ff5722'
          });
        }

        e.aiTimer -= dt;
        const speedMult = e.phase2 ? 1.25 : 1.0;

        if (e.aiState === 'chase') {
          moveX = Math.cos(angToPlayer) * e.speed * speedMult;
          moveY = Math.sin(angToPlayer) * e.speed * speedMult;
          if (e.aiTimer <= 0) {
            e.bossPatternIndex = (e.bossPatternIndex + 1) % 3;
            if (e.bossPatternIndex === 0) {
              e.aiState = 'telegraph_charge';
              e.aiTimer = e.phase2 ? 0.52 : 0.68;
              e.chargeAngle = angToPlayer;
              e.telegraphLength = 380;
            } else if (e.bossPatternIndex === 1) {
              e.aiState = 'telegraph_slam';
              e.aiTimer = e.phase2 ? 0.68 : 0.85;
              e.slamRadius = e.phase2 ? 205 : 175;
            } else {
              // Radial bolt volley!
              const bolts = e.phase2 ? 14 : 10;
              const base = angToPlayer;
              for (let k = 0; k < bolts; k++) {
                const a = base + (Math.PI * 2 * k) / bolts;
                spawnHexOrb(e.x, e.y, a, e.phase2 ? 265 : 225, Math.round(e.damage * 0.82), '#ff7043', 10, 3.8, 'warden');
              }
              if (e.phase2) {
                for (let k = -2; k <= 2; k++) {
                  spawnHexOrb(e.x, e.y, angToPlayer + k * 0.19, 295, Math.round(e.damage * 0.8), '#ffd166', 9, 3.4, 'warden');
                }
              }
              if (audio?.playFireball) audio.playFireball();
              e.aiTimer = e.phase2 ? 1.75 : 2.35;
            }
          }
        } else if (e.aiState === 'telegraph_charge') {
          e.telegraph = Math.max(0.05, e.aiTimer);
          e.facing = Math.cos(e.chargeAngle) >= 0 ? 1 : -1;
          if (e.aiTimer <= 0) {
            e.aiState = 'charge';
            e.aiTimer = e.phase2 ? 0.72 : 0.62;
            e.telegraph = 0;
          }
        } else if (e.aiState === 'charge') {
          moveX = Math.cos(e.chargeAngle) * e.speed * (e.phase2 ? 4.8 : 4.2);
          moveY = Math.sin(e.chargeAngle) * e.speed * (e.phase2 ? 4.8 : 4.2);
          if (spawnParticle && Math.random() < 0.65) {
            spawnParticle({
              x: e.x,
              y: e.y,
              vx: (Math.random() - 0.5) * 60,
              vy: (Math.random() - 0.5) * 60,
              life: 0.25,
              size: 5,
              color: '#ff6d3b'
            });
          }
          if (e.aiTimer <= 0) {
            e.aiState = 'chase';
            e.aiTimer = e.phase2 ? 1.45 : 2.0;
          }
        } else if (e.aiState === 'telegraph_slam') {
          e.telegraph = Math.max(0.05, e.aiTimer);
          if (e.aiTimer <= 0) {
            e.telegraph = 0;
            e.aiState = 'chase';
            e.aiTimer = e.phase2 ? 1.55 : 2.15;
            onShake?.(12);
            if (audio?.playSlam) audio.playSlam();
            bossEffects.push({
              kind: 'shockring',
              x: e.x,
              y: e.y,
              radius: e.slamRadius,
              elapsed: 0,
              duration: 0.48,
              color: e.phase2 ? '#ff3d00' : '#ff9100'
            });
            // Fire 6 bonus fissure sparks outward in phase 2
            if (e.phase2) {
              for (let k = 0; k < 8; k++) {
                const a = (Math.PI * 2 * k) / 8 + globalTime * 0.6;
                spawnHexOrb(e.x, e.y, a, 240, Math.round(e.damage * 0.72), '#ffd166', 8, 3.0, 'warden');
              }
            }
            if (Math.hypot(player.x - e.x, player.y - e.y) <= e.slamRadius + (player.radius || 15)) {
              if ((player.jumpZ || 0) <= 18) {
                onPlayerHit?.(e.damage, e);
              }
            }
          }
        }
      } else if (e.kind === 'sprinter') {
        const burst = Math.sin(globalTime * 5.2 + e.swayPhase) > 0.45 ? 1.38 : 0.92;
        moveX = Math.cos(angToPlayer) * e.speed * burst;
        moveY = Math.sin(angToPlayer) * e.speed * burst;
      } else {
        // zombie, slime, mini_slime
        const sway = Math.sin(globalTime * 2.8 + e.swayPhase) * (e.kind === 'zombie' ? 0.18 : 0.12);
        moveX = Math.cos(angToPlayer + sway) * e.speed;
        moveY = Math.sin(angToPlayer + sway) * e.speed;
      }

      // Apply knockback decay
      const damping = Math.exp(-7.2 * dt);
      e.kbVx *= damping;
      e.kbVy *= damping;
      if (Math.hypot(e.kbVx, e.kbVy) < 6) {
        e.kbVx = 0;
        e.kbVy = 0;
      }

      e.vx = moveX + e.kbVx;
      e.vy = moveY + e.kbVy;

      if (Math.abs(e.vx) > 6) e.facing = e.vx >= 0 ? 1 : -1;

      e.x += e.vx * dt;
      e.y += e.vy * dt;

      // Enemy-enemy separation AND Bowling Physics!
      const gx = Math.floor(e.x / CELL_SIZE);
      const gy = Math.floor(e.y / CELL_SIZE);
      const eSpeed = Math.hypot(e.kbVx, e.kbVy);

      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const bucket = grid.get(`${gx + ox},${gy + oy}`);
          if (!bucket) continue;
          for (let j = 0; j < bucket.length; j++) {
            const other = bucket[j];
            if (other === e || other.dead) continue;
            const ddx = other.x - e.x;
            const ddy = other.y - e.y;
            const d = Math.hypot(ddx, ddy);
            const minD = e.radius + other.radius;
            if (d >= minD || d === 0) continue;

            const nx = ddx / d;
            const ny = ddy / d;
            const overlap = minD - d;

            // Soft separation weighted by mass
            const totalMass = e.mass + other.mass;
            const wE = other.mass / totalMass;
            const wO = e.mass / totalMass;
            const push = Math.min(overlap * 0.45, 8);
            e.x -= nx * push * wE;
            e.y -= ny * push * wE;
            other.x += nx * push * wO;
            other.y += ny * push * wO;

            // Bowling chain collision!
            if (e.bowlingTimer > 0 && eSpeed > 95) {
              const pairKey = e.id < other.id ? `${e.id}:${other.id}` : `${other.id}:${e.id}`;
              if (!bowlingPairCooldowns.has(pairKey)) {
                bowlingPairCooldowns.set(pairKey, 0.28);
                const bowlDmg = Math.max(12, Math.round((e.lastHitDmg || 22) * 0.55));
                const bowlKb = Math.max(200, Math.min(390, eSpeed * 0.78));
                damageEnemy(
                  other,
                  bowlDmg,
                  {
                    knockbackX: nx * bowlKb,
                    knockbackY: ny * bowlKb,
                    bowling: true,
                    isBowling: true,
                    stun: 0.14,
                    silentAudio: true
                  },
                  ctxObj
                );
                if (audio?.playBonk) audio.playBonk(false);
                if (spawnFloatingText && Math.random() < 0.7) {
                  spawnFloatingText(other.x, other.y - other.radius - 18, 'BONK!', '#ffae42', 1.0);
                }
                if (spawnParticle) {
                  for (let p = 0; p < 5; p++) {
                    const pa = Math.random() * Math.PI * 2;
                    spawnParticle({
                      x: (e.x + other.x) * 0.5,
                      y: (e.y + other.y) * 0.5,
                      vx: Math.cos(pa) * (80 + Math.random() * 120),
                      vy: Math.sin(pa) * (80 + Math.random() * 120),
                      life: 0.22,
                      size: 4,
                      color: p % 2 === 0 ? '#ffe066' : '#ff9f43'
                    });
                  }
                }
              }
            }
          }
        }
      }

      // Resolve world/pillar collision
      if (dungeon) {
        const res = resolveCircleWorld(e.x, e.y, e.radius, dungeon);
        e.x = res.x;
        e.y = res.y;
      }

      // Player contact damage (skip if airborne high during Space Jump!)
      if (e.contactCooldown <= 0 && !e.dead && (player.jumpZ || 0) <= 16) {
        const pd = Math.hypot(player.x - e.x, player.y - e.y);
        if (pd < e.radius + (player.radius || 15) - 2) {
          e.contactCooldown = 0.55;
          onPlayerHit?.(e.damage, e);
        }
      }
    }

    // Remove dead enemies in place (keeps array ref stable)
    for (let i = enemies.length - 1; i >= 0; i--) {
      if (enemies[i].dead) enemies.splice(i, 1);
    }

    // 5. Update enemy projectiles
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;

      let remove = p.life <= 0;
      if (!remove && dungeon) {
        const res = resolveCircleWorld(p.x, p.y, p.radius, dungeon);
        if (res.hitWall) remove = true;
      }
      if (!remove && (player.jumpZ || 0) <= 20) {
        const d = Math.hypot(player.x - p.x, player.y - p.y);
        if (d < p.radius + (player.radius || 15) - 2) {
          onPlayerHit?.(p.damage, p);
          remove = true;
        }
      }
      if (remove) projectiles.splice(i, 1);
    }

    // 6. Update poison puddles
    for (let i = puddles.length - 1; i >= 0; i--) {
      const pd = puddles[i];
      pd.elapsed += dt;
      pd.tickTimer -= dt;
      if (pd.tickTimer <= 0 && (player.jumpZ || 0) <= 12) {
        if (Math.hypot(player.x - pd.x, player.y - pd.y) < pd.radius + (player.radius || 15) * 0.4) {
          pd.tickTimer = 0.6;
          onPlayerHit?.(pd.damage, pd);
        }
      }
      if (pd.elapsed >= pd.duration) puddles.splice(i, 1);
    }

    // 7. Update boss shockwave effects
    for (let i = bossEffects.length - 1; i >= 0; i--) {
      bossEffects[i].elapsed += dt;
      if (bossEffects[i].elapsed >= bossEffects[i].duration) {
        bossEffects.splice(i, 1);
      }
    }
  }

  function draw(ctx, time = globalTime) {
    // 1. Poison puddles
    for (let i = 0; i < puddles.length; i++) {
      const p = puddles[i];
      const fadeIn = clamp(p.elapsed / 0.35, 0, 1);
      const fadeOut = clamp((p.duration - p.elapsed) / 0.6, 0, 1);
      const alpha = Math.min(fadeIn, fadeOut) * 0.8;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.radius, p.radius * 0.72, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#386b2a';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#9dff57';
      ctx.stroke();

      // Bubbling spots
      for (let b = 0; b < 4; b++) {
        const ba = b * 1.6 + time * 1.2;
        const br = p.radius * (0.28 + 0.25 * Math.sin(b * 2.1 + p.x));
        const bx = p.x + Math.cos(ba) * br;
        const by = p.y + Math.sin(ba) * br * 0.65;
        const bsz = 2.5 + Math.abs(Math.sin(time * 4 + b)) * 3;
        ctx.beginPath();
        ctx.arc(bx, by, bsz, 0, Math.PI * 2);
        ctx.fillStyle = '#c8ff8c';
        ctx.fill();
      }
      ctx.restore();
    }

    // 2. Boss shockwave rings
    for (let i = 0; i < bossEffects.length; i++) {
      const fx = bossEffects[i];
      const t = clamp(fx.elapsed / fx.duration, 0, 1);
      const r = fx.radius * (0.22 + 0.78 * (1 - Math.pow(1 - t, 3)));
      ctx.save();
      ctx.globalAlpha = (1 - t) * 0.9;
      ctx.beginPath();
      ctx.arc(fx.x, fx.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = fx.color;
      ctx.lineWidth = 10 * (1 - t * 0.5);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Telegraph charge lanes & slam rings
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (e.dead || e.telegraph <= 0) continue;
      ctx.save();
      if (e.aiState === 'telegraph_charge') {
        const len = e.telegraphLength || 220;
        const w = e.radius * 1.65;
        ctx.translate(e.x, e.y);
        ctx.rotate(e.chargeAngle);
        const pulse = 0.22 + Math.sin(time * 28) * 0.12;
        ctx.fillStyle = `rgba(255, 58, 58, ${pulse})`;
        ctx.fillRect(0, -w * 0.5, len, w);
        ctx.strokeStyle = 'rgba(255, 110, 90, 0.85)';
        ctx.lineWidth = 2;
        ctx.strokeRect(0, -w * 0.5, len, w);
        // Arrow tip
        ctx.beginPath();
        ctx.moveTo(len, -w * 0.6);
        ctx.lineTo(len + 18, 0);
        ctx.lineTo(len, w * 0.6);
        ctx.closePath();
        ctx.fillStyle = 'rgba(255, 80, 60, 0.75)';
        ctx.fill();
      } else if (e.aiState === 'telegraph_slam') {
        const r = e.slamRadius || 150;
        const pulse = 0.16 + Math.sin(time * 26) * 0.10;
        ctx.beginPath();
        ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 70, 40, ${pulse})`;
        ctx.fill();
        ctx.strokeStyle = '#ff5722';
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 6]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // 4. Sort & draw enemies by Y for crisp 3/4 depth!
    const drawOrder = enemies.slice().sort((a, b) => a.y - b.y);
    for (let i = 0; i < drawOrder.length; i++) {
      const e = drawOrder[i];
      if (e.dead) continue;

      if (e.boss && e.phase2) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.radius + 12 + Math.sin(time * 12) * 3, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255, 87, 34, 0.65)';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.restore();
      }

      drawEnemy(ctx, e, time);

      // Compact in-world HP bar for bosses & damaged tough enemies (ogres)
      if (e.boss || (e.kind === 'ogre' && e.hp < e.maxHp)) {
        const bw = e.boss ? e.radius * 2.1 : 34;
        const bh = e.boss ? 6 : 4;
        const bx = e.x - bw * 0.5;
        const by = e.y - e.radius * 1.5 - (e.boss ? 16 : 8);
        const pct = clamp(e.hp / e.maxHp, 0, 1);
        ctx.save();
        ctx.fillStyle = '#14101c';
        ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
        ctx.fillStyle = '#3a2433';
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = e.finalBoss ? '#ff5722' : e.boss ? '#d96bff' : '#ff6b6b';
        ctx.fillRect(bx, by, bw * pct, bh);
        ctx.restore();
      }
    }

    // 5. Enemy projectiles
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      ctx.save();
      const grad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, p.radius * 2.1);
      grad.addColorStop(0, '#fff5ff');
      grad.addColorStop(0.45, p.color);
      grad.addColorStop(1, 'rgba(100, 0, 120, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius * 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#14101c';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(p.x - 2, p.y - 2, p.radius * 0.4, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
    }
  }

  return {
    reset,
    enemies,
    projectiles,
    puddles,
    getActiveBoss,
    spawnBossNow,
    update,
    damageEnemy,
    draw
  };
}
