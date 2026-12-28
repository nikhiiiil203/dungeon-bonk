// Retro pixel-art procedural sprites for Dungeon Bonk
// All drawing functions center around (x, y) and preserve Canvas context state.

import { DEFAULT_CUSTOMIZATION, WEAPON_DEFS, getCustomizationColors } from './config.js';

const OUTLINE = '#14101c';
const SHADOW_COLOR = 'rgba(10, 7, 18, 0.44)';

function r(v) {
  return Math.round(v);
}

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(r(x), r(y), r(w), r(h));
}

function drawShadow(ctx, x, y, rx, ry, alpha = 0.44) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = '#0a0712';
  // Chunky pixel-styled oval shadow
  const irx = Math.max(2, r(rx));
  const iry = Math.max(1, r(ry));
  ctx.fillRect(r(x - irx * 0.72), r(y - iry), r(irx * 1.44), r(iry * 2));
  ctx.fillRect(r(x - irx), r(y - iry * 0.6), r(irx * 2), r(iry * 1.2));
  ctx.restore();
}

function drawPixelGrid(ctx, grid, palette, ox, oy, p = 2) {
  for (let row = 0; row < grid.length; row++) {
    const line = grid[row];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === '.' || ch === ' ') continue;
      const color = palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(r(ox + col * p), r(oy + row * p), p, p);
    }
  }
}

function drawOutlinedRect(ctx, x, y, w, h, fill, outline = OUTLINE, border = 2) {
  px(ctx, x - border, y - border, w + border * 2, h + border * 2, outline);
  px(ctx, x, y, w, h, fill);
}

function drawHitFlashOverlay(ctx, x, y, w, h, alpha = 0.85) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#fff9f2';
  ctx.fillRect(r(x), r(y), r(w), r(h));
  ctx.restore();
}

function drawStunStars(ctx, cx, topY, time, spread = 12) {
  for (let i = 0; i < 3; i++) {
    const a = time * 6.5 + (i * Math.PI * 2) / 3;
    const sx = cx + Math.cos(a) * spread;
    const sy = topY + Math.sin(a) * (spread * 0.32);
    // Tiny pixel cross star
    px(ctx, sx - 2, sy - 2, 4, 4, OUTLINE);
    px(ctx, sx - 3, sy - 1, 6, 2, '#ffe066');
    px(ctx, sx - 1, sy - 3, 2, 6, '#ffe066');
    px(ctx, sx - 1, sy - 1, 2, 2, '#ffffff');
  }
}

// ---------------------------------------------------------------------------
// Weapon sprites (used in hero hands & icons)
// ---------------------------------------------------------------------------

function drawHeldWeapon(ctx, weaponId, evolved, time) {
  const def = WEAPON_DEFS[weaponId] || WEAPON_DEFS.bat;
  const mainCol = evolved ? def.evolvedColor : def.color;
  const glowCol = def.evolvedColor;

  if (evolved) {
    ctx.save();
    const pulse = 0.28 + Math.sin(time * 8) * 0.1;
    ctx.globalAlpha = pulse;
    ctx.fillStyle = glowCol;
    ctx.beginPath();
    ctx.arc(14, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  switch (weaponId) {
    case 'sword': {
      // Handle + crossguard + gleaming pixel blade extending right along +X
      px(ctx, -3, -2, 6, 4, OUTLINE);
      px(ctx, -2, -1, 4, 2, '#8c5a36');
      // Guard
      px(ctx, 2, -6, 5, 12, OUTLINE);
      px(ctx, 3, -5, 3, 10, evolved ? '#ffe48a' : '#d9a441');
      // Blade
      px(ctx, 6, -4, 18, 8, OUTLINE);
      px(ctx, 23, -3, 3, 6, OUTLINE);
      px(ctx, 25, -2, 2, 4, OUTLINE);
      px(ctx, 6, -2, 18, 4, mainCol);
      px(ctx, 23, -1, 2, 2, mainCol);
      px(ctx, 7, -2, 15, 2, evolved ? '#e0ffff' : '#eaf6ff');
      // Center fuller line
      px(ctx, 8, 1, 12, 1, evolved ? '#1cb8d4' : '#6f8ea8');
      break;
    }
    case 'flail': {
      // Short handle + iron chain links + spiked ball
      px(ctx, -2, -2, 8, 4, OUTLINE);
      px(ctx, -1, -1, 6, 2, '#8f5a38');
      px(ctx, 6, -1, 4, 2, '#8f98a8');
      px(ctx, 11, -1, 4, 2, '#b7c0d0');
      // Spiked head
      px(ctx, 14, -6, 12, 12, OUTLINE);
      px(ctx, 15, -5, 10, 10, evolved ? '#4a2420' : '#575c6e');
      px(ctx, 16, -4, 6, 6, evolved ? '#ff7c43' : '#969eb3');
      // Spikes
      px(ctx, 19, -9, 2, 3, evolved ? '#ffd166' : '#dfe6f2');
      px(ctx, 19, 6, 2, 3, evolved ? '#ffd166' : '#dfe6f2');
      px(ctx, 26, -1, 3, 2, evolved ? '#ffd166' : '#dfe6f2');
      px(ctx, 17, -3, 2, 2, '#ffffff');
      break;
    }
    case 'hammer': {
      // Thick handle + massive purple/runic hammerhead
      px(ctx, -3, -2, 18, 4, OUTLINE);
      px(ctx, -2, -1, 16, 2, '#6b4730');
      // Head
      px(ctx, 11, -10, 13, 20, OUTLINE);
      px(ctx, 13, -8, 9, 16, mainCol);
      px(ctx, 14, -7, 4, 14, evolved ? '#f0c4ff' : '#a991e6');
      // Metal bands
      px(ctx, 12, -9, 11, 2, '#3d394d');
      px(ctx, 12, 7, 11, 2, '#3d394d');
      // Glowing rune pixel
      px(ctx, 16, -2, 3, 4, evolved ? '#fff2a6' : '#d5baff');
      break;
    }
    case 'staff': {
      // Wooden gnarled staff + glowing floating fire orb
      px(ctx, -4, -2, 22, 4, OUTLINE);
      px(ctx, -3, -1, 20, 2, '#7d4d30');
      px(ctx, 1, -1, 6, 1, '#a66b46');
      // Prongs
      px(ctx, 16, -6, 6, 12, OUTLINE);
      px(ctx, 17, -5, 4, 3, '#d9a441');
      px(ctx, 17, 2, 4, 3, '#d9a441');
      // Orb
      const flicker = Math.sin(time * 12) * 1;
      px(ctx, 20, -5 + flicker * 0.4, 8, 10, OUTLINE);
      px(ctx, 21, -4 + flicker * 0.4, 6, 8, evolved ? '#ffae42' : '#ff5722');
      px(ctx, 22, -3 + flicker * 0.4, 4, 5, evolved ? '#fff5b3' : '#ffd166');
      px(ctx, 23, -2 + flicker * 0.4, 2, 2, '#ffffff');
      break;
    }
    case 'bat':
    default: {
      // Chunky baseball/bonk bat with grip tape & wood grain
      px(ctx, -3, -3, 10, 6, OUTLINE);
      px(ctx, -2, -2, 8, 4, '#2f2b3a'); // tape grip
      px(ctx, 0, -2, 2, 4, '#5a536e');
      // Barrel expanding outward
      px(ctx, 6, -4, 10, 8, OUTLINE);
      px(ctx, 14, -5, 11, 10, OUTLINE);
      px(ctx, 24, -4, 2, 8, OUTLINE);
      px(ctx, 6, -2, 18, 4, mainCol);
      px(ctx, 14, -3, 10, 6, mainCol);
      px(ctx, 12, -3, 11, 2, evolved ? '#ffe89c' : '#f2c185'); // top highlight
      px(ctx, 15, 2, 7, 1, evolved ? '#c95f18' : '#965c29'); // bottom shade
      // Metal bonk studs on evolved or tip band
      px(ctx, 21, -3, 2, 6, evolved ? '#fff6bd' : '#c95542');
      if (evolved) {
        px(ctx, 18, -6, 2, 2, '#fff6bd');
        px(ctx, 18, 4, 2, 2, '#fff6bd');
      }
      break;
    }
  }
}

export function drawWeaponIcon(ctx, weaponId, x, y, scale = 1, evolved = false) {
  ctx.save();
  ctx.translate(r(x), r(y));
  ctx.scale(scale, scale);
  ctx.rotate(-Math.PI * 0.25);
  ctx.translate(-11, 0);
  drawHeldWeapon(ctx, weaponId, evolved, 0);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Hero sprite
// ---------------------------------------------------------------------------

function drawHeroHat(ctx, hatId, outfit, time, moving) {
  const sway = Math.sin(time * (moving ? 14 : 4)) * (moving ? 2 : 1);
  switch (hatId) {
    case 'wizard': {
      // Wide brim + tall crooked pointed hat + star band
      px(ctx, -14, -14, 28, 5, OUTLINE);
      px(ctx, -12, -13, 24, 3, '#432d73');
      px(ctx, -10, -13, 18, 1, '#684ba8');
      // Band
      px(ctx, -9, -17, 18, 4, OUTLINE);
      px(ctx, -8, -16, 16, 2, '#f0b85a');
      px(ctx, -1, -17, 3, 4, '#fff2a6'); // star buckle
      // Cone
      px(ctx, -9, -22, 17, 6, OUTLINE);
      px(ctx, -8, -21, 15, 5, '#4c3282');
      px(ctx, -7, -27, 12, 6, OUTLINE);
      px(ctx, -6, -26, 10, 5, '#4c3282');
      px(ctx, -8, -31, 9, 5, OUTLINE);
      px(ctx, -7, -30, 7, 4, '#5e409e');
      px(ctx, -11, -33 + sway * 0.4, 5, 4, OUTLINE);
      px(ctx, -10, -32 + sway * 0.4, 3, 2, '#7d5cc4');
      // Tiny twinkling gold star on cone
      px(ctx, 2, -23, 2, 2, '#ffe066');
      break;
    }
    case 'bandana': {
      // Headband + lively tied ribbon tails behind head
      px(ctx, -10, -18, 20, 6, OUTLINE);
      px(ctx, -9, -17, 18, 4, outfit.primary);
      px(ctx, -9, -17, 18, 1, outfit.accent);
      // Knot
      px(ctx, -12, -16, 4, 4, OUTLINE);
      px(ctx, -11, -15, 2, 2, outfit.secondary);
      // Ribbon tails fluttering left (behind facing right)
      px(ctx, -17, -16 + sway * 0.5, 6, 3, OUTLINE);
      px(ctx, -16, -15 + sway * 0.5, 4, 1, outfit.primary);
      px(ctx, -19, -12 + sway * 0.9, 8, 3, OUTLINE);
      px(ctx, -18, -11 + sway * 0.9, 6, 1, outfit.accent);
      // Hair tuft poking out above bandana
      px(ctx, -6, -22, 12, 5, OUTLINE);
      px(ctx, -5, -21, 10, 3, '#6e452e');
      px(ctx, -2, -22, 5, 2, '#996444');
      break;
    }
    case 'crown': {
      // Hair cap under crown + golden 3-point royal crown with gems
      px(ctx, -9, -18, 18, 4, OUTLINE);
      px(ctx, -8, -17, 16, 3, '#543528');
      // Crown base
      px(ctx, -10, -23, 20, 7, OUTLINE);
      // Three points
      px(ctx, -10, -28, 5, 6, OUTLINE);
      px(ctx, -2, -30, 5, 8, OUTLINE);
      px(ctx, 5, -28, 5, 6, OUTLINE);
      // Gold fill
      px(ctx, -9, -22, 18, 5, '#f0b83a');
      px(ctx, -9, -27, 3, 5, '#ffd45c');
      px(ctx, -1, -29, 3, 7, '#ffe17d');
      px(ctx, 6, -27, 3, 5, '#ffd45c');
      px(ctx, -9, -18, 18, 1, '#a87018');
      // Gems
      px(ctx, -1, -21, 3, 3, '#e84545');
      px(ctx, -7, -21, 2, 2, '#4be3ff');
      px(ctx, 6, -21, 2, 2, '#4dff91');
      break;
    }
    case 'spikes': {
      // Charming retro spiky hero hair
      px(ctx, -11, -20, 22, 6, OUTLINE);
      px(ctx, -13, -23, 8, 6, OUTLINE);
      px(ctx, -7, -28, 8, 9, OUTLINE);
      px(ctx, 1, -29, 7, 10, OUTLINE);
      px(ctx, 6, -25, 8, 8, OUTLINE);
      // Fill base
      px(ctx, -10, -19, 20, 5, '#c9722c');
      px(ctx, -12, -22, 6, 4, '#c9722c');
      px(ctx, -6, -27, 6, 8, '#e3903d');
      px(ctx, 2, -28, 5, 9, '#e3903d');
      px(ctx, 7, -24, 6, 6, '#e3903d');
      // Bright sun-tipped highlights
      px(ctx, -5, -26, 3, 2, '#ffe082');
      px(ctx, 3, -27, 3, 2, '#ffe082');
      px(ctx, 9, -23, 3, 2, '#ffe082');
      px(ctx, -11, -21, 3, 2, '#f5b556');
      break;
    }
    case 'hood': {
      // Shadowed rogue hood wrapping head with point at back
      px(ctx, -12, -21, 23, 14, OUTLINE);
      px(ctx, -15, -18, 6, 9, OUTLINE);
      px(ctx, -11, -20, 21, 12, outfit.secondary);
      px(ctx, -14, -17, 5, 7, outfit.secondary);
      // Rim highlight
      px(ctx, -9, -20, 17, 2, outfit.primary);
      px(ctx, 7, -18, 3, 8, outfit.primary);
      // Inner hood shadow recess
      px(ctx, -4, -14, 12, 8, '#1a1426');
      break;
    }
    case 'helm':
    default: {
      // Classic knight helm with visor slit, steel sheen & bouncy plume!
      // Plume on top
      px(ctx, -11, -29 + sway * 0.3, 10, 6, OUTLINE);
      px(ctx, -14, -27 + sway * 0.6, 8, 5, OUTLINE);
      px(ctx, -10, -28 + sway * 0.3, 8, 4, outfit.primary);
      px(ctx, -13, -26 + sway * 0.6, 6, 3, outfit.primary);
      px(ctx, -9, -28 + sway * 0.3, 5, 2, outfit.accent);
      // Dome
      px(ctx, -10, -23, 21, 12, OUTLINE);
      px(ctx, -9, -22, 19, 10, '#8f9cb0');
      px(ctx, -8, -21, 16, 3, '#c8d6e8'); // top shine
      px(ctx, -6, -21, 6, 2, '#ffffff');
      // Center crest
      px(ctx, 0, -23, 4, 11, '#b5c4d6');
      px(ctx, 1, -23, 2, 11, outfit.accent);
      // Visor opening
      px(ctx, -2, -13, 12, 4, OUTLINE);
      px(ctx, -1, -12, 10, 2, '#221d2e');
      // Subtle eye glints inside visor
      px(ctx, 2, -12, 2, 2, '#ffe89c');
      px(ctx, 6, -12, 2, 2, '#ffe89c');
      break;
    }
  }
}

export function drawHero(ctx, x, y, opts = {}) {
  const {
    customization = DEFAULT_CUSTOMIZATION,
    aimAngle = 0,
    time = 0,
    walkPhase = 0,
    hitFlash = false,
    dashing = false,
    jumpZ = 0,
    swingAnim = 0,
    weaponId = customization.starter || 'bat',
    evolved = false,
    scale = 1,
    shieldFlash = false
  } = opts;

  const { outfit, skin, cape } = getCustomizationColors(customization);
  const facingLeft = Math.cos(aimAngle) < 0;
  const moving = walkPhase > 0.01;
  const walkSin = moving ? Math.sin(walkPhase) : 0;
  const bob = moving ? Math.abs(Math.sin(walkPhase)) * -3 : Math.sin(time * 3.5) * 1.2;

  ctx.save();
  ctx.translate(r(x), r(y));

  // Ground contact shadow (stays on ground as hero jumps!)
  const jumpFactor = Math.max(0.32, 1 - jumpZ / 110);
  drawShadow(ctx, 0, 8, 13 * scale * jumpFactor, 5 * scale * jumpFactor, 0.45 * jumpFactor);

  // Move body up by jumpZ & scale
  ctx.translate(0, -r(jumpZ));
  ctx.scale(scale, scale);

  // Dash glow aura
  if (dashing) {
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = cape.trail;
    ctx.fillRect(-16, -24, 32, 30);
    ctx.restore();
  }

  // Optional shield/invuln ring flash
  if (shieldFlash) {
    ctx.save();
    ctx.strokeStyle = '#9ef7ff';
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.65 + Math.sin(time * 24) * 0.25;
    ctx.beginPath();
    ctx.arc(0, -8, 19, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  if (facingLeft) ctx.scale(-1, 1);

  // Slight dash forward lean or airborne stretch
  if (dashing) {
    ctx.rotate(0.18);
    ctx.scale(1.12, 0.92);
  } else if (jumpZ > 6) {
    ctx.scale(0.94, 1.08);
  } else if (moving) {
    ctx.rotate(walkSin * 0.06);
  }

  // Animated swaying cape behind torso
  const capeSway = Math.sin(time * (dashing ? 22 : moving ? 13 : 4.2)) * (dashing ? 5 : moving ? 3.5 : 2);
  px(ctx, -14 - (dashing ? 4 : 0), -10 + bob, 11, 16, OUTLINE);
  px(ctx, -16 - (dashing ? 6 : 0), -4 + bob + capeSway * 0.4, 8, 11, OUTLINE);
  px(ctx, -13 - (dashing ? 4 : 0), -9 + bob, 9, 14, cape.color);
  px(ctx, -15 - (dashing ? 6 : 0), -3 + bob + capeSway * 0.4, 6, 9, cape.color);
  px(ctx, -15 - (dashing ? 6 : 0), 4 + bob + capeSway * 0.4, 6, 2, cape.trail);
  px(ctx, -13 - (dashing ? 4 : 0), -9 + bob, 2, 12, cape.trail);

  // Legs / boots with walk bob
  const leftLegY = (walkSin * 3.2) + (jumpZ > 4 ? -2 : 0);
  const rightLegY = (-walkSin * 3.2) + (jumpZ > 4 ? 1 : 0);
  // Left leg
  drawOutlinedRect(ctx, -6, 1 + leftLegY, 5, 6, '#362e3d', OUTLINE, 1.5);
  px(ctx, -6, 5 + leftLegY, 6, 2, '#5c4b42');
  // Right leg
  drawOutlinedRect(ctx, 2, 1 + rightLegY, 5, 6, '#362e3d', OUTLINE, 1.5);
  px(ctx, 2, 5 + rightLegY, 6, 2, '#5c4b42');

  // Torso / armor
  px(ctx, -8, -10 + bob, 16, 13, OUTLINE);
  px(ctx, -7, -9 + bob, 14, 11, outfit.primary);
  // Shaded lower tunic
  px(ctx, -7, -2 + bob, 14, 4, outfit.secondary);
  // Belt + buckle
  px(ctx, -7, -3 + bob, 14, 2, '#2d2430');
  px(ctx, -1, -3 + bob, 3, 2, outfit.accent);
  // Chest emblem / collar highlight
  px(ctx, -5, -8 + bob, 10, 2, outfit.accent);
  px(ctx, -2, -6 + bob, 4, 2, outfit.accent);
  // Shoulder pauldron
  px(ctx, -9, -10 + bob, 5, 5, OUTLINE);
  px(ctx, -8, -9 + bob, 3, 3, outfit.accent);

  // Head
  px(ctx, -8, -20 + bob, 16, 12, OUTLINE);
  px(ctx, -7, -19 + bob, 14, 10, skin.color);
  // Chin / cheek shade
  px(ctx, -7, -11 + bob, 14, 2, skin.shade);
  px(ctx, -7, -19 + bob, 2, 9, skin.shade);

  // Expressive eyes (skipped if helm covers them — helm draws its own eye glints)
  if (customization.hat !== 'helm') {
    const eyeY = -14 + bob;
    if (customization.hat === 'hood') {
      // Glowing eyes in deep hood shadow
      px(ctx, -4, -17 + bob, 11, 8, '#1a1426');
      px(ctx, -1, eyeY, 2, 3, '#ffe066');
      px(ctx, 4, eyeY, 2, 3, '#ffe066');
    } else {
      px(ctx, 0, eyeY, 2, 3, '#1a1426');
      px(ctx, 5, eyeY, 2, 3, '#1a1426');
      // Tiny cute eye highlight
      px(ctx, 0, eyeY, 1, 1, '#ffffff');
      px(ctx, 5, eyeY, 1, 1, '#ffffff');
      // Cheek blush on fair/warm/tan/deep
      if (customization.skin !== 'goblin' && customization.skin !== 'ghost') {
        px(ctx, -2, eyeY + 3, 2, 1, '#e88b82');
        px(ctx, 6, eyeY + 3, 2, 1, '#e88b82');
      }
    }
  }

  // Hat layer
  ctx.save();
  ctx.translate(0, bob);
  drawHeroHat(ctx, customization.hat, outfit, time, moving || dashing);
  ctx.restore();

  // Hit flash silhouette over hero body
  if (hitFlash) {
    drawHitFlashOverlay(ctx, -10, -24 + bob, 20, 32, 0.78);
  }

  ctx.restore(); // undo facing flip

  // Weapon arm & held/swinging weapon (oriented in world aimAngle space)
  let localAim = aimAngle;
  let activeWeaponId = weaponId;
  if (swingAnim && typeof swingAnim === 'object') {
    activeWeaponId = swingAnim.weaponId || weaponId;
    const prog = Math.max(0, Math.min(1, swingAnim.progress || 0));
    const dir = swingAnim.dir || 1;
    // Snappy ease-out swing arc
    const eased = 1 - Math.pow(1 - prog, 3);
    if (activeWeaponId === 'hammer') {
      // Overhead bonk lunge
      localAim = aimAngle + dir * (1.2 - eased * 2.1);
    } else if (activeWeaponId === 'bat' || activeWeaponId === 'sword') {
      localAim = aimAngle + dir * (-1.35 + eased * 2.7);
    } else {
      localAim = aimAngle + Math.sin(prog * Math.PI) * 0.35 * dir;
    }
  }

  ctx.save();
  ctx.translate(0, -4 + bob);
  ctx.rotate(localAim);
  ctx.translate(7, 0);
  // Hand pixel
  px(ctx, -2, -2, 5, 5, OUTLINE);
  px(ctx, -1, -1, 3, 3, skin.color);
  drawHeldWeapon(ctx, activeWeaponId, evolved, time);
  ctx.restore();

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Enemy sprites (all 9 types)
// ---------------------------------------------------------------------------

function drawZombie(ctx, time, speedScale = 1) {
  const wob = Math.sin(time * 7 * speedScale);
  const bob = Math.abs(wob) * -2;
  ctx.rotate(wob * 0.09);

  // Legs
  px(ctx, -6, 3 + wob * 2, 5, 6, OUTLINE);
  px(ctx, -5, 4 + wob * 2, 3, 4, '#3e4236');
  px(ctx, 2, 3 - wob * 2, 5, 6, OUTLINE);
  px(ctx, 3, 4 - wob * 2, 3, 4, '#3e4236');

  // Torn tunic torso
  px(ctx, -8, -8 + bob, 16, 12, OUTLINE);
  px(ctx, -7, -7 + bob, 14, 10, '#5a5046');
  px(ctx, -7, -2 + bob, 14, 5, '#413931');
  px(ctx, -3, -7 + bob, 6, 4, '#6fa154'); // exposed mossy chest
  px(ctx, 2, 0 + bob, 4, 2, '#302922'); // tear

  // Outstretched zombie arms
  px(ctx, 5, -7 + bob, 10, 5, OUTLINE);
  px(ctx, 6, -6 + bob, 8, 3, '#6fa154');
  px(ctx, 4, -2 + bob, 9, 4, OUTLINE);
  px(ctx, 5, -1 + bob, 7, 2, '#547d3d');

  // Head
  px(ctx, -8, -19 + bob, 16, 12, OUTLINE);
  px(ctx, -7, -18 + bob, 14, 10, '#78ab59');
  px(ctx, -7, -11 + bob, 14, 3, '#527a3b');
  px(ctx, -6, -18 + bob, 5, 2, '#9ed17b'); // forehead highlight
  // Eyes
  px(ctx, 0, -14 + bob, 3, 3, '#1a1426');
  px(ctx, 5, -14 + bob, 2, 3, '#1a1426');
  px(ctx, 1, -13 + bob, 1, 1, '#ffcf5c');
  px(ctx, 5, -13 + bob, 1, 1, '#ffcf5c');
  // Crooked mouth
  px(ctx, 1, -10 + bob, 5, 2, '#2d3b22');
}

function drawSprinter(ctx, time) {
  const wob = Math.sin(time * 16);
  const bob = Math.abs(wob) * -2.5;
  // Speed lines behind sprinter
  ctx.save();
  ctx.globalAlpha = 0.55;
  px(ctx, -20, -12, 8, 2, '#b9f56e');
  px(ctx, -23, -5, 10, 2, '#b9f56e');
  px(ctx, -18, 2, 6, 2, '#8ed642');
  ctx.restore();

  ctx.rotate(0.24 + wob * 0.08); // hunched aggressive lean

  // Fast legs
  px(ctx, -7, 2 + wob * 4, 4, 6, OUTLINE);
  px(ctx, -6, 3 + wob * 4, 2, 4, '#474f3b');
  px(ctx, 2, 2 - wob * 4, 4, 6, OUTLINE);
  px(ctx, 3, 3 - wob * 4, 2, 4, '#474f3b');

  // Lean body
  px(ctx, -6, -8 + bob, 12, 11, OUTLINE);
  px(ctx, -5, -7 + bob, 10, 9, '#5e5259');
  px(ctx, -2, -7 + bob, 6, 4, '#a4d65e');

  // Reaching claws
  px(ctx, 4, -7 + bob, 10, 4, OUTLINE);
  px(ctx, 5, -6 + bob, 8, 2, '#b4e868');

  // Head
  px(ctx, -6, -18 + bob, 14, 11, OUTLINE);
  px(ctx, -5, -17 + bob, 12, 9, '#a4d65e');
  px(ctx, -5, -11 + bob, 12, 3, '#6d9936');
  // Glowing red eyes
  px(ctx, 1, -14 + bob, 3, 3, '#ff3344');
  px(ctx, 5, -14 + bob, 2, 3, '#ff3344');
  px(ctx, 2, -13 + bob, 1, 1, '#ffe0e0');
}

function drawSlime(ctx, time, mini = false) {
  const s = mini ? 0.65 : 1.0;
  ctx.scale(s, s);
  const pulse = Math.sin(time * (mini ? 10 : 6.5));
  const sx = 1 + pulse * 0.12;
  const sy = 1 - pulse * 0.12;
  ctx.translate(0, 6);
  ctx.scale(sx, sy);
  ctx.translate(0, -6);

  const mainCol = mini ? '#6df28a' : '#32c97a';
  const darkCol = mini ? '#2ea852' : '#1b8553';
  const hiCol = mini ? '#d8ffe0' : '#a8ffd0';

  // Outer silhouette dome
  px(ctx, -16, -6, 32, 14, OUTLINE);
  px(ctx, -14, -12, 28, 8, OUTLINE);
  px(ctx, -10, -16, 20, 6, OUTLINE);
  // Inner jelly fill
  px(ctx, -14, -5, 28, 11, mainCol);
  px(ctx, -12, -10, 24, 6, mainCol);
  px(ctx, -8, -14, 16, 5, mainCol);
  // Translucent lower shade
  px(ctx, -14, 2, 28, 4, darkCol);
  // Glossy specular shine
  px(ctx, -9, -12, 7, 3, hiCol);
  px(ctx, -11, -9, 3, 4, hiCol);
  // Inner floating bubbles
  const bOff = Math.sin(time * 4) * 1.5;
  px(ctx, -6, -1 + bOff, 3, 3, hiCol);
  px(ctx, 8, -4 - bOff, 2, 2, hiCol);
  // Cute angry eyes
  px(ctx, -3, -4, 4, 4, '#14101c');
  px(ctx, 5, -4, 4, 4, '#14101c');
  px(ctx, -2, -3, 2, 1, '#fff8c4');
  px(ctx, 6, -3, 2, 1, '#fff8c4');
}

function drawOgre(ctx, time, telegraph = 0) {
  const wob = Math.sin(time * 5.2);
  const bob = Math.abs(wob) * -2.5;
  const angry = telegraph > 0;

  // Heavy legs
  px(ctx, -12, 5 + wob * 2, 8, 9, OUTLINE);
  px(ctx, -11, 6 + wob * 2, 6, 7, '#4f463d');
  px(ctx, 4, 5 - wob * 2, 8, 9, OUTLINE);
  px(ctx, 5, 6 - wob * 2, 6, 7, '#4f463d');

  // Massive muscular torso
  px(ctx, -17, -15 + bob, 34, 22, OUTLINE);
  px(ctx, -15, -13 + bob, 30, 18, angry ? '#b85249' : '#7f9162');
  px(ctx, -15, -2 + bob, 30, 7, '#55473c'); // loincloth/belt
  px(ctx, -4, -2 + bob, 8, 5, '#b8a26d'); // skull belt buckle
  // Spiked pauldrons
  px(ctx, -20, -17 + bob, 10, 10, OUTLINE);
  px(ctx, -19, -16 + bob, 8, 8, '#5a5f70');
  px(ctx, -17, -21 + bob, 3, 4, '#dfe6f2'); // spike
  px(ctx, 10, -17 + bob, 10, 10, OUTLINE);
  px(ctx, 11, -16 + bob, 8, 8, '#5a5f70');
  px(ctx, 14, -21 + bob, 3, 4, '#dfe6f2');

  // Spiked club on right arm
  ctx.save();
  ctx.translate(15, -6 + bob);
  ctx.rotate(angry ? -0.9 : 0.35 + wob * 0.15);
  px(ctx, -2, -22, 6, 24, OUTLINE);
  px(ctx, -4, -26, 10, 16, OUTLINE);
  px(ctx, -1, -20, 4, 20, '#6e4526');
  px(ctx, -3, -24, 8, 12, '#8f5a32');
  px(ctx, 5, -22, 3, 2, '#dfe6f2');
  px(ctx, -6, -18, 3, 2, '#dfe6f2');
  ctx.restore();

  // Head + curved horns
  px(ctx, -11, -28 + bob, 22, 15, OUTLINE);
  px(ctx, -10, -27 + bob, 20, 13, angry ? '#cf5c50' : '#8d9e6b');
  px(ctx, -10, -17 + bob, 20, 3, angry ? '#8f3028' : '#5e6b46');
  // Horns
  px(ctx, -14, -31 + bob, 5, 7, OUTLINE);
  px(ctx, -13, -30 + bob, 3, 5, '#e8dcc0');
  px(ctx, 9, -31 + bob, 5, 7, OUTLINE);
  px(ctx, 10, -30 + bob, 3, 5, '#e8dcc0');
  // Angry brow & glowing eyes
  px(ctx, -6, -24 + bob, 14, 3, '#3b3328');
  px(ctx, -4, -21 + bob, 4, 3, angry ? '#fff066' : '#ff4d4d');
  px(ctx, 4, -21 + bob, 4, 3, angry ? '#fff066' : '#ff4d4d');
  // Tusks
  px(ctx, -5, -16 + bob, 2, 4, '#f5ebd6');
  px(ctx, 5, -16 + bob, 2, 4, '#f5ebd6');
}

function drawWitch(ctx, time, telegraph = 0) {
  const hover = Math.sin(time * 5.2) * 2.5;
  ctx.translate(0, hover);

  // Ragged robe
  px(ctx, -11, -8, 22, 18, OUTLINE);
  px(ctx, -13, 6, 26, 6, OUTLINE);
  px(ctx, -10, -7, 20, 16, '#43285e');
  px(ctx, -12, 7, 24, 4, '#311b47');
  px(ctx, -3, -7, 6, 17, '#643a8a'); // center sash
  px(ctx, -10, 9, 4, 2, '#1f1030'); // tattered hem
  px(ctx, 2, 9, 4, 2, '#1f1030');

  // Pale face
  px(ctx, -7, -18, 14, 11, OUTLINE);
  px(ctx, -6, -17, 12, 9, '#b8a9c9');
  // Glowing emerald eyes
  px(ctx, -2, -13, 3, 3, '#4dff91');
  px(ctx, 3, -13, 3, 3, '#4dff91');
  px(ctx, -1, -12, 1, 1, '#e8fff0');
  px(ctx, 4, -12, 1, 1, '#e8fff0');

  // Crooked pointed witch hat
  px(ctx, -14, -20, 28, 5, OUTLINE);
  px(ctx, -12, -19, 24, 3, '#331d4a');
  px(ctx, -9, -24, 18, 5, OUTLINE);
  px(ctx, -8, -23, 16, 3, '#4eff8a'); // bright green band
  px(ctx, -8, -30, 14, 7, OUTLINE);
  px(ctx, -7, -29, 12, 5, '#3b2157');
  px(ctx, -10, -35, 10, 6, OUTLINE);
  px(ctx, -9, -34, 8, 4, '#502e75');
  px(ctx, -14, -37, 6, 4, OUTLINE);
  px(ctx, -13, -36, 4, 2, '#693d99');

  // Bobbing hex staff
  const orbPulse = 1 + Math.sin(time * (telegraph > 0 ? 22 : 9)) * 0.25;
  px(ctx, 11, -22, 4, 32, OUTLINE);
  px(ctx, 12, -21, 2, 30, '#5e3c28');
  // Orb glow
  ctx.save();
  ctx.globalAlpha = telegraph > 0 ? 0.65 : 0.35;
  ctx.fillStyle = telegraph > 0 ? '#ff6bff' : '#4dff91';
  ctx.beginPath();
  ctx.arc(13, -24, 7 * orbPulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  px(ctx, 9, -28, 8, 8, OUTLINE);
  px(ctx, 10, -27, 6, 6, telegraph > 0 ? '#ff6bff' : '#4dff91');
  px(ctx, 11, -26, 3, 3, '#ffffff');
}

function drawGiantBrute(ctx, time, telegraph = 0) {
  const wob = Math.sin(time * 4.2);
  const bob = Math.abs(wob) * -3;
  const angry = telegraph > 0;

  // Ground slam aura ring
  ctx.save();
  ctx.strokeStyle = angry ? '#ff4d4d' : '#7ae85d';
  ctx.globalAlpha = angry ? 0.65 : 0.28 + Math.sin(time * 5) * 0.1;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, 12, 36 + Math.sin(time * 6) * 3, 14, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Huge boots
  px(ctx, -20, 8 + wob * 3, 14, 14, OUTLINE);
  px(ctx, -18, 10 + wob * 3, 10, 10, '#3a343d');
  px(ctx, 6, 8 - wob * 3, 14, 14, OUTLINE);
  px(ctx, 8, 10 - wob * 3, 10, 10, '#3a343d');

  // Colossal stitched torso
  px(ctx, -28, -26 + bob, 56, 38, OUTLINE);
  px(ctx, -26, -24 + bob, 52, 34, angry ? '#a84747' : '#537a5b');
  px(ctx, -26, -2 + bob, 52, 12, '#3d332d'); // ragged loincloth
  // Stitches across chest
  px(ctx, -10, -18 + bob, 20, 2, '#1f2920');
  for (let i = -8; i <= 8; i += 4) {
    px(ctx, i, -20 + bob, 2, 6, '#1f2920');
  }
  // Iron chain draped across torso
  px(ctx, -20, -22 + bob, 6, 6, '#9098ab');
  px(ctx, -13, -15 + bob, 6, 6, '#b0b8cc');
  px(ctx, -6, -8 + bob, 6, 6, '#9098ab');
  // Spiked iron shoulder plates
  px(ctx, -34, -28 + bob, 14, 16, OUTLINE);
  px(ctx, -32, -26 + bob, 10, 12, '#575d6e');
  px(ctx, -30, -35 + bob, 4, 8, '#dfe6f2');
  px(ctx, 20, -28 + bob, 14, 16, OUTLINE);
  px(ctx, 22, -26 + bob, 10, 12, '#575d6e');
  px(ctx, 26, -35 + bob, 4, 8, '#dfe6f2');

  // Head
  px(ctx, -16, -42 + bob, 32, 20, OUTLINE);
  px(ctx, -14, -40 + bob, 28, 16, angry ? '#cf5b5b' : '#6f9c73');
  px(ctx, -14, -28 + bob, 28, 4, '#435e46');
  // Glowing fierce eyes
  px(ctx, -6, -35 + bob, 6, 4, '#14101c');
  px(ctx, 4, -35 + bob, 6, 4, '#14101c');
  px(ctx, -4, -34 + bob, 4, 2, angry ? '#fff59d' : '#ffae42');
  px(ctx, 6, -34 + bob, 4, 2, angry ? '#fff59d' : '#ffae42');
  // Iron jaw plate
  px(ctx, -10, -27 + bob, 20, 5, '#4b5061');
  px(ctx, -6, -26 + bob, 3, 3, '#dfe6f2');
  px(ctx, 3, -26 + bob, 3, 3, '#dfe6f2');
}

function drawElderWitch(ctx, time, telegraph = 0) {
  const hover = Math.sin(time * 4.5) * 4;
  ctx.translate(0, hover);

  // Swirling hex sparkles ring
  for (let i = 0; i < 6; i++) {
    const a = time * 2.5 + (i * Math.PI * 2) / 6;
    const sx = Math.cos(a) * 32;
    const sy = Math.sin(a) * 14 + 4;
    px(ctx, sx - 2, sy - 2, 4, 4, i % 2 === 0 ? '#ff6bff' : '#ffe066');
  }

  // Grand fluttering crimson-violet cape
  const cSway = Math.sin(time * 7) * 4;
  px(ctx, -28, -14, 56, 32, OUTLINE);
  px(ctx, -26, -12, 52, 28, '#57193c');
  px(ctx, -24 + cSway * 0.4, 8, 48, 10, '#78214e');
  // Tattered inner robe
  px(ctx, -18, -14, 36, 30, OUTLINE);
  px(ctx, -16, -12, 32, 26, '#36194f');
  px(ctx, -6, -12, 12, 26, '#9c2d68');
  px(ctx, -2, -12, 4, 26, '#f0b85a');

  // Pale archwitch head
  px(ctx, -12, -30, 24, 18, OUTLINE);
  px(ctx, -10, -28, 20, 14, '#d1bed9');
  // Glowing magenta eyes
  px(ctx, -4, -22, 4, 4, '#ff45d4');
  px(ctx, 4, -22, 4, 4, '#ff45d4');
  px(ctx, -3, -21, 2, 2, '#fff5ff');
  px(ctx, 5, -21, 2, 2, '#fff5ff');

  // Horned crimson-purple crown hat
  px(ctx, -26, -34, 52, 8, OUTLINE);
  px(ctx, -24, -32, 48, 4, '#451536');
  px(ctx, -16, -42, 32, 9, OUTLINE);
  px(ctx, -14, -40, 28, 5, '#f0b85a'); // gold band
  px(ctx, -12, -56, 24, 15, OUTLINE);
  px(ctx, -10, -54, 20, 13, '#611c48');
  px(ctx, -6, -64, 12, 10, OUTLINE);
  px(ctx, -4, -62, 8, 8, '#872761');
  // Hat horns
  px(ctx, -20, -48, 6, 14, OUTLINE);
  px(ctx, -18, -46, 4, 10, '#ffe082');
  px(ctx, 14, -48, 6, 14, OUTLINE);
  px(ctx, 16, -46, 4, 10, '#ffe082');

  // Floating runic orb near hand
  const ox = 28 + Math.cos(time * 4) * 3;
  const oy = -12 + Math.sin(time * 6) * 4;
  ctx.save();
  ctx.globalAlpha = telegraph > 0 ? 0.65 : 0.35;
  ctx.fillStyle = telegraph > 0 ? '#ffe066' : '#ff45d4';
  ctx.beginPath();
  ctx.arc(ox, oy, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  px(ctx, ox - 7, oy - 7, 14, 14, OUTLINE);
  px(ctx, ox - 5, oy - 5, 10, 10, '#ff45d4');
  px(ctx, ox - 3, oy - 3, 6, 6, '#ffe082');
  px(ctx, ox - 1, oy - 1, 2, 2, '#ffffff');
}

function drawWarden(ctx, time, telegraph = 0) {
  const wob = Math.sin(time * 3.8);
  const bob = Math.abs(wob) * -3;
  const angry = telegraph > 0;

  // Dark-fire pulsing aura
  ctx.save();
  const auraR = 44 + Math.sin(time * 7) * 4;
  ctx.strokeStyle = angry ? '#ffea80' : '#ff5a26';
  ctx.globalAlpha = angry ? 0.8 : 0.4;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(0, 16, auraR, 18, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ff3d00';
  ctx.globalAlpha = 0.14;
  ctx.fill();
  ctx.restore();

  // Ember tattered cape behind armor
  const cSway = Math.sin(time * 6) * 4;
  px(ctx, -30, -28 + bob, 60, 48, OUTLINE);
  px(ctx, -28, -26 + bob, 56, 44, '#36131c');
  px(ctx, -26 + cSway * 0.4, 10 + bob, 52, 8, '#ff5a26');

  // Heavy obsidian greaves
  px(ctx, -20, 8 + wob * 3, 14, 16, OUTLINE);
  px(ctx, -18, 10 + wob * 3, 10, 12, '#2d2a38');
  px(ctx, -16, 12 + wob * 3, 4, 8, '#534d69');
  px(ctx, 6, 8 - wob * 3, 14, 16, OUTLINE);
  px(ctx, 8, 10 - wob * 3, 10, 12, '#2d2a38');
  px(ctx, 10, 12 - wob * 3, 4, 8, '#534d69');

  // Massive obsidian breastplate
  px(ctx, -28, -30 + bob, 56, 40, OUTLINE);
  px(ctx, -26, -28 + bob, 52, 36, '#262330');
  px(ctx, -24, -26 + bob, 48, 8, '#464159');
  // Glowing furnace core rune in chest
  px(ctx, -8, -16 + bob, 16, 14, OUTLINE);
  px(ctx, -6, -14 + bob, 12, 10, angry ? '#fff2a6' : '#ff5a26');
  px(ctx, -4, -12 + bob, 8, 6, '#ffe066');
  // Towering pauldrons with orange fire trim
  px(ctx, -38, -34 + bob, 18, 20, OUTLINE);
  px(ctx, -36, -32 + bob, 14, 16, '#3b364a');
  px(ctx, -34, -34 + bob, 10, 3, '#ff7034');
  px(ctx, 20, -34 + bob, 18, 20, OUTLINE);
  px(ctx, 22, -32 + bob, 14, 16, '#3b364a');
  px(ctx, 24, -34 + bob, 10, 3, '#ff7034');

  // Towering runic greatsword held on right
  ctx.save();
  ctx.translate(30, -10 + bob);
  ctx.rotate(angry ? -0.55 : 0.25 + wob * 0.08);
  px(ctx, -6, -54, 12, 62, OUTLINE);
  px(ctx, -4, -52, 8, 56, '#3d394d');
  px(ctx, -2, -48, 4, 48, angry ? '#fff2a6' : '#ff7034'); // glowing runic edge
  px(ctx, -12, 0, 24, 6, OUTLINE);
  px(ctx, -10, 1, 20, 4, '#f0b85a');
  ctx.restore();

  // Helmet & flaming visor
  px(ctx, -16, -48 + bob, 32, 20, OUTLINE);
  px(ctx, -14, -46 + bob, 28, 16, '#2f2b3d');
  px(ctx, -12, -44 + bob, 24, 4, '#544e6b');
  // Flaming orange visor slit
  px(ctx, -11, -39 + bob, 22, 6, OUTLINE);
  px(ctx, -10, -38 + bob, 20, 4, '#ff5a26');
  px(ctx, -7, -37 + bob, 14, 2, '#ffe066');
  // Spiked obsidian crown
  px(ctx, -16, -56 + bob, 6, 10, OUTLINE);
  px(ctx, -3, -62 + bob, 6, 16, OUTLINE);
  px(ctx, 10, -56 + bob, 6, 10, OUTLINE);
  px(ctx, -14, -54 + bob, 3, 8, '#ff7034');
  px(ctx, -1, -60 + bob, 3, 14, '#ffae42');
  px(ctx, 11, -54 + bob, 3, 8, '#ff7034');
}

export function drawEnemy(ctx, enemy, time = 0) {
  if (!enemy) return;
  const x = enemy.x || 0;
  const y = enemy.y || 0;
  const rad = enemy.radius || 14;
  const kind = enemy.kind || enemy.type || 'zombie';
  const facingLeft = (enemy.facing !== undefined ? enemy.facing < 0 : (enemy.vx || 0) < -4);
  const telegraph = enemy.telegraph || 0;

  ctx.save();
  ctx.translate(r(x), r(y));

  // Ground shadow
  drawShadow(ctx, 0, rad * 0.58, rad * 0.95, rad * 0.38, enemy.boss ? 0.55 : 0.42);

  // Bowling speed streak when flying fast from bat bonk
  if ((enemy.bowlingTimer || 0) > 0) {
    ctx.save();
    ctx.strokeStyle = '#ffdf8e';
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.7;
    const vx = enemy.vx || 0;
    const vy = enemy.vy || 0;
    const len = Math.hypot(vx, vy) || 1;
    const dx = -vx / len;
    const dy = -vy / len;
    ctx.beginPath();
    ctx.moveTo(dx * 8, dy * 8 - 4);
    ctx.lineTo(dx * 28, dy * 28 - 4);
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  if (facingLeft) ctx.scale(-1, 1);

  switch (kind) {
    case 'sprinter':
      drawSprinter(ctx, time);
      break;
    case 'slime':
      drawSlime(ctx, time, false);
      break;
    case 'mini_slime':
      drawSlime(ctx, time, true);
      break;
    case 'ogre':
      drawOgre(ctx, time, telegraph);
      break;
    case 'witch':
      drawWitch(ctx, time, telegraph || ((enemy.attackCooldown > 0 && enemy.attackCooldown < 0.55) ? 1 : 0));
      break;
    case 'giant_brute':
      drawGiantBrute(ctx, time, telegraph);
      break;
    case 'elder_witch':
      drawElderWitch(ctx, time, telegraph || ((enemy.attackCooldown > 0 && enemy.attackCooldown < 0.55) ? 1 : 0));
      break;
    case 'warden':
      drawWarden(ctx, time, telegraph);
      break;
    case 'zombie':
    default:
      drawZombie(ctx, time, 1);
      break;
  }

  // Hit flash white overlay
  if ((enemy.hitFlash || 0) > 0) {
    ctx.save();
    ctx.globalAlpha = 0.78;
    ctx.fillStyle = '#fffaf0';
    ctx.beginPath();
    ctx.ellipse(0, -rad * 0.45, rad * 0.85, rad * 1.0, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();

  // Telegraph warning spark overhead
  if (telegraph > 0) {
    const ty = -rad * 1.85;
    px(ctx, -3, ty - 10, 6, 9, OUTLINE);
    px(ctx, -2, ty - 9, 4, 7, '#ff3b3b');
    px(ctx, -2, ty + 1, 4, 4, OUTLINE);
    px(ctx, -1, ty + 2, 2, 2, '#ffe066');
  }

  // Orbiting stun stars overhead
  if ((enemy.stunTimer || 0) > 0) {
    drawStunStars(ctx, 0, -rad * 1.45, time, Math.max(10, rad * 0.7));
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Breakable Props (crate & pot)
// ---------------------------------------------------------------------------

export function drawProp(ctx, prop, time = 0) {
  if (!prop || prop.alive === false) return;
  const x = prop.x || 0;
  const y = prop.y || 0;
  const hurt = prop.hurtTimer || 0;
  const damaged = (prop.hp || 1) < (prop.maxHp || 1);
  const wobble = hurt > 0 ? Math.sin(time * 55) * 3 : 0;

  ctx.save();
  ctx.translate(r(x + wobble), r(y));

  drawShadow(ctx, 0, 10, 15, 6, 0.45);

  if (prop.kind === 'pot') {
    // Chunky terracotta dungeon pot / amphora
    px(ctx, -11, -10, 22, 20, OUTLINE);
    px(ctx, -13, -6, 26, 12, OUTLINE);
    px(ctx, -8, -15, 16, 6, OUTLINE);
    // Body fill
    px(ctx, -11, -5, 22, 10, '#c46a47');
    px(ctx, -9, -9, 18, 17, '#c46a47');
    // Shading & decorative band
    px(ctx, 2, -9, 7, 17, '#8f442a');
    px(ctx, -11, 2, 22, 3, '#eb9f73'); // cream-terracotta trim
    px(ctx, -11, -1, 22, 2, '#70321d');
    // Highlight
    px(ctx, -8, -7, 4, 8, '#f0a87e');
    // Rim & hollow opening
    px(ctx, -7, -14, 14, 4, '#d97b55');
    px(ctx, -5, -13, 10, 2, '#2d1612');

    if (damaged) {
      px(ctx, -4, -6, 2, 5, '#1f100c');
      px(ctx, -2, -2, 3, 2, '#1f100c');
      px(ctx, 1, 0, 2, 5, '#1f100c');
    }
  } else {
    // Wooden dungeon crate with diagonal brace & corner nails
    px(ctx, -14, -15, 28, 26, OUTLINE);
    // Top face (3/4 perspective bevel)
    px(ctx, -12, -13, 24, 9, '#bd8449');
    px(ctx, -12, -13, 24, 2, '#e0ac6e');
    // Front face
    px(ctx, -12, -4, 24, 13, '#8f5b30');
    px(ctx, -10, -2, 20, 9, '#a66d3b');
    // Plank seams
    px(ctx, -12, -4, 24, 2, '#59361a');
    px(ctx, -10, 2, 20, 1, '#59361a');
    // Diagonal cross-brace
    for (let i = 0; i < 9; i++) {
      px(ctx, -9 + i * 2, -2 + i, 3, 2, '#704320');
    }
    // Iron corner nails
    px(ctx, -10, -2, 2, 2, '#cfd6e6');
    px(ctx, 8, -2, 2, 2, '#cfd6e6');
    px(ctx, -10, 5, 2, 2, '#cfd6e6');
    px(ctx, 8, 5, 2, 2, '#cfd6e6');

    if (damaged) {
      px(ctx, -4, -9, 2, 6, '#26170b');
      px(ctx, -2, -3, 2, 7, '#26170b');
      px(ctx, 3, 0, 3, 2, '#26170b');
    }
  }

  if (hurt > 0) {
    drawHitFlashOverlay(ctx, -13, -15, 26, 26, 0.55);
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Pickups (xp, gold, heal, magnet, chest)
// ---------------------------------------------------------------------------

export function drawPickup(ctx, pickup, time = 0) {
  if (!pickup) return;
  const x = pickup.x || 0;
  const y = pickup.y || 0;
  const kind = pickup.type || pickup.kind || 'xp';
  const phase = (pickup.phase || 0) + time;
  const bob = Math.sin(phase * 5) * 3;

  ctx.save();
  ctx.translate(r(x), r(y));

  if (kind === 'chest') {
    // Rotating golden sunbeam rays behind treasure chest
    ctx.save();
    ctx.translate(0, -4);
    ctx.rotate(time * 0.9);
    ctx.fillStyle = '#ffe066';
    for (let i = 0; i < 8; i++) {
      ctx.globalAlpha = i % 2 === 0 ? 0.24 : 0.14;
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-3, -32, 6, 28);
    }
    ctx.restore();

    const hop = Math.abs(Math.sin(phase * 4)) * -4;
    drawShadow(ctx, 0, 12, 18, 6, 0.5);
    ctx.translate(0, hop);

    // Ornate chest box
    px(ctx, -17, -14, 34, 24, OUTLINE);
    px(ctx, -15, -12, 30, 10, '#8f4b29'); // curved lid
    px(ctx, -15, -12, 30, 3, '#c46c3d');
    px(ctx, -15, -2, 30, 10, '#69341a'); // base
    // Gold trim bands
    px(ctx, -15, -3, 30, 3, '#f0b83a');
    px(ctx, -11, -12, 3, 20, '#f0b83a');
    px(ctx, 8, -12, 3, 20, '#f0b83a');
    // Ruby clasp
    px(ctx, -4, -5, 8, 7, OUTLINE);
    px(ctx, -3, -4, 6, 5, '#ffe17d');
    px(ctx, -1, -3, 2, 3, '#e8384a');
    // Sparkle
    if (Math.sin(time * 8) > 0.2) {
      px(ctx, 13, -16, 2, 6, '#ffffff');
      px(ctx, 11, -14, 6, 2, '#ffffff');
    }
    ctx.restore();
    return;
  }

  drawShadow(ctx, 0, 7, 7, 3, 0.36);
  ctx.translate(0, bob);

  switch (kind) {
    case 'gold': {
      const spin = Math.max(0.28, Math.abs(Math.cos(phase * 4.5)));
      ctx.scale(spin, 1);
      px(ctx, -6, -7, 12, 14, OUTLINE);
      px(ctx, -5, -6, 10, 12, '#f0b83a');
      px(ctx, -3, -4, 6, 8, '#ffe67d');
      px(ctx, -1, -3, 2, 6, '#c98818');
      break;
    }
    case 'heal': {
      const p = 1 + Math.sin(phase * 7) * 0.1;
      ctx.scale(p, p);
      // Warm pulse halo
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = '#ff5268';
      ctx.beginPath();
      ctx.arc(0, -1, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const heart = [
        '.OO.OO.',
        'ORROPRO',
        'ORRRRRO',
        'ORRRRRO',
        '.ORRRO.',
        '..ORO..',
        '...O...'
      ];
      drawPixelGrid(ctx, heart, {
        O: OUTLINE,
        R: '#eb3b5a',
        P: '#ffb3c1'
      }, -7, -7, 2);
      break;
    }
    case 'magnet': {
      // Glowing U-shaped horseshoe magnet
      ctx.save();
      ctx.globalAlpha = 0.25 + Math.sin(phase * 6) * 0.1;
      ctx.strokeStyle = '#7ad7ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -1, 11 + Math.sin(phase * 8) * 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const mag = [
        'OO...OO',
        'OS...SO',
        'OR...BO',
        'OR...BO',
        'ORROOBO',
        '.OORBO.',
        '..OOO..'
      ];
      drawPixelGrid(ctx, mag, {
        O: OUTLINE,
        S: '#e2ebf5',
        R: '#e84545',
        B: '#3d74c7'
      }, -7, -7, 2);
      break;
    }
    case 'xp':
    default: {
      const tier = pickup.tier || 1;
      let mainCol = '#3ce0ff';
      let shadeCol = '#0091bd';
      let hiCol = '#d4fbff';
      let sz = 1;
      if (tier === 2) {
        mainCol = '#4dff91';
        shadeCol = '#149e4f';
        hiCol = '#dcffe8';
        sz = 1.15;
      } else if (tier >= 3) {
        mainCol = '#ff6bff';
        shadeCol = '#a324c7';
        hiCol = '#ffe885';
        sz = 1.32;
      }
      ctx.scale(sz, sz);
      // Soft halo for tier 2/3
      if (tier >= 2) {
        ctx.save();
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = mainCol;
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      const gem = [
        '..OO..',
        '.OHMO.',
        'OHMMSO',
        'OOMSSO',
        '.OSSO.',
        '..OO..'
      ];
      drawPixelGrid(ctx, gem, {
        O: OUTLINE,
        M: mainCol,
        S: shadeCol,
        H: hiCol
      }, -6, -6, 2);
      break;
    }
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// Charge Shrine
// ---------------------------------------------------------------------------

export function drawShrine(ctx, shrine, time = 0) {
  if (!shrine) return;
  const x = shrine.x || 0;
  const y = shrine.y || 0;
  const radius = shrine.radius || 76;
  const progress = Math.max(0, Math.min(1, shrine.progress || 0));
  const used = !!shrine.used;

  ctx.save();
  ctx.translate(r(x), r(y));

  // Floor charge zone circle
  if (!used) {
    const pulseAlpha = 0.16 + Math.sin(time * 3.6 + (shrine.pulse || 0)) * 0.06;
    ctx.save();
    ctx.fillStyle = progress > 0 ? '#5ce6ff' : '#3fb5d4';
    ctx.globalAlpha = progress > 0 ? 0.16 + progress * 0.16 : pulseAlpha * 0.55;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();

    // Dashed outer ring
    ctx.strokeStyle = progress > 0 ? '#9cf8ff' : '#58d5f0';
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 8]);
    ctx.lineDashOffset = -time * 18;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Active progress arc filling smoothly around ring
    if (progress > 0) {
      ctx.strokeStyle = '#ffe066';
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(0, 0, radius, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Carved stone pedestal
  drawShadow(ctx, 0, 14, 24, 10, 0.5);
  px(ctx, -20, -4, 40, 20, OUTLINE);
  px(ctx, -18, -2, 36, 16, '#5c586e');
  px(ctx, -18, -2, 36, 4, '#837e99'); // top bevel
  px(ctx, -16, 8, 32, 6, '#3d394d'); // dark lower tier
  // Carved rune trim
  px(ctx, -10, 2, 20, 4, used ? '#343042' : '#4ee4ff');
  px(ctx, -8, 3, 16, 2, used ? '#484359' : '#d6fcff');
  // Moss pixels on corners
  px(ctx, -17, 10, 5, 3, '#4f7a44');
  px(ctx, 12, 11, 5, 3, '#4f7a44');

  // Floating rune crystal
  const hover = used ? 0 : Math.sin(time * (3.5 + progress * 6)) * 4;
  ctx.save();
  ctx.translate(0, -24 + hover);

  if (!used) {
    ctx.save();
    ctx.globalAlpha = 0.35 + progress * 0.4 + Math.sin(time * 6) * 0.1;
    ctx.fillStyle = progress > 0.5 ? '#ffe066' : '#4ee4ff';
    ctx.beginPath();
    ctx.arc(0, 0, 16 + progress * 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const cMain = used ? '#5b586b' : progress > 0.75 ? '#ffe066' : '#4ee4ff';
  const cShade = used ? '#3a3747' : progress > 0.75 ? '#d98f18' : '#1297ba';
  const cHi = used ? '#7d7991' : '#ebffff';

  px(ctx, -8, -12, 16, 24, OUTLINE);
  px(ctx, -11, -6, 22, 12, OUTLINE);
  px(ctx, -6, -10, 12, 20, cMain);
  px(ctx, -9, -4, 18, 8, cMain);
  px(ctx, 1, -10, 5, 20, cShade);
  px(ctx, -6, -8, 4, 8, cHi);

  // Orbiting rune motes while active
  if (!used) {
    for (let i = 0; i < 3; i++) {
      const a = time * (2.6 + progress * 5) + (i * Math.PI * 2) / 3;
      px(ctx, Math.cos(a) * 17 - 1, Math.sin(a) * 7 - 1, 3, 3, progress > 0 ? '#fff2a6' : '#b8f9ff');
    }
  }

  ctx.restore();
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Wall/Pillar Torch
// ---------------------------------------------------------------------------

export function drawTorch(ctx, torch, time = 0) {
  if (!torch) return;
  const x = torch.x || 0;
  const y = torch.y || 0;
  const phase = torch.phase || 0;
  const flick = Math.sin(time * 13 + phase) * 1.5;
  const flick2 = Math.cos(time * 19 + phase * 1.7) * 1.2;

  ctx.save();
  ctx.translate(r(x), r(y));

  // Soft warm glow right behind flame
  ctx.save();
  ctx.globalAlpha = 0.28 + Math.sin(time * 10 + phase) * 0.06;
  const grad = ctx.createRadialGradient(0, -10, 2, 0, -10, 28);
  grad.addColorStop(0, '#ffae42');
  grad.addColorStop(0.5, 'rgba(255, 90, 38, 0.35)');
  grad.addColorStop(1, 'rgba(255, 90, 38, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, -10, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Iron sconce bracket & bowl
  px(ctx, -4, -3, 8, 12, OUTLINE);
  px(ctx, -2, -2, 4, 10, '#4f4c5e');
  px(ctx, -7, -6, 14, 6, OUTLINE);
  px(ctx, -5, -5, 10, 4, '#6e6a82');
  px(ctx, -4, -5, 8, 1, '#9893ad');

  // 3-layer pixel flame
  // Outer deep orange-red
  px(ctx, -6, -15 + flick * 0.4, 12, 10, '#ff5a26');
  px(ctx, -4 + flick2 * 0.5, -21 + flick, 8, 8, '#ff5a26');
  px(ctx, -2 + flick2, -24 + flick, 4, 4, '#ff5a26');
  // Mid warm amber
  px(ctx, -4, -14 + flick * 0.3, 8, 8, '#ffae42');
  px(ctx, -2 + flick2 * 0.4, -18 + flick * 0.7, 4, 5, '#ffae42');
  // Hot pale yellow core
  px(ctx, -2, -11, 4, 5, '#fff2a6');

  // Rising tiny ember pixel
  const emberT = (time * 1.4 + phase) % 1;
  px(ctx, Math.sin(time * 5 + phase) * 5, -18 - emberT * 18, 2, 2, emberT < 0.5 ? '#ffe066' : '#ff6b35');

  ctx.restore();
}
