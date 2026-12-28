// Dungeon Bonk — Retro Pixel-Art UI Controller (Lobby, HUD, Modals)

import {
  CUSTOMIZATION_OPTIONS,
  DEFAULT_CUSTOMIZATION,
  PASSIVE_DEFS,
  RUN,
  WEAPON_DEFS,
  getCustomizationColors
} from './config.js';
import { drawHero, drawWeaponIcon } from './sprites.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatNumber(n) {
  return Math.max(0, Math.floor(Number(n) || 0)).toLocaleString('en-US');
}

function clamp01(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function sanitizeColor(color, fallback = '#f4c960') {
  if (typeof color !== 'string') return fallback;
  const trimmed = color.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^rgba?\(\s*[\d.\s,%]+\)$/.test(trimmed)) return trimmed;
  return fallback;
}

export function createUI(callbacks = {}) {
  const cb = callbacks || {};

  // Cached DOM elements (guarded against missing elements)
  const el = {
    lobbyOverlay: document.getElementById('lobby-overlay'),
    lobbyMuteBtn: document.getElementById('lobby-mute-btn'),
    previewCanvas: document.getElementById('hero-preview-canvas'),
    previewWeaponTag: document.getElementById('preview-weapon-tag'),
    testBonkBtn: document.getElementById('test-bonk-btn'),
    heroNameInput: document.getElementById('hero-name-input'),
    statBestScore: document.getElementById('stat-best-score'),
    statBestTime: document.getElementById('stat-best-time'),
    statBestLevel: document.getElementById('stat-best-level'),
    statTotalGold: document.getElementById('stat-total-gold'),
    statTotalRuns: document.getElementById('stat-total-runs'),
    starterOptions: document.getElementById('starter-options'),
    outfitOptions: document.getElementById('outfit-options'),
    outfitLabel: document.getElementById('outfit-label'),
    skinOptions: document.getElementById('skin-options'),
    skinLabel: document.getElementById('skin-label'),
    hatOptions: document.getElementById('hat-options'),
    hatLabel: document.getElementById('hat-label'),
    capeOptions: document.getElementById('cape-options'),
    capeLabel: document.getElementById('cape-label'),
    enterDungeonBtn: document.getElementById('enter-dungeon-btn'),

    hud: document.getElementById('hud'),
    hudLevelBadge: document.getElementById('hud-level-badge'),
    xpBarFill: document.getElementById('xp-bar-fill'),
    xpBarText: document.getElementById('xp-bar-text'),
    hudHeroName: document.getElementById('hud-hero-name'),
    hpBarFill: document.getElementById('hp-bar-fill'),
    hpBarText: document.getElementById('hp-bar-text'),
    hudWeapons: document.getElementById('hud-weapons'),
    hudPassives: document.getElementById('hud-passives'),
    hudTimer: document.getElementById('hud-timer'),
    hudEndlessBadge: document.getElementById('hud-endless-badge'),
    bossBarContainer: document.getElementById('boss-bar-container'),
    bossName: document.getElementById('boss-name'),
    bossBarFill: document.getElementById('boss-bar-fill'),
    bossHpText: document.getElementById('boss-hp-text'),
    hudKills: document.getElementById('hud-kills'),
    hudGold: document.getElementById('hud-gold'),
    hudScore: document.getElementById('hud-score'),
    hudMuteBtn: document.getElementById('hud-mute-btn'),
    hudPauseBtn: document.getElementById('hud-pause-btn'),
    alertBanner: document.getElementById('alert-banner'),
    alertBannerText: document.getElementById('alert-banner-text'),
    shrineHint: document.getElementById('shrine-hint'),
    shrineHintText: document.getElementById('shrine-hint-text'),
    dashPill: document.getElementById('dash-pill'),
    dashFill: document.getElementById('dash-fill'),
    slamPill: document.getElementById('slam-pill'),
    slamFill: document.getElementById('slam-fill'),

    levelupModal: document.getElementById('levelup-modal'),
    levelupSubtitle: document.getElementById('levelup-subtitle'),
    levelupCards: document.getElementById('levelup-cards'),

    shrineModal: document.getElementById('shrine-modal'),
    shrineCards: document.getElementById('shrine-cards'),

    chestModal: document.getElementById('chest-modal'),
    chestRewards: document.getElementById('chest-rewards'),
    chestClaimBtn: document.getElementById('chest-claim-btn'),

    pauseModal: document.getElementById('pause-modal'),
    pauseResumeBtn: document.getElementById('pause-resume-btn'),
    pauseRestartBtn: document.getElementById('pause-restart-btn'),
    pauseMuteBtn: document.getElementById('pause-mute-btn'),
    pauseLobbyBtn: document.getElementById('pause-lobby-btn'),

    victoryModal: document.getElementById('victory-modal'),
    victoryStats: document.getElementById('victory-stats'),
    victoryEndlessBtn: document.getElementById('victory-endless-btn'),
    victoryRestartBtn: document.getElementById('victory-restart-btn'),
    victoryLobbyBtn: document.getElementById('victory-lobby-btn'),

    gameoverModal: document.getElementById('gameover-modal'),
    gameoverStats: document.getElementById('gameover-stats'),
    gameoverRestartBtn: document.getElementById('gameover-restart-btn'),
    gameoverLobbyBtn: document.getElementById('gameover-lobby-btn'),

    app: document.getElementById('app'),
    hudTouchBtn: document.getElementById('hud-touch-btn'),
    touchJoystickZone: document.getElementById('touch-joystick-zone'),
    touchJoystickBase: document.getElementById('touch-joystick-base'),
    touchJoystickKnob: document.getElementById('touch-joystick-knob'),
    touchDashBtn: document.getElementById('touch-dash-btn'),
    touchDashFill: document.getElementById('touch-dash-fill'),
    touchSlamBtn: document.getElementById('touch-slam-btn'),
    touchSlamFill: document.getElementById('touch-slam-fill'),
    rotateLockBtn: document.getElementById('rotate-lock-btn')
  };

  // Internal UI state
  let currentCustomization = { ...DEFAULT_CUSTOMIZATION };
  let isMuted = false;
  let currentLevelUpChoices = [];
  let currentShrineBuffs = [];
  let bannerTimer = null;
  let lastWeaponsKey = '';
  let lastPassivesKey = '';

  // Lobby live preview animation state
  let previewRafId = null;
  let previewLastTs = 0;
  let previewTime = 0;
  let previewSwing = null; // { progress: 0..1, dir: 1|-1, weaponId }
  let previewSwingDir = 1;
  let previewJump = 0; // 0..1
  let previewSparks = [];
  let previewCtx = el.previewCanvas ? el.previewCanvas.getContext('2d') : null;

  function triggerPreviewBonk() {
    previewSwingDir = previewSwingDir === 1 ? -1 : 1;
    previewSwing = {
      progress: 0,
      dir: previewSwingDir,
      weaponId: currentCustomization.starter || 'bat'
    };
    previewJump = 1;

    const colors = getCustomizationColors(currentCustomization);
    const wDef = WEAPON_DEFS[currentCustomization.starter] || WEAPON_DEFS.bat;
    for (let i = 0; i < 12; i++) {
      const ang = -0.9 + Math.random() * 1.8;
      const spd = 70 + Math.random() * 130;
      previewSparks.push({
        x: 138 + Math.random() * 18,
        y: 112 + (Math.random() - 0.5) * 26,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.6,
        size: 3 + Math.floor(Math.random() * 3),
        color: i % 2 === 0 ? wDef.evolvedColor || '#ffae42' : colors.cape.trail || '#fff2a6'
      });
    }
  }

  function renderPreviewFrame(ts) {
    if (!previewCtx || !el.previewCanvas) {
      previewRafId = null;
      return;
    }
    if (!previewLastTs) previewLastTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, (ts - previewLastTs) / 1000));
    previewLastTs = ts;
    previewTime += dt;

    const w = el.previewCanvas.width;
    const h = el.previewCanvas.height;
    previewCtx.clearRect(0, 0, w, h);
    previewCtx.imageSmoothingEnabled = false;

    // Subtle floating ember motes in preview box
    const { cape } = getCustomizationColors(currentCustomization);
    for (let i = 0; i < 6; i++) {
      const px = (34 + i * 31 + Math.sin(previewTime * 0.9 + i * 2.1) * 14) | 0;
      const py = (h - 24 - ((previewTime * (16 + i * 3) + i * 37) % (h - 32))) | 0;
      previewCtx.globalAlpha = 0.22 + 0.18 * Math.sin(previewTime * 3 + i);
      previewCtx.fillStyle = i % 2 === 0 ? '#ffae42' : cape.trail;
      previewCtx.fillRect(px, py, 3, 3);
    }
    previewCtx.globalAlpha = 1;

    // Update swing animation
    let activeSwing = 0;
    if (previewSwing) {
      previewSwing.progress += dt * 3.1;
      if (previewSwing.progress >= 1) {
        previewSwing = null;
      } else {
        activeSwing = {
          progress: previewSwing.progress,
          dir: previewSwing.dir,
          weaponId: currentCustomization.starter || 'bat'
        };
      }
    }

    // Update joyful hop on Test Bonk
    let jumpZ = 0;
    if (previewJump > 0) {
      previewJump = Math.max(0, previewJump - dt * 2.6);
      const t = 1 - previewJump;
      jumpZ = Math.sin(t * Math.PI) * 18;
    }

    // Gentle living idle aim & walk sway
    const aimAngle = 0.18 + Math.sin(previewTime * 1.4) * 0.14;
    const walkPhase = previewSwing ? previewTime * 12 : 0;

    try {
      drawHero(previewCtx, w * 0.5, 146, {
        customization: currentCustomization,
        aimAngle,
        time: previewTime,
        walkPhase,
        hitFlash: false,
        dashing: false,
        jumpZ,
        swingAnim: activeSwing,
        weaponId: currentCustomization.starter || 'bat',
        evolved: false,
        scale: 3.15,
        shieldFlash: false
      });
    } catch {
      // Fallback if sprites module isn't ready
    }

    // Bonk swing arc sparkle trail
    if (previewSwing && previewSwing.progress > 0.15 && previewSwing.progress < 0.85) {
      const wDef = WEAPON_DEFS[currentCustomization.starter] || WEAPON_DEFS.bat;
      const p = previewSwing.progress;
      previewCtx.save();
      previewCtx.translate(w * 0.5 + 16, 122);
      previewCtx.globalAlpha = (1 - Math.abs(p - 0.5) * 2) * 0.8;
      previewCtx.strokeStyle = wDef.evolvedColor || '#ffae42';
      previewCtx.lineWidth = 6;
      previewCtx.beginPath();
      const startA = -1.2 + p * 0.6;
      const endA = startA + 1.5;
      previewCtx.arc(0, 0, 56, startA, endA);
      previewCtx.stroke();
      previewCtx.restore();
    }

    // Render burst sparks
    for (let i = previewSparks.length - 1; i >= 0; i--) {
      const s = previewSparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        previewSparks.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vy += 260 * dt;
      previewCtx.globalAlpha = Math.max(0, s.life / s.maxLife);
      previewCtx.fillStyle = s.color;
      previewCtx.fillRect(Math.round(s.x), Math.round(s.y), s.size, s.size);
    }
    previewCtx.globalAlpha = 1;

    previewRafId = requestAnimationFrame(renderPreviewFrame);
  }

  function startPreviewLoop() {
    if (previewRafId !== null || !previewCtx) return;
    previewLastTs = 0;
    previewRafId = requestAnimationFrame(renderPreviewFrame);
  }

  function stopPreviewLoop() {
    if (previewRafId !== null) {
      cancelAnimationFrame(previewRafId);
      previewRafId = null;
    }
  }

  function emitCustomizationChange() {
    if (typeof cb.onCustomizationChange === 'function') {
      cb.onCustomizationChange({ ...currentCustomization });
    }
  }

  function renderIconCanvas(canvas, weaponId, size, scale, evolved = false) {
    if (!canvas) return;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = false;
    try {
      drawWeaponIcon(ctx, weaponId, size * 0.5, size * 0.5, scale, evolved);
    } catch {
      ctx.font = `${Math.round(size * 0.55)}px serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(WEAPON_DEFS[weaponId]?.icon || '⚔', size * 0.5, size * 0.5);
    }
  }

  function buildLobbyControls() {
    // Starter weapons
    if (el.starterOptions) {
      el.starterOptions.innerHTML = '';
      for (const starterId of CUSTOMIZATION_OPTIONS.starters) {
        const def = WEAPON_DEFS[starterId];
        if (!def) continue;
        const pairDef = PASSIVE_DEFS[def.evolvePassive];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'starter-card';
        btn.dataset.starterId = starterId;

        const iconBox = document.createElement('div');
        iconBox.className = 'starter-icon-box';
        const iconCanvas = document.createElement('canvas');
        iconCanvas.className = 'starter-icon-canvas';
        renderIconCanvas(iconCanvas, starterId, 40, 1.15, false);
        iconBox.appendChild(iconCanvas);

        const meta = document.createElement('div');
        meta.className = 'starter-meta';
        meta.innerHTML = `
          <span class="starter-name">${escapeHtml(def.name)}</span>
          <span class="starter-desc">${escapeHtml(def.shortDesc)}</span>
          <span class="starter-pair">Evo: ${escapeHtml(pairDef ? pairDef.icon + ' ' + pairDef.name : def.evolvedName)}</span>
        `;

        btn.appendChild(iconBox);
        btn.appendChild(meta);
        btn.addEventListener('click', () => {
          currentCustomization.starter = starterId;
          syncCustomizationUI();
          triggerPreviewBonk();
          emitCustomizationChange();
        });
        el.starterOptions.appendChild(btn);
      }
    }

    // Outfit color swatches
    if (el.outfitOptions) {
      el.outfitOptions.innerHTML = '';
      for (const outfit of CUSTOMIZATION_OPTIONS.outfits) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'swatch-btn';
        btn.dataset.outfitId = outfit.id;
        btn.title = outfit.label;
        btn.setAttribute('aria-label', `Outfit ${outfit.label}`);
        const split = document.createElement('span');
        split.className = 'swatch-split';
        split.style.background = `linear-gradient(135deg, ${outfit.primary} 0%, ${outfit.primary} 52%, ${outfit.secondary} 52%, ${outfit.secondary} 80%, ${outfit.accent} 80%, ${outfit.accent} 100%)`;
        btn.appendChild(split);
        btn.addEventListener('click', () => {
          currentCustomization.outfit = outfit.id;
          syncCustomizationUI();
          emitCustomizationChange();
        });
        el.outfitOptions.appendChild(btn);
      }
    }

    // Skin tone swatches
    if (el.skinOptions) {
      el.skinOptions.innerHTML = '';
      for (const skin of CUSTOMIZATION_OPTIONS.skins) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'swatch-btn';
        btn.dataset.skinId = skin.id;
        btn.title = skin.label;
        btn.setAttribute('aria-label', `Skin ${skin.label}`);
        const split = document.createElement('span');
        split.className = 'swatch-split';
        split.style.background = `linear-gradient(135deg, ${skin.color} 0%, ${skin.color} 60%, ${skin.shade} 60%, ${skin.shade} 100%)`;
        btn.appendChild(split);
        btn.addEventListener('click', () => {
          currentCustomization.skin = skin.id;
          syncCustomizationUI();
          emitCustomizationChange();
        });
        el.skinOptions.appendChild(btn);
      }
    }

    // Hat / Helm / Hair chips
    if (el.hatOptions) {
      el.hatOptions.innerHTML = '';
      for (const hat of CUSTOMIZATION_OPTIONS.hats) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'chip-btn';
        btn.dataset.hatId = hat.id;
        btn.textContent = hat.label;
        btn.addEventListener('click', () => {
          currentCustomization.hat = hat.id;
          syncCustomizationUI();
          emitCustomizationChange();
        });
        el.hatOptions.appendChild(btn);
      }
    }

    // Cape / Trail swatches
    if (el.capeOptions) {
      el.capeOptions.innerHTML = '';
      for (const cape of CUSTOMIZATION_OPTIONS.capes) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'swatch-btn';
        btn.dataset.capeId = cape.id;
        btn.title = cape.label;
        btn.setAttribute('aria-label', `Cape ${cape.label}`);
        const split = document.createElement('span');
        split.className = 'swatch-split';
        split.style.background = `linear-gradient(135deg, ${cape.color} 0%, ${cape.color} 55%, ${cape.trail} 55%, ${cape.trail} 100%)`;
        btn.appendChild(split);
        btn.addEventListener('click', () => {
          currentCustomization.cape = cape.id;
          syncCustomizationUI();
          emitCustomizationChange();
        });
        el.capeOptions.appendChild(btn);
      }
    }
  }

  function syncCustomizationUI() {
    if (el.heroNameInput && document.activeElement !== el.heroNameInput) {
      el.heroNameInput.value = currentCustomization.name || DEFAULT_CUSTOMIZATION.name;
    }

    const wDef = WEAPON_DEFS[currentCustomization.starter] || WEAPON_DEFS.bat;
    if (el.previewWeaponTag) {
      el.previewWeaponTag.textContent = wDef.name.toUpperCase();
    }

    const outfitObj = CUSTOMIZATION_OPTIONS.outfits.find(o => o.id === currentCustomization.outfit);
    const skinObj = CUSTOMIZATION_OPTIONS.skins.find(s => s.id === currentCustomization.skin);
    const hatObj = CUSTOMIZATION_OPTIONS.hats.find(h => h.id === currentCustomization.hat);
    const capeObj = CUSTOMIZATION_OPTIONS.capes.find(c => c.id === currentCustomization.cape);

    if (el.outfitLabel && outfitObj) el.outfitLabel.textContent = outfitObj.label;
    if (el.skinLabel && skinObj) el.skinLabel.textContent = skinObj.label;
    if (el.hatLabel && hatObj) el.hatLabel.textContent = hatObj.label;
    if (el.capeLabel && capeObj) el.capeLabel.textContent = capeObj.label;

    el.starterOptions?.querySelectorAll('[data-starter-id]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.starterId === currentCustomization.starter);
    });
    el.outfitOptions?.querySelectorAll('[data-outfit-id]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.outfitId === currentCustomization.outfit);
    });
    el.skinOptions?.querySelectorAll('[data-skin-id]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.skinId === currentCustomization.skin);
    });
    el.hatOptions?.querySelectorAll('[data-hat-id]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.hatId === currentCustomization.hat);
    });
    el.capeOptions?.querySelectorAll('[data-cape-id]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.capeId === currentCustomization.cape);
    });
  }

  function renderSummaryGrid(container, summary = {}) {
    if (!container) return;
    const score = Number(summary.score) || 0;
    const time = Number(summary.time) || 0;
    const level = Number(summary.level) || 1;
    const kills = Number(summary.kills) || 0;
    const gold = Number(summary.gold) || 0;
    const bestScore = Math.max(score, Number(summary.bestScore) || 0);
    const bestTime = Math.max(time, Number(summary.bestTime) || 0);

    const isNewBestScore = score > 0 && score >= (Number(summary.bestScore) || 0);
    const isNewBestTime = time > 0 && time >= (Number(summary.bestTime) || 0);

    container.innerHTML = `
      <div class="summary-stat ${isNewBestScore ? 'highlight' : ''}">
        ${isNewBestScore ? '<span class="new-best-tag">BEST!</span>' : ''}
        <span class="summary-stat-label">SCORE</span>
        <span class="summary-stat-val gold-text">${formatNumber(score)}</span>
      </div>
      <div class="summary-stat ${isNewBestTime ? 'highlight' : ''}">
        ${isNewBestTime ? '<span class="new-best-tag">BEST!</span>' : ''}
        <span class="summary-stat-label">TIME</span>
        <span class="summary-stat-val">${formatTime(time)}</span>
      </div>
      <div class="summary-stat">
        <span class="summary-stat-label">LEVEL</span>
        <span class="summary-stat-val">${formatNumber(level)}</span>
      </div>
      <div class="summary-stat">
        <span class="summary-stat-label">KILLS</span>
        <span class="summary-stat-val">${formatNumber(kills)}</span>
      </div>
      <div class="summary-stat">
        <span class="summary-stat-label">GOLD LOOTED</span>
        <span class="summary-stat-val gold-text">${formatNumber(gold)}</span>
      </div>
      <div class="summary-stat">
        <span class="summary-stat-label">BEST RECORD</span>
        <span class="summary-stat-val">${formatNumber(bestScore)} • ${formatTime(bestTime)}</span>
      </div>
    `;
  }

  function renderWeaponSlots(weapons = []) {
    if (!el.hudWeapons) return;
    const list = Array.isArray(weapons) ? weapons : [];
    const key = list.map(w => `${w.id}:${w.level}:${w.evolved ? 1 : 0}`).join('|');
    if (key === lastWeaponsKey) return;
    lastWeaponsKey = key;

    el.hudWeapons.innerHTML = '';
    for (let i = 0; i < RUN.MAX_WEAPONS; i++) {
      const w = list[i];
      const slot = document.createElement('div');
      slot.className = 'hud-slot';
      if (!w) {
        slot.classList.add('empty');
        el.hudWeapons.appendChild(slot);
        continue;
      }

      if (w.evolved) {
        slot.classList.add('evolved');
        const star = document.createElement('span');
        star.className = 'slot-star';
        star.textContent = '★';
        slot.appendChild(star);
      }

      const def = WEAPON_DEFS[w.id];
      const titleName = w.evolved ? w.evolvedName || def?.evolvedName || w.id : w.name || def?.name || w.id;
      slot.title = `${titleName} (Lv ${w.level}${w.evolved ? ' EVOLVED' : ''})`;

      const canvas = document.createElement('canvas');
      renderIconCanvas(canvas, w.id, 32, 0.92, Boolean(w.evolved));
      slot.appendChild(canvas);

      const pips = document.createElement('div');
      pips.className = 'slot-pips';
      const maxLvl = RUN.MAX_WEAPON_LEVEL;
      for (let p = 1; p <= maxLvl; p++) {
        const pip = document.createElement('span');
        pip.className = `slot-pip${p <= (w.level || 1) ? ' filled' : ''}`;
        pips.appendChild(pip);
      }
      slot.appendChild(pips);
      el.hudWeapons.appendChild(slot);
    }
  }

  function normalizePassives(passives) {
    if (!passives) return [];
    if (Array.isArray(passives)) {
      return passives.filter(p => p && (p.level || 0) > 0);
    }
    if (typeof passives === 'object') {
      return Object.entries(passives)
        .filter(([, level]) => (Number(level) || 0) > 0)
        .map(([id, level]) => {
          const def = PASSIVE_DEFS[id];
          return {
            id,
            level: Number(level) || 1,
            name: def?.name || id,
            icon: def?.icon || '✦',
            color: def?.color || '#b8a898',
            statLabel: def?.statLabel || ''
          };
        });
    }
    return [];
  }

  function renderPassiveSlots(passives) {
    if (!el.hudPassives) return;
    const list = normalizePassives(passives);
    const key = list.map(p => `${p.id}:${p.level}`).join('|');
    if (key === lastPassivesKey) return;
    lastPassivesKey = key;

    el.hudPassives.innerHTML = '';
    for (const p of list) {
      const def = PASSIVE_DEFS[p.id];
      const slot = document.createElement('div');
      slot.className = 'passive-slot';
      slot.style.borderColor = sanitizeColor(p.color || def?.color, '#4c3d5e');
      slot.title = `${p.name || def?.name || p.id} (Lv ${p.level})`;
      slot.innerHTML = `
        <span>${escapeHtml(p.icon || def?.icon || '✦')}</span>
        <span class="passive-lvl">${escapeHtml(p.level)}</span>
      `;
      el.hudPassives.appendChild(slot);
    }
  }

  function updateMuted(muted) {
    isMuted = Boolean(muted);
    const glyph = isMuted ? '🔇' : '🔊';
    if (el.lobbyMuteBtn) {
      el.lobbyMuteBtn.textContent = glyph;
      el.lobbyMuteBtn.title = isMuted ? 'Unmute Audio (M)' : 'Mute Audio (M)';
    }
    if (el.hudMuteBtn) {
      el.hudMuteBtn.textContent = glyph;
      el.hudMuteBtn.title = isMuted ? 'Unmute Audio (M)' : 'Mute Audio (M)';
    }
    if (el.pauseMuteBtn) {
      el.pauseMuteBtn.textContent = isMuted ? 'AUDIO: OFF' : 'AUDIO: ON';
    }
  }

  function setLobbyPreviewStats(stats = {}) {
    if (el.statBestScore) el.statBestScore.textContent = formatNumber(stats.bestScore);
    if (el.statBestTime) el.statBestTime.textContent = formatTime(stats.bestTime);
    if (el.statBestLevel) el.statBestLevel.textContent = formatNumber(Math.max(1, Number(stats.bestLevel) || 1));
    if (el.statTotalGold) el.statTotalGold.textContent = formatNumber(stats.totalGold);
    if (el.statTotalRuns) el.statTotalRuns.textContent = formatNumber(stats.runs);
  }

  function showLobby(customization, stats) {
    if (customization) {
      currentCustomization = { ...DEFAULT_CUSTOMIZATION, ...customization };
    }
    if (stats) {
      setLobbyPreviewStats(stats);
      if (typeof stats.muted === 'boolean') updateMuted(stats.muted);
    }
    syncCustomizationUI();
    el.lobbyOverlay?.classList.remove('hidden');
    el.hud?.classList.add('hidden');
    el.levelupModal?.classList.add('hidden');
    el.shrineModal?.classList.add('hidden');
    el.chestModal?.classList.add('hidden');
    el.pauseModal?.classList.add('hidden');
    el.victoryModal?.classList.add('hidden');
    el.gameoverModal?.classList.add('hidden');
    startPreviewLoop();
  }

  function hideLobby() {
    el.lobbyOverlay?.classList.add('hidden');
    el.hud?.classList.remove('hidden');
    stopPreviewLoop();
  }

  function updateHUD(state = {}) {
    if (!el.hud) return;

    const level = Math.max(1, Number(state.level) || 1);
    const xp = Math.max(0, Number(state.xp) || 0);
    const xpNeeded = Math.max(1, Number(state.xpNeeded) || 24);
    const xpPct = clamp01(xp / xpNeeded) * 100;

    if (el.hudLevelBadge) el.hudLevelBadge.textContent = `LV ${level}`;
    if (el.xpBarFill) el.xpBarFill.style.width = `${xpPct.toFixed(1)}%`;
    if (el.xpBarText) el.xpBarText.textContent = `${Math.floor(xp)} / ${Math.floor(xpNeeded)} XP`;

    const hp = Math.max(0, Math.ceil(Number(state.hp) || 0));
    const maxHp = Math.max(1, Math.ceil(Number(state.maxHp) || 120));
    const hpPct = clamp01(hp / maxHp) * 100;
    if (el.hpBarFill) {
      el.hpBarFill.style.width = `${hpPct.toFixed(1)}%`;
      el.hpBarFill.classList.toggle('low-hp', hpPct <= 28);
    }
    if (el.hpBarText) el.hpBarText.textContent = `${hp} / ${maxHp}`;

    if (el.hudHeroName && state.heroName) {
      el.hudHeroName.textContent = String(state.heroName).toUpperCase();
    }

    if (el.hudTimer) {
      el.hudTimer.textContent = formatTime(state.elapsed);
    }
    if (el.hudEndlessBadge) {
      el.hudEndlessBadge.classList.toggle('hidden', !state.endless);
    }

    if (el.hudKills) el.hudKills.textContent = formatNumber(state.kills);
    if (el.hudGold) el.hudGold.textContent = formatNumber(state.gold);
    if (el.hudScore) el.hudScore.textContent = formatNumber(state.score);

    renderWeaponSlots(state.weapons);
    renderPassiveSlots(state.passives);

    // Boss HP Bar
    const boss = state.activeBoss;
    if (el.bossBarContainer) {
      if (boss && Number(boss.maxHp) > 0 && Number(boss.hp) > 0) {
        const bHp = Math.max(0, Math.ceil(boss.hp));
        const bMax = Math.max(1, Math.ceil(boss.maxHp));
        el.bossBarContainer.classList.remove('hidden');
        if (el.bossName) el.bossName.textContent = String(boss.name || 'BOSS').toUpperCase();
        if (el.bossBarFill) el.bossBarFill.style.width = `${(clamp01(bHp / bMax) * 100).toFixed(1)}%`;
        if (el.bossHpText) el.bossHpText.textContent = `${formatNumber(bHp)} / ${formatNumber(bMax)}`;
      } else {
        el.bossBarContainer.classList.add('hidden');
      }
    }

    // Dash & Slam cooldown pills + mobile touch buttons (0 = ready, 1 = full cooldown)
    const dashCd = clamp01(state.dashCooldownPct);
    const dashReady = dashCd <= 0.005;
    if (el.dashPill && el.dashFill) {
      el.dashPill.classList.toggle('ready', dashReady);
      el.dashFill.style.width = `${((1 - dashCd) * 100).toFixed(1)}%`;
    }
    if (el.touchDashBtn && el.touchDashFill) {
      el.touchDashBtn.classList.toggle('ready', dashReady);
      el.touchDashFill.style.height = `${((1 - dashCd) * 100).toFixed(1)}%`;
    }

    const jumpCd = clamp01(state.jumpCooldownPct);
    const jumpReady = jumpCd <= 0.005;
    if (el.slamPill && el.slamFill) {
      el.slamPill.classList.toggle('ready', jumpReady);
      el.slamFill.style.width = `${((1 - jumpCd) * 100).toFixed(1)}%`;
    }
    if (el.touchSlamBtn && el.touchSlamFill) {
      el.touchSlamBtn.classList.toggle('ready', jumpReady);
      el.touchSlamFill.style.height = `${((1 - jumpCd) * 100).toFixed(1)}%`;
    }

    // Shrine charge hint
    if (el.shrineHint && el.shrineHintText) {
      if (state.shrineHint) {
        el.shrineHint.classList.remove('hidden');
        el.shrineHintText.textContent = String(state.shrineHint);
      } else {
        el.shrineHint.classList.add('hidden');
      }
    }

    if (typeof state.muted === 'boolean' && state.muted !== isMuted) {
      updateMuted(state.muted);
    }
  }

  function showLevelUpModal(choices = [], currentLevel = 1) {
    currentLevelUpChoices = Array.isArray(choices) ? choices : [];
    if (el.levelupSubtitle) {
      el.levelupSubtitle.textContent = `Reached Level ${currentLevel} — Choose an upgrade!`;
    }
    if (el.levelupCards) {
      el.levelupCards.innerHTML = '';
      currentLevelUpChoices.forEach((choice, idx) => {
        const isEvolve = choice.kind === 'evolve';
        const isWeapon = choice.kind === 'weapon' || isEvolve;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `choice-card${isEvolve ? ' evolve-card' : ''}`;

        const accentColor = sanitizeColor(choice.color, isEvolve ? '#ffae42' : '#f4c960');
        if (!isEvolve) {
          btn.style.borderColor = accentColor;
        }

        const badgeText = choice.badge || (isEvolve ? 'EVOLVE!' : choice.kind?.toUpperCase() || 'UPGRADE');
        btn.innerHTML = `
          <span class="card-key">${idx + 1}</span>
          <span class="card-badge">${escapeHtml(badgeText)}</span>
          <div class="card-icon-wrap" data-icon-slot="${idx}"></div>
          <div class="card-title">${escapeHtml(choice.title || 'Upgrade')}</div>
          ${choice.levelText ? `<div class="card-level">${escapeHtml(choice.levelText)}</div>` : ''}
          <div class="card-desc">${escapeHtml(choice.desc || '')}</div>
        `;

        const iconSlot = btn.querySelector(`[data-icon-slot="${idx}"]`);
        if (iconSlot) {
          if (isWeapon && WEAPON_DEFS[choice.id]) {
            const c = document.createElement('canvas');
            renderIconCanvas(c, choice.id, 48, 1.4, isEvolve);
            iconSlot.appendChild(c);
          } else {
            iconSlot.textContent = choice.icon || '✦';
          }
        }

        btn.addEventListener('click', () => {
          if (typeof cb.onSelectLevelUpChoice === 'function') {
            cb.onSelectLevelUpChoice(choice);
          }
        });
        el.levelupCards.appendChild(btn);
      });
    }
    el.levelupModal?.classList.remove('hidden');
  }

  function hideLevelUpModal() {
    el.levelupModal?.classList.add('hidden');
    currentLevelUpChoices = [];
  }

  function showShrineModal(buffs = []) {
    currentShrineBuffs = Array.isArray(buffs) ? buffs : [];
    if (el.shrineCards) {
      el.shrineCards.innerHTML = '';
      currentShrineBuffs.forEach((buff, idx) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'choice-card shrine-choice';
        btn.innerHTML = `
          <span class="card-key">${idx + 1}</span>
          <span class="card-badge">RUNE</span>
          <div class="card-icon-wrap">${escapeHtml(buff.icon || '◈')}</div>
          <div class="card-title">${escapeHtml(buff.name || 'Shrine Buff')}</div>
          <div class="card-desc">${escapeHtml(buff.desc || '')}</div>
        `;
        btn.addEventListener('click', () => {
          if (typeof cb.onSelectShrineBuff === 'function') {
            cb.onSelectShrineBuff(buff.id);
          }
        });
        el.shrineCards.appendChild(btn);
      });
    }
    el.shrineModal?.classList.remove('hidden');
  }

  function hideShrineModal() {
    el.shrineModal?.classList.add('hidden');
    currentShrineBuffs = [];
  }

  function showChestModal(rewards = []) {
    const list = Array.isArray(rewards) ? rewards : [];
    if (el.chestRewards) {
      el.chestRewards.innerHTML = '';
      list.forEach((reward, idx) => {
        const row = document.createElement('div');
        row.className = 'chest-reward-row';
        const color = sanitizeColor(reward.color, '#f4c960');
        row.style.borderColor = color;

        row.innerHTML = `
          <div class="reward-icon" data-reward-icon="${idx}">${escapeHtml(reward.icon || '🎁')}</div>
          <div class="reward-body">
            <div class="reward-title">${escapeHtml(reward.title || 'Loot')}</div>
            <div class="reward-desc">${escapeHtml(reward.desc || '')}</div>
          </div>
          ${reward.badge ? `<span class="reward-badge">${escapeHtml(reward.badge)}</span>` : ''}
        `;

        // If reward maps to a weapon id, draw crisp pixel icon
        const iconEl = row.querySelector(`[data-reward-icon="${idx}"]`);
        if (iconEl && reward.weaponId && WEAPON_DEFS[reward.weaponId]) {
          iconEl.textContent = '';
          const c = document.createElement('canvas');
          renderIconCanvas(c, reward.weaponId, 34, 0.96, Boolean(reward.evolved));
          iconEl.appendChild(c);
        }

        el.chestRewards.appendChild(row);
      });
    }
    el.chestModal?.classList.remove('hidden');
  }

  function hideChestModal() {
    el.chestModal?.classList.add('hidden');
  }

  function showPauseModal(muted) {
    if (typeof muted === 'boolean') updateMuted(muted);
    el.pauseModal?.classList.remove('hidden');
  }

  function hidePauseModal() {
    el.pauseModal?.classList.add('hidden');
  }

  function showVictoryModal(summary) {
    renderSummaryGrid(el.victoryStats, summary);
    el.victoryModal?.classList.remove('hidden');
  }

  function hideVictoryModal() {
    el.victoryModal?.classList.add('hidden');
  }

  function showGameOverModal(summary) {
    renderSummaryGrid(el.gameoverStats, summary);
    el.gameoverModal?.classList.remove('hidden');
  }

  function hideGameOverModal() {
    el.gameoverModal?.classList.add('hidden');
  }

  function showBanner(text, color = '#f4c960', duration = 2600) {
    if (!el.alertBanner || !el.alertBannerText) return;
    if (bannerTimer) {
      clearTimeout(bannerTimer);
      bannerTimer = null;
    }
    const safeColor = sanitizeColor(color, '#f4c960');
    el.alertBannerText.textContent = String(text ?? '');
    el.alertBannerText.style.color = safeColor;
    el.alertBanner.style.borderTopColor = safeColor;
    el.alertBanner.style.borderBottomColor = safeColor;

    // Retrigger pop-in animation cleanly
    el.alertBanner.classList.add('hidden');
    void el.alertBanner.offsetWidth;
    el.alertBanner.classList.remove('hidden');

    const rawDur = Number(duration);
    const ms = Math.max(400, rawDur > 0 && rawDur <= 30 ? rawDur * 1000 : (rawDur || 2600));
    bannerTimer = setTimeout(() => {
      el.alertBanner?.classList.add('hidden');
      bannerTimer = null;
    }, ms);
  }

  // Event Handlers
  const onHeroNameInput = () => {
    const raw = (el.heroNameInput?.value || '').slice(0, 16);
    currentCustomization.name = raw.trim() || DEFAULT_CUSTOMIZATION.name;
    emitCustomizationChange();
  };

  // ---------- Mobile Touch Controls & Landscape Orientation ----------

  let touchEnabled = false;
  let touchOverride = null; // null = auto-detect, true/false = user toggled
  let joyPointerId = null;
  let joyMoveX = 0;
  let joyMoveY = 0;
  let dashPointerId = null;
  let slamPointerId = null;

  function isLikelyTouchDevice() {
    if (typeof window === 'undefined') return false;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const touchPts = (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
    return Boolean(coarse || touchPts);
  }

  function applyTouchEnabled(enabled) {
    touchEnabled = Boolean(enabled);
    el.app?.classList.toggle('touch-enabled', touchEnabled);
    if (el.hudTouchBtn) {
      el.hudTouchBtn.classList.toggle('active', touchEnabled);
      el.hudTouchBtn.setAttribute('aria-pressed', touchEnabled ? 'true' : 'false');
    }
    if (!touchEnabled) {
      resetTouchControls();
    }
  }

  function resetTouchControls() {
    joyPointerId = null;
    joyMoveX = 0;
    joyMoveY = 0;
    if (el.touchJoystickZone) el.touchJoystickZone.classList.remove('active');
    if (el.touchJoystickKnob) {
      el.touchJoystickKnob.style.transform = 'translate3d(0, 0, 0)';
    }
    dashPointerId = null;
    slamPointerId = null;
    el.touchDashBtn?.classList.remove('pressed');
    el.touchSlamBtn?.classList.remove('pressed');
  }

  function getTouchMove() {
    return { mx: joyMoveX, my: joyMoveY };
  }

  async function requestLandscape(tryFullscreen = false) {
    try {
      if (tryFullscreen && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen rejections
    }
    try {
      if (screen.orientation && typeof screen.orientation.lock === 'function') {
        await screen.orientation.lock('landscape');
      }
    } catch {
      // Many mobile browsers restrict orientation.lock outside fullscreen/PWA
    }
  }

  function updateJoystickFromClient(clientX, clientY) {
    const base = el.touchJoystickBase;
    const knob = el.touchJoystickKnob;
    if (!base || !knob) return;
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxRadius = Math.max(24, rect.width * 0.42);
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, maxRadius);
    const angle = dist > 0.001 ? Math.atan2(dy, dx) : 0;
    const kx = Math.cos(angle) * clampedDist;
    const ky = Math.sin(angle) * clampedDist;
    knob.style.transform = `translate3d(${kx.toFixed(1)}px, ${ky.toFixed(1)}px, 0)`;

    const norm = clampedDist / maxRadius;
    const deadzone = 0.12;
    if (norm <= deadzone) {
      joyMoveX = 0;
      joyMoveY = 0;
    } else {
      const scaled = (norm - deadzone) / (1 - deadzone);
      joyMoveX = Math.cos(angle) * scaled;
      joyMoveY = Math.sin(angle) * scaled;
    }
  }

  const onJoyPointerDown = (e) => {
    if (joyPointerId !== null) return;
    e.preventDefault();
    e.stopPropagation();
    joyPointerId = e.pointerId;
    el.touchJoystickZone?.classList.add('active');
    try {
      el.touchJoystickZone?.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
    updateJoystickFromClient(e.clientX, e.clientY);
  };

  const onJoyPointerMove = (e) => {
    if (joyPointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    updateJoystickFromClient(e.clientX, e.clientY);
  };

  const onJoyPointerEnd = (e) => {
    if (joyPointerId !== e.pointerId) return;
    e.preventDefault();
    joyPointerId = null;
    joyMoveX = 0;
    joyMoveY = 0;
    el.touchJoystickZone?.classList.remove('active');
    if (el.touchJoystickKnob) {
      el.touchJoystickKnob.style.transform = 'translate3d(0, 0, 0)';
    }
  };

  let lastDashDownAt = 0;
  let lastSlamDownAt = 0;

  const fireTouchDash = () => {
    const now = performance.now();
    if (now - lastDashDownAt < 180) return;
    lastDashDownAt = now;
    cb.onTouchDash?.();
  };

  const fireTouchSlam = () => {
    const now = performance.now();
    if (now - lastSlamDownAt < 180) return;
    lastSlamDownAt = now;
    cb.onTouchSlam?.();
  };

  const onTouchDashDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dashPointerId = e.pointerId;
    el.touchDashBtn?.classList.add('pressed');
    try {
      el.touchDashBtn?.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
    fireTouchDash();
  };

  const onTouchDashClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    fireTouchDash();
  };

  const onTouchDashUp = (e) => {
    if (dashPointerId !== e.pointerId) return;
    dashPointerId = null;
    el.touchDashBtn?.classList.remove('pressed');
  };

  const onTouchSlamDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    slamPointerId = e.pointerId;
    el.touchSlamBtn?.classList.add('pressed');
    try {
      el.touchSlamBtn?.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore
    }
    fireTouchSlam();
  };

  const onTouchSlamClick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    fireTouchSlam();
  };

  const onTouchSlamUp = (e) => {
    if (slamPointerId !== e.pointerId) return;
    slamPointerId = null;
    el.touchSlamBtn?.classList.remove('pressed');
  };

  const onTouchToggleClick = () => {
    touchOverride = !touchEnabled;
    applyTouchEnabled(touchOverride);
  };

  const onFirstTouchStart = () => {
    if (touchOverride === null && !touchEnabled) {
      applyTouchEnabled(true);
    }
  };

  const onRotateLockClick = () => {
    requestLandscape(true);
  };

  const onEnterDungeon = () => {
    if (el.heroNameInput) {
      const trimmed = el.heroNameInput.value.trim().slice(0, 16);
      currentCustomization.name = trimmed || DEFAULT_CUSTOMIZATION.name;
      el.heroNameInput.value = currentCustomization.name;
    }
    if (isLikelyTouchDevice() || touchEnabled) {
      requestLandscape(false);
    }
    if (typeof cb.onStart === 'function') {
      cb.onStart({ ...currentCustomization });
    }
  };

  const onTestBonk = () => triggerPreviewBonk();
  const onMuteClick = () => {
    if (typeof cb.onToggleMute === 'function') cb.onToggleMute();
  };
  const onPauseClick = () => {
    if (typeof cb.onResume === 'function' && el.pauseModal && !el.pauseModal.classList.contains('hidden')) {
      cb.onResume();
    } else if (typeof cb.onTogglePause === 'function') {
      cb.onTogglePause();
    } else {
      // Fallback: synthesize 'p' keypress so game.js pause handler handles it cleanly
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', code: 'KeyP', bubbles: true }));
    }
  };
  const onResumeClick = () => cb.onResume?.();
  const onRestartClick = () => cb.onRestart?.();
  const onLobbyClick = () => cb.onBackToLobby?.();
  const onClaimChestClick = () => cb.onCloseChestModal?.();
  const onEnterEndlessClick = () => cb.onEnterEndless?.();

  const onKeyDown = (e) => {
    if (e.repeat) return;

    // Level-Up Modal: 1 / 2 / 3
    if (el.levelupModal && !el.levelupModal.classList.contains('hidden')) {
      const idx = e.key === '1' ? 0 : e.key === '2' ? 1 : e.key === '3' ? 2 : -1;
      if (idx >= 0 && currentLevelUpChoices[idx]) {
        e.preventDefault();
        e.stopPropagation();
        cb.onSelectLevelUpChoice?.(currentLevelUpChoices[idx]);
      }
      return;
    }

    // Shrine Modal: 1 / 2 / 3 / 4
    if (el.shrineModal && !el.shrineModal.classList.contains('hidden')) {
      const idx = e.key === '1' ? 0 : e.key === '2' ? 1 : e.key === '3' ? 2 : e.key === '4' ? 3 : -1;
      if (idx >= 0 && currentShrineBuffs[idx]) {
        e.preventDefault();
        e.stopPropagation();
        cb.onSelectShrineBuff?.(currentShrineBuffs[idx].id);
      }
      return;
    }

    // Treasure Chest Modal: Enter / Space
    if (el.chestModal && !el.chestModal.classList.contains('hidden')) {
      if (e.key === 'Enter' || e.key === ' ' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        cb.onCloseChestModal?.();
      }
    }
  };

  // Wire up listeners
  buildLobbyControls();
  syncCustomizationUI();
  applyTouchEnabled(isLikelyTouchDevice());

  el.heroNameInput?.addEventListener('input', onHeroNameInput);
  el.testBonkBtn?.addEventListener('click', onTestBonk);
  el.previewCanvas?.addEventListener('click', onTestBonk);
  el.enterDungeonBtn?.addEventListener('click', onEnterDungeon);
  el.lobbyMuteBtn?.addEventListener('click', onMuteClick);
  el.hudTouchBtn?.addEventListener('click', onTouchToggleClick);
  el.hudMuteBtn?.addEventListener('click', onMuteClick);
  el.hudPauseBtn?.addEventListener('click', onPauseClick);
  el.pauseResumeBtn?.addEventListener('click', onResumeClick);
  el.pauseRestartBtn?.addEventListener('click', onRestartClick);
  el.pauseMuteBtn?.addEventListener('click', onMuteClick);
  el.pauseLobbyBtn?.addEventListener('click', onLobbyClick);
  el.chestClaimBtn?.addEventListener('click', onClaimChestClick);
  el.victoryEndlessBtn?.addEventListener('click', onEnterEndlessClick);
  el.victoryRestartBtn?.addEventListener('click', onRestartClick);
  el.victoryLobbyBtn?.addEventListener('click', onLobbyClick);
  el.gameoverRestartBtn?.addEventListener('click', onRestartClick);
  el.gameoverLobbyBtn?.addEventListener('click', onLobbyClick);
  el.rotateLockBtn?.addEventListener('click', onRotateLockClick);

  el.touchJoystickZone?.addEventListener('pointerdown', onJoyPointerDown);
  el.touchJoystickZone?.addEventListener('pointermove', onJoyPointerMove);
  el.touchJoystickZone?.addEventListener('pointerup', onJoyPointerEnd);
  el.touchJoystickZone?.addEventListener('pointercancel', onJoyPointerEnd);
  el.touchDashBtn?.addEventListener('pointerdown', onTouchDashDown);
  el.touchDashBtn?.addEventListener('click', onTouchDashClick);
  el.touchDashBtn?.addEventListener('pointerup', onTouchDashUp);
  el.touchDashBtn?.addEventListener('pointercancel', onTouchDashUp);
  el.touchSlamBtn?.addEventListener('pointerdown', onTouchSlamDown);
  el.touchSlamBtn?.addEventListener('click', onTouchSlamClick);
  el.touchSlamBtn?.addEventListener('pointerup', onTouchSlamUp);
  el.touchSlamBtn?.addEventListener('pointercancel', onTouchSlamUp);

  window.addEventListener('touchstart', onFirstTouchStart, { passive: true });
  window.addEventListener('keydown', onKeyDown, true);

  function destroy() {
    stopPreviewLoop();
    resetTouchControls();
    if (bannerTimer) {
      clearTimeout(bannerTimer);
      bannerTimer = null;
    }
    el.heroNameInput?.removeEventListener('input', onHeroNameInput);
    el.testBonkBtn?.removeEventListener('click', onTestBonk);
    el.previewCanvas?.removeEventListener('click', onTestBonk);
    el.enterDungeonBtn?.removeEventListener('click', onEnterDungeon);
    el.lobbyMuteBtn?.removeEventListener('click', onMuteClick);
    el.hudTouchBtn?.removeEventListener('click', onTouchToggleClick);
    el.hudMuteBtn?.removeEventListener('click', onMuteClick);
    el.hudPauseBtn?.removeEventListener('click', onPauseClick);
    el.pauseResumeBtn?.removeEventListener('click', onResumeClick);
    el.pauseRestartBtn?.removeEventListener('click', onRestartClick);
    el.pauseMuteBtn?.removeEventListener('click', onMuteClick);
    el.pauseLobbyBtn?.removeEventListener('click', onLobbyClick);
    el.chestClaimBtn?.removeEventListener('click', onClaimChestClick);
    el.victoryEndlessBtn?.removeEventListener('click', onEnterEndlessClick);
    el.victoryRestartBtn?.removeEventListener('click', onRestartClick);
    el.victoryLobbyBtn?.removeEventListener('click', onLobbyClick);
    el.gameoverRestartBtn?.removeEventListener('click', onRestartClick);
    el.gameoverLobbyBtn?.removeEventListener('click', onLobbyClick);
    el.rotateLockBtn?.removeEventListener('click', onRotateLockClick);

    el.touchJoystickZone?.removeEventListener('pointerdown', onJoyPointerDown);
    el.touchJoystickZone?.removeEventListener('pointermove', onJoyPointerMove);
    el.touchJoystickZone?.removeEventListener('pointerup', onJoyPointerEnd);
    el.touchJoystickZone?.removeEventListener('pointercancel', onJoyPointerEnd);
    el.touchDashBtn?.removeEventListener('pointerdown', onTouchDashDown);
    el.touchDashBtn?.removeEventListener('click', onTouchDashClick);
    el.touchDashBtn?.removeEventListener('pointerup', onTouchDashUp);
    el.touchDashBtn?.removeEventListener('pointercancel', onTouchDashUp);
    el.touchSlamBtn?.removeEventListener('pointerdown', onTouchSlamDown);
    el.touchSlamBtn?.removeEventListener('click', onTouchSlamClick);
    el.touchSlamBtn?.removeEventListener('pointerup', onTouchSlamUp);
    el.touchSlamBtn?.removeEventListener('pointercancel', onTouchSlamUp);

    window.removeEventListener('touchstart', onFirstTouchStart);
    window.removeEventListener('keydown', onKeyDown, true);
  }

  return {
    showLobby,
    hideLobby,
    setLobbyPreviewStats,
    updateHUD,
    showLevelUpModal,
    hideLevelUpModal,
    showShrineModal,
    hideShrineModal,
    showChestModal,
    hideChestModal,
    showPauseModal,
    hidePauseModal,
    showVictoryModal,
    hideVictoryModal,
    showGameOverModal,
    hideGameOverModal,
    showBanner,
    updateMuted,
    getTouchMove,
    resetTouchControls,
    requestLandscape,
    destroy
  };
}
