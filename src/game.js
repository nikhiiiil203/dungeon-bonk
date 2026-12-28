import {
  WORLD,
  RUN,
  PLAYER_BASE,
  DEFAULT_CUSTOMIZATION,
  WEAPON_DEFS,
  PASSIVE_DEFS,
  SHRINE_BUFFS,
  getCustomizationColors
} from './config.js';
import {
  loadCustomization,
  saveCustomization,
  loadStats,
  recordRunResult,
  loadMuted,
  saveMuted
} from './storage.js';
import { createAudio } from './audio.js';
import {
  drawHero,
  drawProp,
  drawPickup,
  drawShrine
} from './sprites.js';
import {
  createDungeon,
  resolveCircleWorld,
  damagePropsInCircle,
  drawDungeonFloor,
  drawDungeonObstacles,
  drawDungeonLighting
} from './dungeon.js';
import { createWeaponSystem } from './weapons.js';
import { createEnemySystem } from './enemies.js';
import { createUI } from './ui.js';

const MAX_PICKUPS = 280;
const MAX_PARTICLES = 360;
const MAX_TEXTS = 90;
const MAX_RINGS = 32;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + diff * t;
}

function xpRequiredForLevel(level) {
  return Math.floor(24 + (level - 1) * 18 + Math.pow(level - 1, 1.38) * 6);
}

function getTierForXp(xp) {
  if (xp >= 30) return 3;
  if (xp >= 15) return 2;
  return 1;
}

function formatShrineName(shrine) {
  if (shrine && shrine.name) return shrine.name;
  return 'Charge Shrine';
}

function shuffleInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export function createGame(canvas, providedUI = null) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const audio = createAudio(loadMuted());
  const weaponSystem = createWeaponSystem();
  const enemySystem = createEnemySystem();

  let customization = loadCustomization() || { ...DEFAULT_CUSTOMIZATION };
  let lifetimeStats = loadStats();
  let dungeon = createDungeon();

  // Viewport & DPR
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  // Core game state
  let state = 'lobby';
  let rafId = 0;
  let running = false;
  let lastFrameTime = 0;
  let worldTime = 0;
  let elapsed = 0;
  let endless = false;
  let hasWon = false;
  let pendingVictoryTimer = 0;
  let hudSyncTimer = 0;
  let score = 0;
  let kills = 0;
  let runGold = 0;
  let pendingLevelUps = 0;
  let currentShrineId = null;
  let activeShrineHint = null;

  // Camera & juice
  let camX = WORLD.WIDTH * 0.5;
  let camY = WORLD.HEIGHT * 0.5;
  let shakeMag = 0;
  let shakeDirX = 0;
  let shakeDirY = 0;
  let hitstopTimer = 0;
  let screenFlashColor = '#ff3b3b';
  let screenFlashAlpha = 0;
  let lastSwingWeaponId = customization.starter || 'bat';

  // Entities & VFX pools
  let pickups = [];
  let particles = [];
  let floatingTexts = [];
  let rings = [];
  let afterimages = [];
  let pickupIdCounter = 1;

  // Player state
  const player = {
    x: WORLD.WIDTH * 0.5,
    y: WORLD.HEIGHT * 0.5,
    vx: 0,
    vy: 0,
    radius: PLAYER_BASE.RADIUS,
    hp: PLAYER_BASE.MAX_HP,
    maxHp: PLAYER_BASE.MAX_HP,
    xp: 0,
    xpNeeded: xpRequiredForLevel(1),
    level: 1,
    aimAngle: 0,
    walkPhase: 0,
    hitFlash: 0,
    shieldFlash: 0,
    invulnTimer: 0,
    dashTimer: 0,
    dashCooldown: 0,
    dashDirX: 1,
    dashDirY: 0,
    jumpTimer: 0,
    jumpCooldown: 0,
    jumpZ: 0,
    afterimageTimer: 0,
    capeTrailTimer: 0
  };

  let passives = {};
  let shrineBuffs = {};
  let playerStats = computePlayerStats();

  // Input tracking
  const keys = new Set();
  let mouseScreenX = viewW * 0.5;
  let mouseScreenY = viewH * 0.5;
  let mouseActiveTimer = 0;

  // UI callbacks & instance
  const uiCallbacks = {
    onStart(nextCust) {
      audio.unlock();
      if (nextCust) {
        customization = { ...DEFAULT_CUSTOMIZATION, ...nextCust };
        saveCustomization(customization);
      }
      startNewRun();
    },
    onCustomizationChange(nextCust) {
      if (!nextCust) return;
      customization = { ...DEFAULT_CUSTOMIZATION, ...nextCust };
      saveCustomization(customization);
      if (state === 'lobby') {
        lastSwingWeaponId = customization.starter || 'bat';
      }
    },
    onResume() {
      resumeGame();
    },
    onRestart() {
      audio.unlock();
      startNewRun();
    },
    onBackToLobby() {
      toLobby();
    },
    onToggleMute() {
      toggleMute();
    },
    onTogglePause() {
      if (state === 'playing') pauseGame();
      else if (state === 'paused') resumeGame();
    },
    onSelectLevelUpChoice(choice) {
      applyLevelUpChoice(choice);
    },
    onSelectShrineBuff(buffId) {
      applyShrineBuff(buffId);
    },
    onCloseChestModal() {
      closeChestModal();
    },
    onEnterEndless() {
      enterEndlessMode();
    },
    onTouchDash() {
      audio.unlock();
      if (state === 'playing') triggerDash();
    },
    onTouchSlam() {
      audio.unlock();
      if (state === 'playing') triggerJump();
    }
  };

  const ui = providedUI || createUI(uiCallbacks);

  // ---------- Stats & Helpers ----------

  function computePlayerStats() {
    const strLvl = passives.strength || 0;
    const hasteLvl = passives.haste || 0;
    const critLvl = passives.crit || 0;
    const areaLvl = passives.area || 0;
    const kbLvl = passives.knockback || 0;
    const spdLvl = passives.speed || 0;
    const hpLvl = passives.maxhp || 0;
    const magLvl = passives.magnet || 0;

    const fury = shrineBuffs.fury || 0;
    const zephyr = shrineBuffs.zephyr || 0;
    const bastion = shrineBuffs.bastion || 0;
    const harvest = shrineBuffs.harvest || 0;

    const damageMult = 1 + strLvl * PASSIVE_DEFS.strength.perLevel + fury * 0.18;
    const hasteMult = 1 + hasteLvl * PASSIVE_DEFS.haste.perLevel + zephyr * 0.15;
    const critChance = clamp(0.08 + critLvl * PASSIVE_DEFS.crit.perLevel + fury * 0.10, 0, 0.80);
    const critMult = 1.75;
    const areaMult = 1 + areaLvl * PASSIVE_DEFS.area.perLevel;
    const knockbackMult = 1 + kbLvl * PASSIVE_DEFS.knockback.perLevel + bastion * 0.25;
    const speedMult = 1 + spdLvl * PASSIVE_DEFS.speed.perLevel + zephyr * 0.15;
    const moveSpeed = PLAYER_BASE.SPEED * speedMult;
    const maxHp = Math.round(
      PLAYER_BASE.MAX_HP + hpLvl * PASSIVE_DEFS.maxhp.perLevel + bastion * 45
    );
    const magnetRadius = Math.round(
      PLAYER_BASE.MAGNET_RADIUS * (1 + magLvl * PASSIVE_DEFS.magnet.perLevel + harvest * 0.40)
    );

    return {
      damageMult,
      attackSpeedMult: hasteMult,
      hasteMult,
      cooldownMult: 1 / Math.max(0.25, hasteMult),
      critChance,
      critMult,
      areaMult,
      knockbackMult,
      speedMult,
      moveSpeed,
      maxHp,
      magnetRadius
    };
  }

  function refreshStats(preserveRatio = false) {
    const prevMax = player.maxHp || PLAYER_BASE.MAX_HP;
    playerStats = computePlayerStats();
    player.maxHp = playerStats.maxHp;
    if (preserveRatio && prevMax > 0) {
      player.hp = Math.round((player.hp / prevMax) * player.maxHp);
    }
    player.hp = clamp(player.hp, 0, player.maxHp);
  }

  function addShake(amount, dirX = 0, dirY = 0) {
    if (amount <= shakeMag) return;
    shakeMag = Math.min(22, amount);
    const len = Math.hypot(dirX, dirY);
    if (len > 0.001) {
      shakeDirX = dirX / len;
      shakeDirY = dirY / len;
    } else {
      shakeDirX = 0;
      shakeDirY = 0;
    }
  }

  function addHitstop(duration) {
    hitstopTimer = Math.max(hitstopTimer, Math.min(0.14, duration));
  }

  function flashScreen(color, alpha = 0.25) {
    screenFlashColor = color;
    screenFlashAlpha = Math.max(screenFlashAlpha, alpha);
  }

  function spawnParticle(p) {
    if (!p || particles.length >= MAX_PARTICLES) return;
    const life = p.life ?? 0.45;
    particles.push({
      x: p.x ?? player.x,
      y: p.y ?? player.y,
      vx: p.vx ?? 0,
      vy: p.vy ?? 0,
      size: p.size ?? 4,
      color: p.color ?? '#ffffff',
      life,
      maxLife: p.maxLife ?? life,
      gravity: p.gravity ?? 0,
      drag: p.drag ?? 4,
      shape: p.shape ?? 'square',
      glow: Boolean(p.glow),
      shrink: p.shrink !== false
    });
  }

  function spawnBurst(x, y, count, opts = {}) {
    const colors = opts.colors || ['#ffae42', '#fff2a6', '#ffffff'];
    const minSpeed = opts.minSpeed ?? 55;
    const maxSpeed = opts.maxSpeed ?? 220;
    const minSize = opts.minSize ?? 2.5;
    const maxSize = opts.maxSize ?? 5.5;
    const minLife = opts.minLife ?? 0.22;
    const maxLife = opts.maxLife ?? 0.55;
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = minSpeed + Math.random() * (maxSpeed - minSpeed);
      spawnParticle({
        x: x + (Math.random() - 0.5) * (opts.spread ?? 6),
        y: y + (Math.random() - 0.5) * (opts.spread ?? 6),
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd + (opts.biasY ?? 0),
        size: minSize + Math.random() * (maxSize - minSize),
        color: colors[Math.floor(Math.random() * colors.length)],
        life: minLife + Math.random() * (maxLife - minLife),
        gravity: opts.gravity ?? 0,
        drag: opts.drag ?? 4.5,
        glow: opts.glow ?? false
      });
    }
  }

  function spawnRing(x, y, startRadius, endRadius, color, duration = 0.35, lineWidth = 5) {
    if (rings.length >= MAX_RINGS) rings.shift();
    rings.push({
      x,
      y,
      startRadius,
      endRadius,
      color,
      life: duration,
      maxLife: duration,
      lineWidth
    });
  }

  function spawnFloatingText(x, y, text, color = '#ffffff', rawOpts = {}) {
    if (floatingTexts.length >= MAX_TEXTS) floatingTexts.shift();
    const opts = typeof rawOpts === 'number'
      ? { scale: rawOpts, bold: rawOpts >= 1.1 }
      : (rawOpts || {});
    const isString = typeof text === 'string';
    floatingTexts.push({
      x: x + (Math.random() - 0.5) * (opts.spread ?? 14),
      y: y + (opts.offsetY ?? -14),
      text: isString ? text : String(Math.round(text)),
      color,
      vy: opts.vy ?? -68,
      vx: (Math.random() - 0.5) * 28,
      life: opts.life ?? 0.72,
      maxLife: opts.life ?? 0.72,
      scale: opts.scale ?? (opts.crit ? 1.38 : 1.0),
      bold: opts.bold ?? opts.crit ?? false
    });
  }

  // ---------- Pickups ----------

  function spawnPickup(type, x, y, value = 1, extra = {}) {
    if (type === 'xp' && pickups.length >= MAX_PICKUPS) {
      // Merge into a nearby existing XP gem so no XP is lost under extreme horde load
      let best = null;
      let bestDist = Infinity;
      for (let i = 0; i < pickups.length; i++) {
        const p = pickups[i];
        if (p.type !== 'xp') continue;
        const d = (p.x - x) ** 2 + (p.y - y) ** 2;
        if (d < bestDist) {
          bestDist = d;
          best = p;
        }
      }
      if (best) {
        best.value += value;
        best.tier = getTierForXp(best.value);
        return best;
      }
    }

    const ang = Math.random() * Math.PI * 2;
    const popSpeed = extra.popSpeed ?? (type === 'chest' ? 95 : 70 + Math.random() * 90);
    const pickup = {
      id: pickupIdCounter++,
      type,
      x,
      y,
      vx: extra.vx ?? Math.cos(ang) * popSpeed,
      vy: extra.vy ?? Math.sin(ang) * popSpeed,
      value,
      tier: type === 'xp' ? (extra.tier ?? getTierForXp(value)) : 1,
      radius: type === 'chest' ? 18 : type === 'magnet' || type === 'heal' ? 12 : 9,
      magnetized: Boolean(extra.magnetized),
      age: 0,
      phase: Math.random() * Math.PI * 2
    };
    pickups.push(pickup);
    return pickup;
  }

  function pullAllPickups() {
    let count = 0;
    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      if (p.type === 'xp' || p.type === 'gold') {
        p.magnetized = true;
        count++;
      }
    }
    spawnRing(player.x, player.y, 18, 220, '#64b5f6', 0.45, 6);
    spawnRing(player.x, player.y, 10, 140, '#c8f2ff', 0.35, 3);
    if (count > 0) {
      spawnFloatingText(player.x, player.y - 24, 'PULL ALL!', '#7ce8ff', { scale: 1.25, bold: true });
    }
  }

  function onPropBreak(prop) {
    audio.playCrateBreak();
    const isPot = prop.kind === 'pot';
    spawnBurst(prop.x, prop.y, isPot ? 10 : 12, {
      colors: isPot ? ['#d67a52', '#a85334', '#f2b08a'] : ['#b07a45', '#784d25', '#e3b57c'],
      minSpeed: 65,
      maxSpeed: 190,
      minSize: 3,
      maxSize: 6
    });

    const roll = Math.random();
    if (roll < 0.06) {
      spawnPickup('magnet', prop.x, prop.y, 1, { popSpeed: 60 });
    } else if (roll < 0.22) {
      spawnPickup('heal', prop.x, prop.y, 1, { popSpeed: 60 });
    } else if (roll < 0.64) {
      const goldVal = 2 + Math.floor(Math.random() * 4);
      spawnPickup('gold', prop.x, prop.y, goldVal, { popSpeed: 85 });
    } else {
      const xpVal = 10 + Math.floor(Math.random() * 13);
      spawnPickup('xp', prop.x, prop.y, xpVal, { popSpeed: 85 });
    }
  }

  // ---------- Level-Up & Chest Rewards ----------

  function buildLevelUpChoices() {
    const ownedWeapons = weaponSystem.getWeapons();
    const evolvableIds = weaponSystem.getEvolvableIds(passives);
    const chosen = [];
    const usedKeys = new Set();

    // 1. Prioritize Evolution card(s) first!
    for (const evoId of evolvableIds) {
      if (chosen.length >= 3) break;
      const def = WEAPON_DEFS[evoId];
      if (!def) continue;
      const key = `evolve:${evoId}`;
      if (usedKeys.has(key)) continue;
      usedKeys.add(key);
      chosen.push({
        kind: 'evolve',
        id: evoId,
        title: def.evolvedName,
        icon: def.icon,
        color: def.evolvedColor,
        desc: def.evolvedDesc,
        badge: 'EVOLVE',
        levelText: 'MAX -> EVO'
      });
    }

    // 2. Build weapon candidate pool
    const weaponPool = [];
    const ownedIdSet = new Set(ownedWeapons.map(w => w.id));
    for (const id of Object.keys(WEAPON_DEFS)) {
      const def = WEAPON_DEFS[id];
      const existing = weaponSystem.getWeapon(id);
      if (existing) {
        if (existing.level < RUN.MAX_WEAPON_LEVEL) {
          weaponPool.push({
            weight: 3.0 + existing.level * 0.4,
            choice: {
              kind: 'weapon',
              id,
              title: def.name,
              icon: def.icon,
              color: def.color,
              desc: def.shortDesc,
              badge: 'UPGRADE',
              levelText: `Lv ${existing.level} -> ${existing.level + 1}`
            }
          });
        }
      } else if (ownedWeapons.length < RUN.MAX_WEAPONS) {
        weaponPool.push({
          weight: ownedWeapons.length < 3 ? 3.2 : 2.1,
          choice: {
            kind: 'weapon',
            id,
            title: def.name,
            icon: def.icon,
            color: def.color,
            desc: def.shortDesc,
            badge: 'NEW',
            levelText: 'Lv 1'
          }
        });
      }
    }

    // 3. Build passive candidate pool (boost those pairing with owned weapons!)
    const passivePool = [];
    for (const id of Object.keys(PASSIVE_DEFS)) {
      const def = PASSIVE_DEFS[id];
      const lvl = passives[id] || 0;
      if (lvl >= RUN.MAX_PASSIVE_LEVEL) continue;
      let weight = lvl > 0 ? 2.2 : 1.9;
      if (def.pairsWith && ownedIdSet.has(def.pairsWith)) {
        const w = weaponSystem.getWeapon(def.pairsWith);
        weight += w && w.level >= 4 ? 2.8 : 1.4;
      }
      passivePool.push({
        weight,
        choice: {
          kind: 'passive',
          id,
          title: def.name,
          icon: def.icon,
          color: def.color,
          desc: def.statLabel,
          badge: lvl === 0 ? 'NEW' : 'UPGRADE',
          levelText: lvl === 0 ? 'Lv 1' : `Lv ${lvl} -> ${lvl + 1}`
        }
      });
    }

    // Draw weighted choices without duplicates; try to offer at least 1 weapon & 1 passive if available
    function pickWeighted(pool) {
      let total = 0;
      for (const item of pool) total += item.weight;
      if (total <= 0) return null;
      let r = Math.random() * total;
      for (let i = 0; i < pool.length; i++) {
        r -= pool[i].weight;
        if (r <= 0) {
          return pool.splice(i, 1)[0].choice;
        }
      }
      return pool.pop().choice;
    }

    if (chosen.length < 3 && weaponPool.length > 0) {
      const c = pickWeighted(weaponPool);
      if (c && !usedKeys.has(`${c.kind}:${c.id}`)) {
        usedKeys.add(`${c.kind}:${c.id}`);
        chosen.push(c);
      }
    }

    if (chosen.length < 3 && passivePool.length > 0) {
      const c = pickWeighted(passivePool);
      if (c && !usedKeys.has(`${c.kind}:${c.id}`)) {
        usedKeys.add(`${c.kind}:${c.id}`);
        chosen.push(c);
      }
    }

    const combinedPool = [...weaponPool, ...passivePool];
    while (chosen.length < 3 && combinedPool.length > 0) {
      const c = pickWeighted(combinedPool);
      if (!c) break;
      const key = `${c.kind}:${c.id}`;
      if (usedKeys.has(key)) continue;
      usedKeys.add(key);
      chosen.push(c);
    }

    // 4. Fallback Dungeon Feast if everything is maxed out
    while (chosen.length < 3) {
      if (chosen.some(c => c.kind === 'heal')) break;
      chosen.push({
        kind: 'heal',
        id: 'feast',
        title: 'Dungeon Feast',
        icon: '🍖',
        color: '#6fcf97',
        desc: 'Restore 45% HP and collect +15 Gold.',
        badge: 'BONUS',
        levelText: 'INSTANT'
      });
    }

    return chosen;
  }

  function applyLevelUpChoice(choice) {
    if (!choice || state !== 'levelup') return;
    audio.unlock();

    if (choice.kind === 'evolve') {
      weaponSystem.evolveWeapon(choice.id);
      lastSwingWeaponId = choice.id;
      audio.playEvolve();
      addHitstop(0.08);
      addShake(10);
      flashScreen('#ffd166', 0.30);
      spawnRing(player.x, player.y, 16, 175, '#ffd166', 0.55, 7);
      spawnBurst(player.x, player.y, 28, {
        colors: ['#ffd166', '#ffae42', '#fff7d6', '#ffffff'],
        minSpeed: 90,
        maxSpeed: 290,
        glow: true
      });
      spawnFloatingText(player.x, player.y - 28, 'EVOLVED!', '#ffd166', { scale: 1.5, bold: true, life: 1.1 });
      ui.showBanner(`EVOLVED: ${choice.title.toUpperCase()}!`, '#ffd166', 2.8);
    } else if (choice.kind === 'weapon') {
      weaponSystem.addOrUpgrade(choice.id);
      lastSwingWeaponId = choice.id;
      audio.playPickup('gold');
      spawnRing(player.x, player.y, 12, 95, choice.color || '#ffffff', 0.35, 4);
      spawnFloatingText(player.x, player.y - 22, `${choice.title}!`, choice.color || '#fff2a6', { scale: 1.15, bold: true });
    } else if (choice.kind === 'passive') {
      const prevMax = player.maxHp;
      passives[choice.id] = (passives[choice.id] || 0) + 1;
      refreshStats(false);
      if (choice.id === 'maxhp') {
        const gain = Math.max(28, player.maxHp - prevMax);
        player.hp = Math.min(player.maxHp, player.hp + gain);
        spawnFloatingText(player.x, player.y - 26, `+${gain} HP`, '#6fcf97', { scale: 1.18, bold: true });
      } else {
        spawnFloatingText(player.x, player.y - 22, `${choice.title}!`, choice.color || '#9df0e8', { scale: 1.12, bold: true });
      }
      audio.playPickup('gold');
      spawnRing(player.x, player.y, 12, 85, choice.color || '#6fcf97', 0.35, 4);
    } else if (choice.kind === 'heal') {
      const healAmt = Math.round(player.maxHp * 0.45);
      player.hp = Math.min(player.maxHp, player.hp + healAmt);
      runGold += 15;
      score += 45;
      audio.playPickup('heal');
      spawnBurst(player.x, player.y, 16, { colors: ['#6fcf97', '#b7ff70', '#ffd166'], minSpeed: 60, maxSpeed: 180 });
      spawnFloatingText(player.x, player.y - 26, `+${healAmt} HP`, '#6fcf97', { scale: 1.25, bold: true });
    }

    refreshStats(false);
    ui.hideLevelUpModal();

    if (pendingLevelUps > 0) {
      openNextLevelUp();
    } else {
      state = 'playing';
      pushHUD();
    }
  }

  function openNextLevelUp() {
    if (pendingLevelUps <= 0) return;
    pendingLevelUps--;
    const choices = buildLevelUpChoices();
    state = 'levelup';
    ui.showLevelUpModal(choices, player.level);
    pushHUD();
  }

  function grantXp(amount) {
    player.xp += amount;
    let gained = 0;
    while (player.xp >= player.xpNeeded) {
      player.xp -= player.xpNeeded;
      player.level++;
      player.xpNeeded = xpRequiredForLevel(player.level);
      pendingLevelUps++;
      gained++;
    }
    if (gained > 0) {
      audio.playLevelUp();
      spawnRing(player.x, player.y, 16, 130, '#ffd166', 0.48, 6);
      spawnBurst(player.x, player.y, 18, {
        colors: ['#ffd166', '#fff2a6', '#7ce8ff'],
        minSpeed: 80,
        maxSpeed: 220,
        glow: true
      });
      spawnFloatingText(player.x, player.y - 30, 'LEVEL UP!', '#ffd166', {
        scale: 1.4,
        bold: true,
        life: 0.95
      });
    }
  }

  function openTreasureChest() {
    const rewards = [];
    let evolvedAny = false;

    // 1. Evolve any ready weapon first
    const evolvableIds = weaponSystem.getEvolvableIds(passives);
    for (const evoId of evolvableIds) {
      if (rewards.length >= 3) break;
      const def = WEAPON_DEFS[evoId];
      if (!def) continue;
      weaponSystem.evolveWeapon(evoId);
      lastSwingWeaponId = evoId;
      evolvedAny = true;
      rewards.push({
        icon: def.icon,
        weaponId: evoId,
        evolved: true,
        title: def.evolvedName,
        desc: def.evolvedDesc,
        color: def.evolvedColor,
        badge: 'EVOLVED'
      });
    }

    // 2. Upgrade random owned weapons & passives
    const upgradeCandidates = [];
    for (const w of weaponSystem.getWeapons()) {
      if (w.level < RUN.MAX_WEAPON_LEVEL) {
        upgradeCandidates.push({ kind: 'weapon', id: w.id });
      }
    }
    for (const id of Object.keys(passives)) {
      if ((passives[id] || 0) < RUN.MAX_PASSIVE_LEVEL) {
        upgradeCandidates.push({ kind: 'passive', id });
      }
    }
    shuffleInPlace(upgradeCandidates);

    while (rewards.length < 3 && upgradeCandidates.length > 0) {
      const cand = upgradeCandidates.pop();
      if (cand.kind === 'weapon') {
        const def = WEAPON_DEFS[cand.id];
        const prevWep = weaponSystem.getWeapon(cand.id);
        const prevLvl = prevWep?.level || 1;
        weaponSystem.addOrUpgrade(cand.id);
        rewards.push({
          icon: def.icon,
          weaponId: cand.id,
          evolved: Boolean(prevWep?.evolved),
          title: def.name,
          desc: `Upgraded to Lv ${prevLvl + 1}!`,
          color: def.color,
          badge: `LV ${prevLvl + 1}`
        });
      } else {
        const def = PASSIVE_DEFS[cand.id];
        const prevLvl = passives[cand.id] || 0;
        const prevMax = player.maxHp;
        passives[cand.id] = prevLvl + 1;
        refreshStats(false);
        if (cand.id === 'maxhp') {
          player.hp = Math.min(player.maxHp, player.hp + Math.max(28, player.maxHp - prevMax));
        }
        rewards.push({
          icon: def.icon,
          title: def.name,
          desc: `${def.statLabel} (Lv ${prevLvl + 1})`,
          color: def.color,
          badge: `LV ${prevLvl + 1}`
        });
      }
    }

    // 3. Always grant and display the juicy Royal Spoils gold & heal bonus!
    const goldBonus = 40 + Math.floor(Math.random() * 25);
    const healBonus = Math.round(player.maxHp * 0.30);
    runGold += goldBonus;
    score += goldBonus * 3;
    player.hp = Math.min(player.maxHp, player.hp + healBonus);
    rewards.push({
      icon: '💰',
      title: 'Royal Spoils',
      desc: `+${goldBonus} Gold & +${healBonus} HP restored!`,
      color: '#ffd166',
      badge: 'JACKPOT'
    });

    refreshStats(false);
    audio.playPickup('chest');
    if (evolvedAny) {
      audio.playEvolve();
      addHitstop(0.08);
      flashScreen('#ffd166', 0.34);
    } else {
      flashScreen('#ffda6b', 0.2);
    }
    spawnBurst(player.x, player.y, 28, {
      colors: ['#ffd166', '#ffae42', '#ffffff', '#ff6d3b'],
      minSpeed: 80,
      maxSpeed: 280,
      glow: true
    });
    spawnRing(player.x, player.y, 18, 155, '#ffd166', 0.5, 6);

    state = 'chest';
    ui.showChestModal(rewards);
    pushHUD();
  }

  function closeChestModal() {
    if (state !== 'chest') return;
    ui.hideChestModal();
    if (pendingLevelUps > 0) {
      openNextLevelUp();
    } else {
      state = 'playing';
      pushHUD();
    }
  }

  // ---------- Shrines ----------

  function applyShrineBuff(buffId) {
    if (state !== 'shrine') return;
    audio.unlock();
    const buff = SHRINE_BUFFS.find(b => b.id === buffId);
    if (buff) {
      shrineBuffs[buffId] = (shrineBuffs[buffId] || 0) + 1;
      refreshStats(false);
      if (buffId === 'bastion') {
        player.hp = player.maxHp;
        spawnFloatingText(player.x, player.y - 26, 'FULL HEAL!', '#6fcf97', { scale: 1.35, bold: true });
      } else if (buffId === 'harvest') {
        pullAllPickups();
      } else {
        spawnFloatingText(player.x, player.y - 26, buff.name.toUpperCase(), '#ffd166', { scale: 1.15, bold: true });
      }
      audio.playShrineComplete();
      spawnRing(player.x, player.y, 16, 150, '#7ce8ff', 0.5, 5);
      spawnBurst(player.x, player.y, 24, {
        colors: ['#7ce8ff', '#ffd166', '#c77dff', '#ffffff'],
        minSpeed: 70,
        maxSpeed: 230,
        glow: true
      });
      ui.showBanner(`${buff.icon} ${buff.name.toUpperCase()} ACTIVE!`, '#7ce8ff', 2.4);
    }

    ui.hideShrineModal();
    if (pendingLevelUps > 0) {
      openNextLevelUp();
    } else {
      state = 'playing';
      pushHUD();
    }
  }

  // ---------- Combat Callbacks ----------

  function makeEnemyContext() {
    return {
      elapsed,
      endless,
      dungeon,
      player,
      audio,
      onPlayerHit,
      onEnemyDeath,
      onBossSpawn,
      spawnParticle,
      spawnFloatingText,
      onShake: addShake
    };
  }

  function onPlayerHit(amount, opts = {}) {
    if (state !== 'playing') return;
    if (player.invulnTimer > 0) return;
    // Ignore poison puddles & low melee hits while airborne near peak
    if (player.jumpZ > 16 && !opts.ignoreJump) return;

    const dmg = Math.max(1, Math.round(amount));
    player.hp = Math.max(0, player.hp - dmg);
    player.invulnTimer = PLAYER_BASE.INVULN_HIT;
    player.hitFlash = 0.22;

    const kx = opts.knockX ?? (typeof opts.x === 'number' ? player.x - opts.x : 0);
    const ky = opts.knockY ?? (typeof opts.y === 'number' ? player.y - opts.y : 0);
    audio.playPlayerHit();
    addShake(Math.min(13, 5 + dmg * 0.22), kx, ky);
    flashScreen('#e03131', 0.28);
    spawnFloatingText(player.x, player.y - 24, `-${dmg}`, '#ff6b6b', { scale: 1.2, bold: true });
    spawnBurst(player.x, player.y, 10, {
      colors: ['#ff595e', '#ff924c', '#ffffff'],
      minSpeed: 55,
      maxSpeed: 160
    });

    if (player.hp <= 0) {
      triggerGameOver();
    } else {
      pushHUD();
    }
  }

  function onEnemyDeath(enemy, isFinalBoss = false) {
    kills++;
    const baseScore = enemy.score || 10;
    score += baseScore;

    if (enemy.boss) {
      addHitstop(isFinalBoss ? 0.12 : 0.08);
      addShake(isFinalBoss ? 18 : 13);
      flashScreen('#ffd166', isFinalBoss ? 0.36 : 0.22);
      spawnRing(enemy.x, enemy.y, 20, isFinalBoss ? 280 : 185, '#ffd166', 0.65, 8);
      spawnBurst(enemy.x, enemy.y, isFinalBoss ? 48 : 30, {
        colors: ['#ffd166', '#ff6d3b', '#c77dff', '#ffffff'],
        minSpeed: 90,
        maxSpeed: 360,
        minSize: 3.5,
        maxSize: 8,
        glow: true
      });

      // Shower of XP gems + gold coins + ornate Treasure Chest!
      const xpTotal = enemy.xp || 180;
      const gemCount = isFinalBoss ? 10 : 7;
      const xpEach = Math.max(15, Math.round(xpTotal / gemCount));
      for (let i = 0; i < gemCount; i++) {
        spawnPickup('xp', enemy.x, enemy.y, xpEach, { popSpeed: 120 + Math.random() * 140 });
      }
      const goldTotal = enemy.gold || 35;
      const coinCount = isFinalBoss ? 10 : 6;
      const goldEach = Math.max(3, Math.round(goldTotal / coinCount));
      for (let i = 0; i < coinCount; i++) {
        spawnPickup('gold', enemy.x, enemy.y, goldEach, { popSpeed: 110 + Math.random() * 130 });
      }
      spawnPickup('chest', enemy.x, enemy.y, 1, { popSpeed: 55 });

      if (isFinalBoss && !hasWon && !endless) {
        pendingVictoryTimer = 1.05;
        ui.showBanner('THE DUNGEON WARDEN FALLS!', '#ffd166', 3.0);
        spawnFloatingText(enemy.x, enemy.y - 36, 'VICTORY!', '#ffd166', {
          scale: 1.9,
          bold: true,
          life: 1.4
        });
      } else {
        ui.showBanner('BOSS DEFEATED — GRAB THE CHEST!', '#ffda6b', 2.6);
      }
      return;
    }

    // Normal enemy death burst & drops
    spawnBurst(enemy.x, enemy.y, 9, {
      colors:
        enemy.kind === 'slime' || enemy.kind === 'mini_slime'
          ? ['#4ad66d', '#9ef01a', '#d8f3dc']
          : enemy.kind === 'witch'
            ? ['#b565f5', '#7b2cbf', '#ffd166']
            : ['#7fb069', '#52796f', '#e07a5f'],
      minSpeed: 50,
      maxSpeed: 165
    });

    if (enemy.xp > 0) {
      spawnPickup('xp', enemy.x, enemy.y, enemy.xp);
    }

    const goldChance = enemy.kind === 'ogre' || enemy.kind === 'witch' ? 0.75 : 0.38;
    if (Math.random() < goldChance) {
      spawnPickup('gold', enemy.x, enemy.y, enemy.gold || 1);
    }

    const bonusRoll = Math.random();
    if (bonusRoll < 0.008) {
      spawnPickup('magnet', enemy.x, enemy.y, 1);
    } else if (bonusRoll < 0.036) {
      spawnPickup('heal', enemy.x, enemy.y, 1);
    }
  }

  function onBossSpawn(boss) {
    if (!boss) return;
    addShake(11);
    flashScreen(boss.finalBoss ? '#ff6d3b' : '#c77dff', 0.22);
    spawnRing(boss.x, boss.y, 18, 175, boss.finalBoss ? '#ff6d3b' : '#c77dff', 0.6, 6);
    const label = boss.finalBoss
      ? `FINAL BOSS: ${boss.name.toUpperCase()}!`
      : `BOSS: ${boss.name.toUpperCase()}!`;
    ui.showBanner(label, boss.finalBoss ? '#ff8b42' : '#d59bff', 3.4);
  }

  function makeWeaponContext() {
    const enemyCtx = makeEnemyContext();
    return {
      player,
      playerStats,
      enemies: enemySystem.enemies,
      dungeon,
      audio,
      onHitEnemy(enemy, damage, opts = {}) {
        if (opts.sourceWeapon) lastSwingWeaponId = opts.sourceWeapon;
        enemySystem.damageEnemy(enemy, damage, opts, enemyCtx);
      },
      onDamageProps(x, y, radius, damage) {
        return damagePropsInCircle(dungeon, x, y, radius, damage, onPropBreak);
      },
      onShake: addShake,
      onHitstop: addHitstop,
      spawnParticle,
      spawnFloatingText,
      onBossCheck() {
        return enemySystem.getActiveBoss();
      }
    };
  }

  // ---------- Actions: Jump & Slam, Dash ----------

  function triggerDash() {
    if (state !== 'playing') return;
    if (player.dashTimer > 0 || player.dashCooldown > 0) return;

    const { mx, my } = readMoveInput();
    if (mx !== 0 || my !== 0) {
      player.dashDirX = mx;
      player.dashDirY = my;
    } else {
      player.dashDirX = Math.cos(player.aimAngle);
      player.dashDirY = Math.sin(player.aimAngle);
    }

    player.dashTimer = PLAYER_BASE.DASH_DURATION;
    player.dashCooldown = PLAYER_BASE.DASH_COOLDOWN;
    player.invulnTimer = Math.max(player.invulnTimer, PLAYER_BASE.DASH_DURATION + 0.08);
    player.afterimageTimer = 0;

    audio.playDash();
    addShake(3.2, player.dashDirX, player.dashDirY);
    const { cape } = getCustomizationColors(customization);
    spawnBurst(player.x, player.y, 10, {
      colors: [cape.color, cape.trail, '#ffffff'],
      minSpeed: 50,
      maxSpeed: 150,
      minLife: 0.16,
      maxLife: 0.34,
      glow: true
    });
  }

  function triggerJump() {
    if (state !== 'playing') return;
    if (player.jumpTimer > 0 || player.jumpCooldown > 0) return;

    player.jumpTimer = PLAYER_BASE.JUMP_DURATION;
    player.jumpCooldown = PLAYER_BASE.JUMP_COOLDOWN;
    audio.playJump();
    spawnBurst(player.x, player.y + 8, 8, {
      colors: ['#cfc5b8', '#a09588', '#e6dfd5'],
      minSpeed: 35,
      maxSpeed: 110,
      minLife: 0.2,
      maxLife: 0.36
    });
  }

  function executeGroundSlam() {
    const slamRadius = PLAYER_BASE.SLAM_RADIUS * playerStats.areaMult;
    const baseDmg = PLAYER_BASE.SLAM_DAMAGE * playerStats.damageMult;
    const kbForce = PLAYER_BASE.SLAM_KNOCKBACK * playerStats.knockbackMult;

    audio.playSlam();
    addShake(12);
    addHitstop(0.05);
    spawnRing(player.x, player.y, 14, slamRadius, '#ffae42', 0.38, 7);
    spawnRing(player.x, player.y, 8, slamRadius * 0.72, '#fff2a6', 0.28, 4);
    spawnBurst(player.x, player.y, 24, {
      colors: ['#ffae42', '#d6c3a5', '#fff2a6', '#8d7b68'],
      minSpeed: 90,
      maxSpeed: 290,
      minSize: 3.5,
      maxSize: 6.5
    });
    spawnFloatingText(player.x, player.y - 26, 'SLAM!', '#ffae42', {
      scale: 1.35,
      bold: true,
      life: 0.68
    });

    const enemyCtx = makeEnemyContext();
    const list = enemySystem.enemies.slice();
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      if (!e || e.dead || e.hp <= 0) continue;
      const dx = e.x - player.x;
      const dy = e.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= slamRadius + (e.radius || 14)) {
        const nx = dist > 0.01 ? dx / dist : Math.cos(i);
        const ny = dist > 0.01 ? dy / dist : Math.sin(i);
        const isCrit = Math.random() < playerStats.critChance;
        const dmg = isCrit ? baseDmg * playerStats.critMult : baseDmg;
        enemySystem.damageEnemy(
          e,
          dmg,
          {
            isCrit,
            knockbackX: nx * kbForce,
            knockbackY: ny * kbForce,
            stun: 0.45,
            sourceWeapon: 'slam',
            bowling: true
          },
          enemyCtx
        );
      }
    }

    damagePropsInCircle(dungeon, player.x, player.y, slamRadius * 0.95, baseDmg * 1.5, onPropBreak);
  }

  // ---------- Run Lifecycle ----------

  function buildSummary() {
    return {
      score,
      time: elapsed,
      level: player.level,
      kills,
      gold: runGold,
      bestScore: Math.max(lifetimeStats.bestScore || 0, score),
      bestTime: Math.max(lifetimeStats.bestTime || 0, elapsed)
    };
  }

  function triggerVictory() {
    if (state === 'victory') return;
    pendingVictoryTimer = 0;
    hasWon = true;
    lifetimeStats = recordRunResult({
      score,
      time: elapsed,
      level: player.level,
      gold: runGold
    });
    ui.setLobbyPreviewStats(lifetimeStats);
    audio.playVictory();
    state = 'victory';
    ui.hideLevelUpModal();
    ui.hideShrineModal();
    ui.hideChestModal();
    ui.hidePauseModal();
    ui.showVictoryModal(buildSummary());
    pushHUD();
  }

  function triggerGameOver() {
    if (state === 'gameover') return;
    pendingVictoryTimer = 0;
    lifetimeStats = recordRunResult({
      score,
      time: elapsed,
      level: player.level,
      gold: runGold
    });
    ui.setLobbyPreviewStats(lifetimeStats);
    audio.playGameOver();
    spawnBurst(player.x, player.y, 26, {
      colors: ['#ff595e', '#ffae42', '#7a2228', '#ffffff'],
      minSpeed: 70,
      maxSpeed: 240
    });
    state = 'gameover';
    ui.hideLevelUpModal();
    ui.hideShrineModal();
    ui.hideChestModal();
    ui.hidePauseModal();
    ui.showGameOverModal(buildSummary());
    pushHUD();
  }

  function enterEndlessMode() {
    if (state !== 'victory') return;
    audio.unlock();
    endless = true;
    player.hp = Math.min(player.maxHp, player.hp + Math.round(player.maxHp * 0.35));
    player.invulnTimer = 1.6;
    ui.hideVictoryModal();
    state = 'playing';
    spawnRing(player.x, player.y, 16, 185, '#c77dff', 0.55, 6);
    ui.showBanner('ENDLESS MODE — NO MERCY!', '#d59bff', 3.0);
    pushHUD();
  }

  function resetWorldForRun() {
    dungeon = createDungeon();
    enemySystem.reset();
    const starter = customization.starter === 'sword' ? 'sword' : 'bat';
    weaponSystem.reset(starter);
    lastSwingWeaponId = starter;

    passives = {};
    shrineBuffs = {};
    pickups = [];
    particles = [];
    floatingTexts = [];
    rings = [];
    afterimages = [];
    activeShrineHint = null;
    currentShrineId = null;

    elapsed = 0;
    endless = false;
    hasWon = false;
    pendingVictoryTimer = 0;
    score = 0;
    kills = 0;
    runGold = 0;
    pendingLevelUps = 0;
    shakeMag = 0;
    hitstopTimer = 0;
    screenFlashAlpha = 0;
    hudSyncTimer = 0;

    player.x = dungeon.width * 0.5;
    player.y = dungeon.height * 0.5;
    player.vx = 0;
    player.vy = 0;
    player.level = 1;
    player.xp = 0;
    player.xpNeeded = xpRequiredForLevel(1);
    player.aimAngle = 0;
    player.walkPhase = 0;
    player.hitFlash = 0;
    player.shieldFlash = 0;
    player.invulnTimer = 0.8;
    player.dashTimer = 0;
    player.dashCooldown = 0;
    player.jumpTimer = 0;
    player.jumpCooldown = 0;
    player.jumpZ = 0;
    player.afterimageTimer = 0;
    player.capeTrailTimer = 0;

    refreshStats(false);
    player.hp = player.maxHp;

    camX = player.x;
    camY = player.y;
  }

  function startNewRun() {
    resetWorldForRun();
    ui.hideLobby();
    ui.hidePauseModal();
    ui.hideLevelUpModal();
    ui.hideShrineModal();
    ui.hideChestModal();
    ui.hideVictoryModal();
    ui.hideGameOverModal();
    state = 'playing';
    audio.startMusic();
    ui.showBanner('SURVIVE 5:00 — BONK EVERYTHING!', '#ffd166', 2.6);
    pushHUD();
  }

  function pauseGame() {
    if (state !== 'playing') return;
    state = 'paused';
    keys.clear();
    ui.resetTouchControls?.();
    ui.showPauseModal(audio.isMuted());
  }

  function resumeGame() {
    if (state !== 'paused') return;
    ui.hidePauseModal();
    state = 'playing';
    lastFrameTime = performance.now();
    pushHUD();
  }

  function toLobby() {
    keys.clear();
    ui.resetTouchControls?.();
    dungeon = createDungeon();
    enemySystem.reset();
    pickups = [];
    particles = [];
    floatingTexts = [];
    rings = [];
    afterimages = [];
    activeShrineHint = null;
    pendingVictoryTimer = 0;
    player.x = dungeon.width * 0.5;
    player.y = dungeon.height * 0.5;
    player.jumpZ = 0;
    player.dashTimer = 0;
    player.hitFlash = 0;
    lastSwingWeaponId = customization.starter || 'bat';

    ui.hidePauseModal();
    ui.hideLevelUpModal();
    ui.hideShrineModal();
    ui.hideChestModal();
    ui.hideVictoryModal();
    ui.hideGameOverModal();
    state = 'lobby';
    audio.stopMusic();
    lifetimeStats = loadStats();
    ui.showLobby(customization, lifetimeStats);
    ui.updateMuted(audio.isMuted());
  }

  function toggleMute() {
    audio.unlock();
    const next = audio.toggleMute();
    saveMuted(next);
    ui.updateMuted(next);
    pushHUD();
  }

  // ---------- Input ----------

  function readMoveInput() {
    let mx = 0;
    let my = 0;
    if (keys.has('KeyW') || keys.has('ArrowUp')) my -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) my += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;

    const touchMove = typeof ui.getTouchMove === 'function' ? ui.getTouchMove() : null;
    if (touchMove && (touchMove.mx !== 0 || touchMove.my !== 0)) {
      mx += touchMove.mx;
      my += touchMove.my;
    }

    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    return { mx, my };
  }

  function isTypingInInput(target) {
    if (!target) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
  }

  function handleKeyDown(e) {
    audio.unlock();
    if (isTypingInInput(e.target)) return;

    const code = e.code;
    if (code === 'KeyM') {
      toggleMute();
      return;
    }

    if (code === 'KeyP' || code === 'Escape') {
      if (state === 'playing') {
        e.preventDefault();
        pauseGame();
      } else if (state === 'paused') {
        e.preventDefault();
        resumeGame();
      } else if (state === 'chest' && code === 'Escape') {
        e.preventDefault();
        closeChestModal();
      }
      return;
    }

    if (state === 'lobby' && code === 'Enter' && !e.repeat) {
      if (!e.target || e.target.tagName !== 'BUTTON') {
        e.preventDefault();
        startNewRun();
      }
      return;
    }

    if (state === 'playing') {
      if (
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'Space'
      ) {
        e.preventDefault();
      }
      if (code === 'Space' && !e.repeat) {
        triggerJump();
      } else if ((code === 'ShiftLeft' || code === 'ShiftRight') && !e.repeat) {
        triggerDash();
      }
    }

    keys.add(code);
  }

  function handleKeyUp(e) {
    keys.delete(e.code);
  }

  function handleMouseMove(e) {
    const rect = canvas.getBoundingClientRect();
    mouseScreenX = e.clientX - rect.left;
    mouseScreenY = e.clientY - rect.top;
    if (state === 'playing') {
      mouseActiveTimer = 2.6;
    }
  }

  function handlePointerDown() {
    audio.unlock();
  }

  function handleBlur() {
    keys.clear();
    ui.resetTouchControls?.();
  }

  function handleResize() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(viewW * dpr));
    canvas.height = Math.max(1, Math.floor(viewH * dpr));
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;

    // Pause cleanly if rotated into narrow portrait orientation while actively playing
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const isPortraitBlocked = viewH > viewW && ((coarse && viewW <= 900) || viewW <= 640);
    if (isPortraitBlocked && state === 'playing') {
      pauseGame();
    }
  }

  // ---------- HUD Push ----------

  function pushHUD() {
    const activeBoss = enemySystem.getActiveBoss();
    const hudWeapons = weaponSystem.getWeapons().map(w => ({
      id: w.id,
      level: w.level,
      evolved: w.evolved,
      name: w.evolved ? w.evolvedName : w.name
    }));

    ui.updateHUD({
      elapsed,
      endless,
      hp: Math.ceil(player.hp),
      maxHp: player.maxHp,
      xp: Math.floor(player.xp),
      xpNeeded: player.xpNeeded,
      level: player.level,
      gold: runGold,
      kills,
      score,
      weapons: hudWeapons,
      passives: { ...passives },
      dashCooldownPct: clamp(player.dashCooldown / PLAYER_BASE.DASH_COOLDOWN, 0, 1),
      jumpCooldownPct: clamp(player.jumpCooldown / PLAYER_BASE.JUMP_COOLDOWN, 0, 1),
      activeBoss,
      muted: audio.isMuted(),
      shrineHint: activeShrineHint,
      heroName: customization.name || DEFAULT_CUSTOMIZATION.name
    });
  }

  // ---------- Update Loop ----------

  function updateVFX(dt) {
    // Decay shake & screen flash
    if (shakeMag > 0.05) {
      shakeMag *= Math.exp(-13 * dt);
      if (shakeMag < 0.05) shakeMag = 0;
    }
    if (screenFlashAlpha > 0.004) {
      screenFlashAlpha *= Math.exp(-8 * dt);
      if (screenFlashAlpha < 0.004) screenFlashAlpha = 0;
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      const damp = Math.exp(-p.drag * dt);
      p.vx *= damp;
      p.vy *= damp;
    }

    // Rings
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i];
      r.life -= dt;
      if (r.life <= 0) rings.splice(i, 1);
    }

    // Floating texts
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        floatingTexts.splice(i, 1);
        continue;
      }
      ft.x += ft.vx * dt;
      ft.y += ft.vy * dt;
      ft.vy *= Math.exp(-2.8 * dt);
      ft.vx *= Math.exp(-3.5 * dt);
    }

    // Afterimages
    for (let i = afterimages.length - 1; i >= 0; i--) {
      const a = afterimages[i];
      a.life -= dt;
      if (a.life <= 0) afterimages.splice(i, 1);
    }
  }

  function updatePickups(dt) {
    const collectBase = player.radius + 10;
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.age += dt;

      // Apply pop-out friction
      const damp = Math.exp(-7.5 * dt);
      p.vx *= damp;
      p.vy *= damp;

      const dx = player.x - p.x;
      const dy = player.y - p.y;
      const dist = Math.hypot(dx, dy);

      const canMagnet = p.type === 'xp' || p.type === 'gold';
      if (canMagnet && (p.magnetized || dist <= playerStats.magnetRadius)) {
        p.magnetized = true;
        const pullSpeed = Math.min(720, 340 + (1 - clamp(dist / 360, 0, 1)) * 340 + p.age * 45);
        if (dist > 0.01) {
          p.vx = (dx / dist) * pullSpeed;
          p.vy = (dy / dist) * pullSpeed;
        }
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;

      // Keep pickups inside arena walls (and outside pillars when resting)
      if (!p.magnetized) {
        const res = resolveCircleWorld(p.x, p.y, p.radius * 0.7, dungeon);
        p.x = res.x;
        p.y = res.y;
      }

      const collectDist = p.type === 'chest' ? player.radius + 26 : collectBase + p.radius;
      if (dist <= collectDist) {
        pickups.splice(i, 1);
        if (p.type === 'xp') {
          audio.playPickup('xp');
          grantXp(p.value);
          spawnBurst(p.x, p.y, 3, {
            colors: p.tier === 3 ? ['#f08cff', '#ffd166'] : p.tier === 2 ? ['#6fcf97', '#b7ff70'] : ['#7ce8ff', '#ffffff'],
            minSpeed: 30,
            maxSpeed: 90,
            minLife: 0.14,
            maxLife: 0.25,
            minSize: 2,
            maxSize: 3.5
          });
        } else if (p.type === 'gold') {
          runGold += p.value;
          score += p.value * 2;
          audio.playPickup('gold');
          spawnFloatingText(player.x, player.y - 20, `+${p.value}g`, '#ffd166', {
            scale: 0.92,
            life: 0.55
          });
        } else if (p.type === 'heal') {
          const healAmt = Math.max(20, Math.round(player.maxHp * 0.25));
          player.hp = Math.min(player.maxHp, player.hp + healAmt);
          audio.playPickup('heal');
          spawnBurst(player.x, player.y, 12, {
            colors: ['#6fcf97', '#ff6b6b', '#ffffff'],
            minSpeed: 40,
            maxSpeed: 130
          });
          spawnFloatingText(player.x, player.y - 24, `+${healAmt}`, '#6fcf97', {
            scale: 1.18,
            bold: true
          });
        } else if (p.type === 'magnet') {
          audio.playPickup('magnet');
          pullAllPickups();
        } else if (p.type === 'chest') {
          openTreasureChest();
          return;
        }
      }
    }
  }

  function updateShrines(dt) {
    activeShrineHint = null;
    if (!dungeon.shrines || dungeon.shrines.length === 0) return;

    for (let i = 0; i < dungeon.shrines.length; i++) {
      const shrine = dungeon.shrines[i];
      if (!shrine || shrine.used) continue;

      const dist = Math.hypot(player.x - shrine.x, player.y - shrine.y);
      const inside = dist <= (shrine.radius || 76);

      if (inside) {
        shrine.pulse = Math.min(1, (shrine.pulse || 0) + dt * 3);
        const chargeTime = shrine.chargeTime || 3.2;
        shrine.progress = clamp((shrine.progress || 0) + dt / chargeTime, 0, 1);
        const pct = Math.round(shrine.progress * 100);
        activeShrineHint = `Charging ${formatShrineName(shrine)}... ${pct}%`;

        // Rising cyan/gold sparkles
        if (Math.random() < dt * 16) {
          const ang = Math.random() * Math.PI * 2;
          const r = Math.random() * (shrine.radius || 76) * 0.85;
          spawnParticle({
            x: shrine.x + Math.cos(ang) * r,
            y: shrine.y + Math.sin(ang) * r,
            vx: (Math.random() - 0.5) * 18,
            vy: -55 - Math.random() * 55,
            size: 3 + Math.random() * 2.5,
            color: Math.random() < 0.5 ? '#7ce8ff' : '#ffd166',
            life: 0.45 + Math.random() * 0.25,
            drag: 1.5,
            glow: true
          });
        }

        if (shrine.progress >= 1) {
          shrine.progress = 1;
          shrine.used = true;
          currentShrineId = shrine.id;
          activeShrineHint = null;
          audio.playShrineComplete();
          addShake(8);
          spawnRing(shrine.x, shrine.y, 16, 160, '#7ce8ff', 0.55, 6);
          spawnBurst(shrine.x, shrine.y, 26, {
            colors: ['#7ce8ff', '#ffd166', '#c77dff', '#ffffff'],
            minSpeed: 75,
            maxSpeed: 240,
            glow: true
          });
          spawnFloatingText(shrine.x, shrine.y - 34, 'SHRINE BLESSED!', '#7ce8ff', {
            scale: 1.35,
            bold: true,
            life: 1.0
          });
          state = 'shrine';
          ui.showShrineModal(SHRINE_BUFFS);
          pushHUD();
          return;
        }
      } else {
        shrine.pulse = Math.max(0, (shrine.pulse || 0) - dt * 2);
      }
    }
  }

  function updateAmbientDust(dt) {
    if (Math.random() < dt * 7 && particles.length < MAX_PARTICLES - 20) {
      spawnParticle({
        x: camX + (Math.random() - 0.5) * viewW,
        y: camY + (Math.random() - 0.5) * viewH,
        vx: (Math.random() - 0.5) * 14,
        vy: -8 - Math.random() * 14,
        size: 1.8 + Math.random() * 1.8,
        color: Math.random() < 0.35 ? '#ffd166' : '#c8b8d9',
        life: 1.6 + Math.random() * 1.4,
        drag: 0.2,
        glow: Math.random() < 0.35
      });
    }
  }

  function updatePlaying(dt) {
    // Hitstop freeze frame for ultra-juicy impacts
    if (hitstopTimer > 0) {
      hitstopTimer -= dt;
      if (hitstopTimer < 0) hitstopTimer = 0;
      updateVFX(dt * 0.2);
      return;
    }

    // Brief dramatic slow-mo celebration before Victory modal
    let simDt = dt;
    if (pendingVictoryTimer > 0) {
      pendingVictoryTimer -= dt;
      simDt = dt * 0.42;
      if (pendingVictoryTimer <= 0) {
        triggerVictory();
        return;
      }
    }

    elapsed += simDt;

    // Player cooldowns
    if (player.invulnTimer > 0) player.invulnTimer = Math.max(0, player.invulnTimer - simDt);
    if (player.hitFlash > 0) player.hitFlash = Math.max(0, player.hitFlash - simDt);
    if (player.shieldFlash > 0) player.shieldFlash = Math.max(0, player.shieldFlash - simDt);
    if (player.dashCooldown > 0) player.dashCooldown = Math.max(0, player.dashCooldown - simDt);
    if (player.jumpCooldown > 0) player.jumpCooldown = Math.max(0, player.jumpCooldown - simDt);
    if (mouseActiveTimer > 0) mouseActiveTimer = Math.max(0, mouseActiveTimer - dt);

    // Movement & dash
    const { mx, my } = readMoveInput();
    const { cape } = getCustomizationColors(customization);

    if (player.dashTimer > 0) {
      player.dashTimer = Math.max(0, player.dashTimer - simDt);
      player.vx = player.dashDirX * PLAYER_BASE.DASH_SPEED;
      player.vy = player.dashDirY * PLAYER_BASE.DASH_SPEED;

      player.afterimageTimer -= simDt;
      if (player.afterimageTimer <= 0) {
        player.afterimageTimer = 0.032;
        afterimages.push({
          x: player.x,
          y: player.y,
          jumpZ: player.jumpZ,
          aimAngle: player.aimAngle,
          life: 0.22,
          maxLife: 0.22,
          color: cape.trail
        });
      }
      if (Math.random() < simDt * 38) {
        spawnParticle({
          x: player.x + (Math.random() - 0.5) * 14,
          y: player.y + (Math.random() - 0.5) * 14,
          vx: -player.dashDirX * (60 + Math.random() * 80) + (Math.random() - 0.5) * 30,
          vy: -player.dashDirY * (60 + Math.random() * 80) + (Math.random() - 0.5) * 30,
          size: 3 + Math.random() * 3.5,
          color: Math.random() < 0.5 ? cape.trail : cape.color,
          life: 0.24 + Math.random() * 0.14,
          glow: true
        });
      }
    } else {
      const airBoost = player.jumpTimer > 0 ? 1.16 : 1.0;
      player.vx = mx * playerStats.moveSpeed * airBoost;
      player.vy = my * playerStats.moveSpeed * airBoost;
    }

    // Move & resolve world collision
    const moved = resolveCircleWorld(
      player.x + player.vx * simDt,
      player.y + player.vy * simDt,
      player.radius,
      dungeon
    );
    player.x = moved.x;
    player.y = moved.y;

    // Walk animation & cape trail while running
    const movingMag = Math.hypot(player.vx, player.vy);
    if (movingMag > 15 && player.jumpZ < 6) {
      player.walkPhase += simDt * (movingMag / 22);
      player.capeTrailTimer -= simDt;
      if (player.capeTrailTimer <= 0) {
        player.capeTrailTimer = 0.09;
        spawnParticle({
          x: player.x - Math.cos(player.aimAngle) * 10 + (Math.random() - 0.5) * 6,
          y: player.y + 8 + (Math.random() - 0.5) * 4,
          vx: -player.vx * 0.15 + (Math.random() - 0.5) * 20,
          vy: -14 - Math.random() * 14,
          size: 2.5 + Math.random() * 2,
          color: Math.random() < 0.35 ? cape.color : '#8a7e72',
          life: 0.28 + Math.random() * 0.15
        });
      }
    } else if (movingMag <= 15) {
      player.walkPhase = 0;
    }

    // Jump & Slam vertical arc
    if (player.jumpTimer > 0) {
      player.jumpTimer -= simDt;
      if (player.jumpTimer <= 0) {
        player.jumpTimer = 0;
        player.jumpZ = 0;
        executeGroundSlam();
      } else {
        const t = 1 - player.jumpTimer / PLAYER_BASE.JUMP_DURATION;
        player.jumpZ = Math.sin(t * Math.PI) * PLAYER_BASE.JUMP_HEIGHT;
      }
    }

    // Aiming: mouse cursor relative to hero screen pos, fallback smoothly to move dir
    if (mouseActiveTimer > 0) {
      const worldMouseX = mouseScreenX - viewW * 0.5 + camX;
      const worldMouseY = mouseScreenY - viewH * 0.5 + camY;
      player.aimAngle = Math.atan2(worldMouseY - player.y, worldMouseX - player.x);
    } else if (mx !== 0 || my !== 0) {
      const targetAngle = Math.atan2(my, mx);
      player.aimAngle = lerpAngle(player.aimAngle, targetAngle, Math.min(1, simDt * 12));
    }

    // Update systems
    weaponSystem.update(simDt, makeWeaponContext());
    enemySystem.update(simDt, makeEnemyContext());

    if (state !== 'playing') return;

    updatePickups(simDt);
    if (state !== 'playing') return;

    updateShrines(simDt);
    if (state !== 'playing') return;

    // Open queued level-up modals when no higher-priority modal is pending
    if (pendingLevelUps > 0 && pendingVictoryTimer <= 0) {
      openNextLevelUp();
      return;
    }

    // Camera smoothly tracks hero with gentle aim look-ahead
    const lookX = Math.cos(player.aimAngle) * 18;
    const lookY = Math.sin(player.aimAngle) * 12;
    const targetCamX = clampCam(player.x + lookX, viewW, dungeon.width);
    const targetCamY = clampCam(player.y + lookY, viewH, dungeon.height);
    const camSmooth = 1 - Math.exp(-8.5 * dt);
    camX = lerp(camX, targetCamX, camSmooth);
    camY = lerp(camY, targetCamY, camSmooth);

    updateAmbientDust(dt);
    updateVFX(dt);

    hudSyncTimer += dt;
    if (hudSyncTimer >= 0.05) {
      hudSyncTimer = 0;
      pushHUD();
    }
  }

  function clampCam(target, viewSize, worldSize) {
    if (viewSize >= worldSize) return worldSize * 0.5;
    const margin = viewSize * 0.5 - 24;
    return clamp(target, Math.min(worldSize * 0.5, margin), Math.max(worldSize * 0.5, worldSize - margin));
  }

  function updateLobby(dt) {
    // Gentle atmospheric camera pan around the Grand Hall behind the lobby overlay
    const centerX = dungeon.width * 0.5;
    const centerY = dungeon.height * 0.5;
    camX = centerX + Math.sin(worldTime * 0.22) * 120;
    camY = centerY + Math.cos(worldTime * 0.16) * 70;
    player.x = centerX;
    player.y = centerY;
    player.aimAngle = Math.sin(worldTime * 0.65) * 0.45;
    player.walkPhase += dt * 1.4;
    updateAmbientDust(dt);
    updateVFX(dt);
  }

  // ---------- Rendering ----------

  function getHeroSwingVisual() {
    const owned = weaponSystem.getWeapons();
    const order = ['bat', 'sword', 'hammer', ...owned.map(w => w.id)];
    const seen = new Set();
    for (const id of order) {
      if (seen.has(id)) continue;
      seen.add(id);
      const vis = weaponSystem.getActiveSwingVisual(id);
      if (vis) return vis;
    }
    return 0;
  }

  function getHeroDisplayWeapon() {
    const starter = customization.starter || 'bat';
    if (state === 'lobby') return { id: starter, evolved: false };
    const w = weaponSystem.getWeapon(lastSwingWeaponId);
    if (w) return { id: w.id, evolved: Boolean(w.evolved) };
    const owned = weaponSystem.getWeapons();
    if (owned.length > 0) return { id: owned[0].id, evolved: Boolean(owned[0].evolved) };
    return { id: starter, evolved: false };
  }

  function render() {
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;

    // Backdrop fill
    ctx.fillStyle = '#0e0b16';
    ctx.fillRect(0, 0, viewW, viewH);

    // Camera shake offset
    let sx = 0;
    let sy = 0;
    if (shakeMag > 0.05) {
      const randAngle = Math.random() * Math.PI * 2;
      sx = (Math.cos(randAngle) * 0.7 + shakeDirX * 0.3) * shakeMag;
      sy = (Math.sin(randAngle) * 0.7 + shakeDirY * 0.3) * shakeMag;
    }

    const offsetX = Math.round(viewW * 0.5 - camX + sx);
    const offsetY = Math.round(viewH * 0.5 - camY + sy);
    const camLeft = -offsetX;
    const camTop = -offsetY;

    ctx.save();
    ctx.translate(offsetX, offsetY);

    // 1. Dungeon floor & walls
    drawDungeonFloor(ctx, dungeon, camLeft, camTop, viewW, viewH, worldTime);

    // 2. Shrines on floor level
    if (dungeon.shrines) {
      for (let i = 0; i < dungeon.shrines.length; i++) {
        drawShrine(ctx, dungeon.shrines[i], worldTime);
      }
    }

    // 3. Expanding shockwave rings on floor
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      const t = 1 - r.life / r.maxLife;
      const rad = lerp(r.startRadius, r.endRadius, 1 - Math.pow(1 - t, 2.4));
      ctx.save();
      ctx.globalAlpha = Math.max(0, (1 - t) * 0.85);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth * (1 - t * 0.55);
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Pickups (culled softly to viewport)
    const cullX = viewW * 0.6 + 80;
    const cullY = viewH * 0.6 + 80;
    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      if (Math.abs(p.x - camX) > cullX || Math.abs(p.y - camY) > cullY) continue;
      if (p.type === 'chest') {
        // Golden floor halo so boss chests always pop
        ctx.save();
        const pulse = 0.28 + Math.sin(worldTime * 5 + p.phase) * 0.1;
        ctx.globalAlpha = pulse;
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(p.x, p.y + 2, 28 + Math.sin(worldTime * 4) * 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      drawPickup(ctx, p, worldTime);
    }

    // 5. Breakable props (crates & pots)
    if (dungeon.props) {
      for (let i = 0; i < dungeon.props.length; i++) {
        const prop = dungeon.props[i];
        if (!prop || !prop.alive) continue;
        if (Math.abs(prop.x - camX) > cullX || Math.abs(prop.y - camY) > cullY) continue;
        drawProp(ctx, prop, worldTime);
      }
    }

    // 6. Enemies (puddles, telegraphs, sprites, projectiles)
    if (state !== 'lobby') {
      enemySystem.draw(ctx, worldTime);
    }

    // 7. Dash afterimages
    for (let i = 0; i < afterimages.length; i++) {
      const a = afterimages[i];
      const alpha = (a.life / a.maxLife) * 0.42;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = a.color || '#ffae42';
      ctx.beginPath();
      ctx.ellipse(a.x, a.y - a.jumpZ - 4, 14, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 8. Jump landing shadow indicator while airborne
    if (state === 'playing' && player.jumpZ > 1) {
      const t = clamp(player.jumpZ / PLAYER_BASE.JUMP_HEIGHT, 0, 1);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 174, 66, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(player.x, player.y, PLAYER_BASE.SLAM_RADIUS * playerStats.areaMult * (0.42 + t * 0.25), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 9. Hero sprite
    const displayWep = getHeroDisplayWeapon();
    drawHero(ctx, player.x, player.y, {
      customization,
      aimAngle: player.aimAngle,
      time: worldTime,
      walkPhase: player.walkPhase,
      hitFlash: player.hitFlash,
      dashing: player.dashTimer > 0,
      jumpZ: player.jumpZ,
      swingAnim: state === 'lobby' ? 0 : getHeroSwingVisual(),
      weaponId: displayWep.id,
      evolved: displayWep.evolved,
      scale: 1,
      shieldFlash: player.shieldFlash
    });

    // Subtle pixel aim chevron during active gameplay
    if (state === 'playing') {
      const ax = player.x + Math.cos(player.aimAngle) * 30;
      const ay = player.y - player.jumpZ * 0.4 + Math.sin(player.aimAngle) * 30;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(player.aimAngle);
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = '#fff2a6';
      ctx.beginPath();
      ctx.moveTo(6, 0);
      ctx.lineTo(-3, -4);
      ctx.lineTo(-1, 0);
      ctx.lineTo(-3, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 10. Weapon attacks & projectiles
    if (state !== 'lobby') {
      weaponSystem.draw(ctx, player, worldTime);
    }

    // 11. Solid dungeon pillars & torches
    drawDungeonObstacles(ctx, dungeon, camLeft, camTop, viewW, viewH, worldTime);

    // 12. World particles
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      const size = p.shrink ? p.size * (0.35 + alpha * 0.65) : p.size;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      if (p.glow) {
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
      }
      ctx.fillRect(Math.round(p.x - size * 0.5), Math.round(p.y - size * 0.5), Math.max(1, Math.round(size)), Math.max(1, Math.round(size)));
      ctx.restore();
    }

    // 13. Warm torchlight pools & dungeon vignette (uses world coords + top-left viewport)
    drawDungeonLighting(ctx, dungeon, camLeft, camTop, viewW, viewH, worldTime, player.x, player.y);

    // 14. Floating damage / callout numbers (drawn crisp above lighting!)
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < floatingTexts.length; i++) {
      const ft = floatingTexts[i];
      const t = ft.life / ft.maxLife;
      const pop = t > 0.8 ? 1 + (t - 0.8) * 1.4 : 1;
      const fontSize = Math.round(15 * ft.scale * pop);
      ctx.globalAlpha = clamp(t * 1.45, 0, 1);
      ctx.font = `${ft.bold ? '900' : '700'} ${fontSize}px "Trebuchet MS", system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#140f1d';
      ctx.strokeText(ft.text, Math.round(ft.x), Math.round(ft.y));
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, Math.round(ft.x), Math.round(ft.y));
    }
    ctx.restore();

    // 15. Subtle screen-space flash (damage / evolve / chest)
    if (screenFlashAlpha > 0.005) {
      ctx.save();
      ctx.globalAlpha = screenFlashAlpha;
      ctx.fillStyle = screenFlashColor;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.restore();
    }

    ctx.restore();
  }

  // ---------- Main Loop ----------

  function tick(now) {
    if (!running) return;
    if (lastFrameTime === 0) lastFrameTime = now;
    const rawDt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    const dt = clamp(rawDt, 0, 0.05);
    worldTime += dt;

    if (state === 'lobby') {
      updateLobby(dt);
    } else if (state === 'playing') {
      updatePlaying(dt);
    } else {
      // Keep gentle ambient shimmer behind modals/pause
      updateVFX(dt * 0.25);
    }

    render();
    rafId = requestAnimationFrame(tick);
  }

  function start() {
    if (running) return;
    running = true;
    handleResize();

    window.addEventListener('resize', handleResize);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('pointerdown', handlePointerDown);

    state = 'lobby';
    lifetimeStats = loadStats();
    ui.showLobby(customization, lifetimeStats);
    ui.updateMuted(audio.isMuted());

    lastFrameTime = performance.now();
    rafId = requestAnimationFrame(tick);
  }

  function destroy() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    audio.stopMusic();
    window.removeEventListener('resize', handleResize);
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('keyup', handleKeyUp);
    window.removeEventListener('blur', handleBlur);
    canvas.removeEventListener('mousemove', handleMouseMove);
    canvas.removeEventListener('pointerdown', handlePointerDown);
    if (ui && typeof ui.destroy === 'function') ui.destroy();
  }

  return {
    start,
    pause: pauseGame,
    resume: resumeGame,
    restart: startNewRun,
    toLobby,
    toggleMute,
    destroy,
    getState: () => state
  };
}
