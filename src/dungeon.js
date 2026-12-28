// Interconnected pixel-styled dungeon arena, collision helpers, and pre-baked floor renderer

import { WORLD } from './config.js';
import { drawTorch } from './sprites.js';

const OUTLINE = '#14101c';

// Deterministic PRNG for reproducible handcrafted dungeon detail
function createRng(seed = 20261228) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pointInRect(x, y, rect) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}

function rectOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

// ---------------------------------------------------------------------------
// Arena creation
// ---------------------------------------------------------------------------

export function createDungeon() {
  const width = WORLD.WIDTH;
  const height = WORLD.HEIGHT;
  const wallThickness = WORLD.WALL_THICKNESS;
  const cx = width / 2;   // 1300
  const cy = height / 2;  // 1000
  const rng = createRng(42077);

  const rooms = [
    { id: 'grand_hall', name: 'Grand Hall', x: 780, y: 580, w: 1040, h: 840, theme: 'hall' },
    { id: 'north_crypt', name: 'North Crypt', x: 900, y: 64, w: 800, h: 376, theme: 'crypt' },
    { id: 'south_armory', name: 'South Armory', x: 900, y: 1560, w: 800, h: 376, theme: 'armory' },
    { id: 'west_vault', name: 'West Vault', x: 64, y: 640, w: 516, h: 720, theme: 'vault' },
    { id: 'east_alchemy', name: 'East Alchemy Lab', x: 2020, y: 640, w: 516, h: 720, theme: 'alchemy' }
  ];

  const corridors = [
    { x: 1140, y: 420, w: 320, h: 180, orient: 'v' },
    { x: 1140, y: 1400, w: 320, h: 180, orient: 'v' },
    { x: 560, y: 860, w: 240, h: 280, orient: 'h' },
    { x: 1800, y: 860, w: 240, h: 280, orient: 'h' }
  ];

  // Symmetric solid stone pillars with wide walkways so hordes funnel cleanly
  const pillars = [
    // Grand Hall inner corner columns (wide open center around 1300,1000)
    { x: 916, y: 696, w: 72, h: 72, kind: 'ornate' },
    { x: 1612, y: 696, w: 72, h: 72, kind: 'ornate' },
    { x: 916, y: 1232, w: 72, h: 72, kind: 'ornate' },
    { x: 1612, y: 1232, w: 72, h: 72, kind: 'ornate' },

    // Grand Hall archway gate pillars (gaps >= 272px!)
    { x: 1076, y: 552, w: 64, h: 64, kind: 'arch' },
    { x: 1460, y: 552, w: 64, h: 64, kind: 'arch' },
    { x: 1076, y: 1384, w: 64, h: 64, kind: 'arch' },
    { x: 1460, y: 1384, w: 64, h: 64, kind: 'arch' },
    { x: 752, y: 796, w: 64, h: 64, kind: 'arch' },
    { x: 752, y: 1140, w: 64, h: 64, kind: 'arch' },
    { x: 1784, y: 796, w: 64, h: 64, kind: 'arch' },
    { x: 1784, y: 1140, w: 64, h: 64, kind: 'arch' },

    // North Crypt flanking pillars
    { x: 1020, y: 204, w: 64, h: 64, kind: 'crypt' },
    { x: 1516, y: 204, w: 64, h: 64, kind: 'crypt' },

    // South Armory flanking pillars
    { x: 1020, y: 1732, w: 64, h: 64, kind: 'armory' },
    { x: 1516, y: 1732, w: 64, h: 64, kind: 'armory' },

    // West Vault flanking pillars
    { x: 432, y: 752, w: 64, h: 64, kind: 'ornate' },
    { x: 432, y: 1184, w: 64, h: 64, kind: 'ornate' },

    // East Alchemy Lab flanking pillars
    { x: 2104, y: 752, w: 64, h: 64, kind: 'mossy' },
    { x: 2104, y: 1184, w: 64, h: 64, kind: 'mossy' },

    // Corner Catacomb monumental pillars (kiting pivots)
    { x: 332, y: 296, w: 80, h: 80, kind: 'mossy' },
    { x: 2188, y: 296, w: 80, h: 80, kind: 'mossy' },
    { x: 332, y: 1624, w: 80, h: 80, kind: 'mossy' },
    { x: 2188, y: 1624, w: 80, h: 80, kind: 'mossy' }
  ];

  // 4 Charge Shrines tucked inside the 4 side chambers to invite exploration
  const shrines = [
    { id: 'shrine_north', name: 'Crypt Shrine', x: cx, y: 236, radius: 76, progress: 0, chargeTime: 4.5, used: false, pulse: 0 },
    { id: 'shrine_south', name: 'Armory Shrine', x: cx, y: 1764, radius: 76, progress: 0, chargeTime: 4.5, used: false, pulse: 1.57 },
    { id: 'shrine_west', name: 'Vault Shrine', x: 276, y: cy, radius: 76, progress: 0, chargeTime: 4.5, used: false, pulse: 3.14 },
    { id: 'shrine_east', name: 'Alchemy Shrine', x: 2324, y: cy, radius: 76, progress: 0, chargeTime: 4.5, used: false, pulse: 4.71 }
  ];

  // Warm flickering torches framing archways, chambers, corners, and perimeter walls
  const torches = [
    // Grand Hall archway gate torches
    { x: 1108, y: 602, phase: 0.2, radius: 220 },
    { x: 1492, y: 602, phase: 1.4, radius: 220 },
    { x: 1108, y: 1434, phase: 2.1, radius: 220 },
    { x: 1492, y: 1434, phase: 3.3, radius: 220 },
    { x: 784, y: 846, phase: 0.9, radius: 210 },
    { x: 784, y: 1190, phase: 2.6, radius: 210 },
    { x: 1816, y: 846, phase: 1.8, radius: 210 },
    { x: 1816, y: 1190, phase: 4.0, radius: 210 },

    // Grand Hall corner column torches
    { x: 952, y: 754, phase: 0.5, radius: 210 },
    { x: 1648, y: 754, phase: 2.3, radius: 210 },
    { x: 952, y: 1290, phase: 3.8, radius: 210 },
    { x: 1648, y: 1290, phase: 5.1, radius: 210 },

    // Chamber shrine back-wall torches
    { x: 1160, y: 84, phase: 1.1, radius: 200 },
    { x: 1440, y: 84, phase: 3.0, radius: 200 },
    { x: 1160, y: 1916, phase: 2.0, radius: 200 },
    { x: 1440, y: 1916, phase: 4.2, radius: 200 },
    { x: 88, y: 860, phase: 0.4, radius: 195 },
    { x: 88, y: 1140, phase: 2.9, radius: 195 },
    { x: 2512, y: 860, phase: 1.7, radius: 195 },
    { x: 2512, y: 1140, phase: 3.6, radius: 195 },

    // Corner Catacombs monumental pillar torches
    { x: 372, y: 360, phase: 0.7, radius: 210 },
    { x: 2228, y: 360, phase: 2.5, radius: 210 },
    { x: 372, y: 1688, phase: 4.4, radius: 210 },
    { x: 2228, y: 1688, phase: 5.6, radius: 210 },

    // Outer perimeter wall accents
    { x: 560, y: 84, phase: 1.2, radius: 185 },
    { x: 2040, y: 84, phase: 3.5, radius: 185 },
    { x: 560, y: 1916, phase: 2.8, radius: 185 },
    { x: 2040, y: 1916, phase: 0.3, radius: 185 }
  ];

  const dungeon = {
    width,
    height,
    wallThickness,
    rooms,
    corridors,
    pillars,
    torches,
    props: [],
    shrines,
    tiles: WORLD.TILE,
    _floorCanvas: null
  };

  // Curated breakable props (~46 crates & pots) placed near walls, pillars & corners
  const propCandidates = [
    // Grand Hall corners (far from spawn center)
    [846, 650, 'crate'], [882, 650, 'pot'], [846, 686, 'pot'],
    [1754, 650, 'crate'], [1718, 650, 'pot'], [1754, 686, 'crate'],
    [846, 1350, 'crate'], [882, 1350, 'pot'], [846, 1314, 'pot'],
    [1754, 1350, 'crate'], [1718, 1350, 'pot'], [1754, 1314, 'crate'],

    // North Crypt alcoves
    [940, 128, 'pot'], [976, 128, 'pot'], [1660, 128, 'pot'], [1624, 128, 'crate'],
    [940, 360, 'crate'], [1660, 360, 'crate'],

    // South Armory crates
    [940, 1872, 'crate'], [980, 1872, 'crate'], [1660, 1872, 'crate'], [1620, 1872, 'pot'],
    [940, 1630, 'crate'], [1660, 1630, 'pot'],

    // West Vault
    [122, 704, 'crate'], [158, 704, 'pot'], [122, 744, 'pot'],
    [122, 1296, 'crate'], [158, 1296, 'crate'], [122, 1256, 'pot'],
    [520, 692, 'pot'], [520, 1308, 'pot'],

    // East Alchemy Lab (lots of breakable pots!)
    [2478, 704, 'pot'], [2442, 704, 'pot'], [2478, 744, 'crate'],
    [2478, 1296, 'pot'], [2442, 1296, 'pot'], [2478, 1256, 'crate'],
    [2080, 692, 'pot'], [2080, 1308, 'pot'],

    // Corner Catacombs
    [140, 140, 'crate'], [180, 140, 'pot'], [140, 180, 'pot'],
    [2460, 140, 'crate'], [2420, 140, 'pot'], [2460, 180, 'crate'],
    [140, 1860, 'crate'], [180, 1860, 'crate'], [140, 1820, 'pot'],
    [2460, 1860, 'crate'], [2420, 1860, 'pot'], [2460, 1820, 'pot']
  ];

  let nextPropId = 1;
  for (const [px, py, kind] of propCandidates) {
    const rad = kind === 'crate' ? 15 : 13;
    if (isInsideObstacle(px, py, rad + 4, dungeon)) continue;
    if (Math.hypot(px - cx, py - cy) < 220) continue;
    let tooClose = false;
    for (const sh of shrines) {
      if (Math.hypot(px - sh.x, py - sh.y) < sh.radius + 36) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    for (const other of dungeon.props) {
      if (Math.hypot(px - other.x, py - other.y) < 32) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    // Slight natural jitter for organic dungeon feel
    const jx = px + (rng() - 0.5) * 6;
    const jy = py + (rng() - 0.5) * 6;
    if (!isInsideObstacle(jx, jy, rad + 2, dungeon)) {
      const maxHp = kind === 'crate' ? 24 : 14;
      dungeon.props.push({
        id: nextPropId++,
        x: Math.round(jx),
        y: Math.round(jy),
        radius: rad,
        hp: maxHp,
        maxHp,
        kind,
        hurtTimer: 0,
        alive: true
      });
    }
  }

  // Pre-bake static dungeon floor to offscreen canvas for silky 60fps
  if (typeof document !== 'undefined' && document.createElement) {
    dungeon._floorCanvas = bakeDungeonFloor(dungeon, createRng(99123));
  }

  return dungeon;
}

// ---------------------------------------------------------------------------
// Pre-baked static floor canvas
// ---------------------------------------------------------------------------

function bakeDungeonFloor(dungeon, rng) {
  const canvas = document.createElement('canvas');
  canvas.width = dungeon.width;
  canvas.height = dungeon.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const { width, height, wallThickness, tiles: T, rooms, corridors } = dungeon;

  // Base dark void border
  ctx.fillStyle = '#120d1a';
  ctx.fillRect(0, 0, width, height);

  // Flagstone grid inside playable interior
  const cols = Math.ceil((width - wallThickness * 2) / T);
  const rows = Math.ceil((height - wallThickness * 2) / T);

  const palettes = {
    catacomb: ['#2a2336', '#262032', '#2f273d', '#241e2e'],
    hall:     ['#393047', '#332b40', '#3f354e', '#30283b'],
    crypt:    ['#2b3342', '#262e3d', '#313a4a', '#232a38'],
    armory:   ['#3a2e36', '#332930', '#42343d', '#2e242b'],
    vault:    ['#362c3d', '#302636', '#3c3145', '#2a2230'],
    alchemy:  ['#253636', '#213030', '#2b3e3d', '#1d2b2b']
  };

  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const tx = wallThickness + gx * T;
      const ty = wallThickness + gy * T;
      const midX = tx + T * 0.5;
      const midY = ty + T * 0.5;

      let theme = 'catacomb';
      for (const rm of rooms) {
        if (pointInRect(midX, midY, rm)) {
          theme = rm.theme;
          break;
        }
      }
      if (theme === 'catacomb') {
        for (const c of corridors) {
          if (pointInRect(midX, midY, c)) {
            theme = 'hall';
            break;
          }
        }
      }

      const pal = palettes[theme];
      const checker = (gx + gy) % 2;
      const shadeIdx = Math.min(pal.length - 1, checker + (rng() > 0.65 ? 2 : 0));
      ctx.fillStyle = pal[shadeIdx];
      ctx.fillRect(tx, ty, T, T);

      // Subtle stone tile bevel & mortar gap
      ctx.fillStyle = 'rgba(10, 7, 16, 0.42)';
      ctx.fillRect(tx, ty + T - 2, T, 2);
      ctx.fillRect(tx + T - 2, ty, 2, T);
      ctx.fillStyle = 'rgba(255, 240, 255, 0.045)';
      ctx.fillRect(tx + 2, ty + 2, T - 4, 2);
      ctx.fillRect(tx + 2, ty + 2, 2, T - 4);

      // Occasional stone cracks
      if (rng() < 0.22) {
        ctx.fillStyle = 'rgba(12, 8, 20, 0.55)';
        const cx0 = tx + 8 + Math.floor(rng() * (T - 20));
        const cy0 = ty + 8 + Math.floor(rng() * (T - 20));
        ctx.fillRect(cx0, cy0, 8, 2);
        ctx.fillRect(cx0 + 6, cy0 + 2, 4, 2);
        ctx.fillRect(cx0 + 2, cy0 - 2, 2, 4);
      }

      // Occasional mossy pixel tufts (stronger in catacombs, crypt, alchemy)
      const mossChance = theme === 'alchemy' ? 0.34 : theme === 'catacomb' || theme === 'crypt' ? 0.22 : 0.08;
      if (rng() < mossChance) {
        ctx.fillStyle = theme === 'alchemy' ? 'rgba(66, 156, 108, 0.42)' : 'rgba(72, 118, 66, 0.36)';
        const mx = tx + 3 + Math.floor(rng() * (T - 14));
        const my = ty + 3 + Math.floor(rng() * (T - 14));
        ctx.fillRect(mx, my, 6, 4);
        ctx.fillRect(mx + 4, my + 2, 4, 4);
      }

      // Tiny scattered pebbles
      if (rng() < 0.16) {
        ctx.fillStyle = 'rgba(155, 145, 175, 0.18)';
        ctx.fillRect(tx + Math.floor(rng() * (T - 6)), ty + Math.floor(rng() * (T - 6)), 3, 2);
      }
    }
  }

  // Room trim borders so each chamber reads as a distinct architectural space
  const drawRoomTrim = (rm, color, innerBorder) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.strokeRect(rm.x + 3, rm.y + 3, rm.w - 6, rm.h - 6);
    if (innerBorder) {
      ctx.strokeStyle = innerBorder;
      ctx.lineWidth = 2;
      ctx.strokeRect(rm.x + 12, rm.y + 12, rm.w - 24, rm.h - 24);
    }
  };
  drawRoomTrim(rooms[0], 'rgba(209, 158, 76, 0.32)', 'rgba(115, 40, 56, 0.35)');
  drawRoomTrim(rooms[1], 'rgba(110, 148, 196, 0.25)', null);
  drawRoomTrim(rooms[2], 'rgba(196, 112, 82, 0.25)', null);
  drawRoomTrim(rooms[3], 'rgba(186, 134, 214, 0.25)', null);
  drawRoomTrim(rooms[4], 'rgba(72, 209, 156, 0.28)', null);

  // Decorative Faded Crimson Royal Carpets crossing Grand Hall into all 4 corridors!
  const drawCarpet = (x, y, w, h, mainCol = '#6e2336', trimCol = '#c9933c') => {
    ctx.fillStyle = 'rgba(12, 6, 18, 0.45)';
    ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
    ctx.fillStyle = mainCol;
    ctx.fillRect(x, y, w, h);
    // Darker woven center pattern
    ctx.fillStyle = 'rgba(42, 10, 22, 0.32)';
    ctx.fillRect(x + 14, y + 14, Math.max(0, w - 28), Math.max(0, h - 28));
    // Gold trim border
    ctx.strokeStyle = trimCol;
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
    // Inner subtle diamond motif
    ctx.fillStyle = 'rgba(232, 186, 98, 0.22)';
    if (w >= h) {
      for (let dx = x + 36; dx < x + w - 36; dx += 64) {
        ctx.fillRect(dx - 8, y + h / 2 - 8, 16, 16);
      }
    } else {
      for (let dy = y + 36; dy < y + h - 36; dy += 64) {
        ctx.fillRect(x + w / 2 - 8, dy - 8, 16, 16);
      }
    }
  };

  // Vertical & horizontal Grand Hall carpet runners extending into chambers
  drawCarpet(1236, 300, 128, 1400, '#6e2336', '#c9933c');
  drawCarpet(360, 936, 1880, 128, '#6e2336', '#c9933c');

  // West Vault purple-gold tapestry rug around shrine
  drawCarpet(180, 896, 192, 208, '#4e276b', '#d9a441');

  // Central Golden Compass Medallion at Grand Hall spawn (1300, 1000)
  const cx = width / 2;
  const cy = height / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#2d243b';
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c9933c';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 114, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(240, 200, 110, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 86, 0, Math.PI * 2);
  ctx.stroke();
  // 8-point pixel star
  for (let i = 0; i < 8; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 4);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(240, 190, 90, 0.45)' : 'rgba(180, 120, 60, 0.3)';
    ctx.beginPath();
    ctx.moveTo(0, -100);
    ctx.lineTo(14, -22);
    ctx.lineTo(0, -8);
    ctx.lineTo(-14, -22);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#6e2336';
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e8c468';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // North Crypt subtle rune circle & bone tile accents
  ctx.save();
  ctx.translate(cx, 236);
  ctx.strokeStyle = 'rgba(110, 180, 235, 0.25)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 108, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([12, 10]);
  ctx.beginPath();
  ctx.arc(0, 0, 130, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // South Armory forge floor iron grates
  for (const gx of [1120, 1440]) {
    ctx.fillStyle = '#1b161d';
    ctx.fillRect(gx - 24, 1660, 48, 36);
    ctx.fillStyle = '#4a434f';
    for (let i = 0; i < 6; i++) {
      ctx.fillRect(gx - 20 + i * 8, 1664, 4, 28);
    }
    ctx.strokeStyle = '#5c5261';
    ctx.lineWidth = 2;
    ctx.strokeRect(gx - 24, 1660, 48, 36);
  }
  // Subtle ember glow under south grates
  ctx.fillStyle = 'rgba(255, 100, 40, 0.14)';
  ctx.fillRect(1100, 1664, 40, 28);
  ctx.fillRect(1420, 1664, 40, 28);

  // East Alchemy Lab glowing emerald hex circle
  ctx.save();
  ctx.translate(2324, cy);
  ctx.strokeStyle = 'rgba(66, 245, 161, 0.3)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, 118, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const px = Math.cos(a) * 112;
    const py = Math.sin(a) * 112;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  // Outer perimeter stone walls (chunky 3/4 top-down masonry)
  const drawWallRect = (x, y, w, h, hasFrontFace) => {
    // Wall top cap
    ctx.fillStyle = '#201a2c';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#332b45';
    ctx.fillRect(x + 4, y + 4, w - 8, h - 8);
    // Brick pattern along cap
    ctx.fillStyle = 'rgba(18, 13, 28, 0.45)';
    for (let by = y + 8; by < y + h - 8; by += 24) {
      ctx.fillRect(x + 4, by, w - 8, 2);
      const offset = ((by / 24) | 0) % 2 === 0 ? 0 : 24;
      for (let bx = x + offset; bx < x + w - 8; bx += 48) {
        ctx.fillRect(bx, by, 2, 24);
      }
    }
    // Front extruded stone face on north wall
    if (hasFrontFace) {
      ctx.fillStyle = '#473d5e';
      ctx.fillRect(x, y + h - 22, w, 18);
      ctx.fillStyle = '#5e527a';
      ctx.fillRect(x, y + h - 24, w, 4);
      ctx.fillStyle = OUTLINE;
      ctx.fillRect(x, y + h - 4, w, 4);
      // Drop shadow onto floor
      ctx.fillStyle = 'rgba(8, 5, 16, 0.42)';
      ctx.fillRect(x, y + h, w, 16);
    }
  };

  drawWallRect(0, 0, width, wallThickness, true); // North
  drawWallRect(0, height - wallThickness, width, wallThickness, false); // South
  drawWallRect(0, wallThickness, wallThickness, height - wallThickness * 2, false); // West
  drawWallRect(width - wallThickness, wallThickness, wallThickness, height - wallThickness * 2, false); // East

  // Inner dark outline border along south/west/east walls
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 4;
  ctx.strokeRect(wallThickness, wallThickness, width - wallThickness * 2, height - wallThickness * 2);

  // Subtle drop shadows along west & east inner walls
  ctx.fillStyle = 'rgba(8, 5, 16, 0.32)';
  ctx.fillRect(wallThickness, wallThickness, 14, height - wallThickness * 2);
  ctx.fillRect(width - wallThickness - 14, wallThickness, 14, height - wallThickness * 2);

  return canvas;
}

// ---------------------------------------------------------------------------
// Collision & Spawn Queries
// ---------------------------------------------------------------------------

function resolveCircleAABB(x, y, radius, rect) {
  const closestX = Math.max(rect.x, Math.min(x, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(y, rect.y + rect.h));
  const dx = x - closestX;
  const dy = y - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= radius * radius) {
    return { x, y, hit: false };
  }

  if (distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    const push = radius - dist;
    return {
      x: x + (dx / dist) * push,
      y: y + (dy / dist) * push,
      hit: true
    };
  }

  // Center is inside rect — push out along minimum penetration axis
  const left = Math.abs(x - rect.x);
  const right = Math.abs(rect.x + rect.w - x);
  const top = Math.abs(y - rect.y);
  const bottom = Math.abs(rect.y + rect.h - y);
  const m = Math.min(left, right, top, bottom);
  if (m === left) return { x: rect.x - radius, y, hit: true };
  if (m === right) return { x: rect.x + rect.w + radius, y, hit: true };
  if (m === top) return { x, y: rect.y - radius, hit: true };
  return { x, y: rect.y + rect.h + radius, hit: true };
}

export function resolveCircleWorld(x, y, radius, dungeon) {
  let rx = x;
  let ry = y;
  let hitWall = false;
  const wt = dungeon.wallThickness;

  if (rx < wt + radius) {
    rx = wt + radius;
    hitWall = true;
  } else if (rx > dungeon.width - wt - radius) {
    rx = dungeon.width - wt - radius;
    hitWall = true;
  }

  if (ry < wt + radius) {
    ry = wt + radius;
    hitWall = true;
  } else if (ry > dungeon.height - wt - radius) {
    ry = dungeon.height - wt - radius;
    hitWall = true;
  }

  for (let i = 0; i < dungeon.pillars.length; i++) {
    const res = resolveCircleAABB(rx, ry, radius, dungeon.pillars[i]);
    if (res.hit) {
      rx = res.x;
      ry = res.y;
      hitWall = true;
    }
  }

  return { x: rx, y: ry, hitWall };
}

export function isInsideObstacle(x, y, radius, dungeon) {
  const wt = dungeon.wallThickness;
  if (x < wt + radius || x > dungeon.width - wt - radius || y < wt + radius || y > dungeon.height - wt - radius) {
    return true;
  }
  for (let i = 0; i < dungeon.pillars.length; i++) {
    const p = dungeon.pillars[i];
    const cx = Math.max(p.x, Math.min(x, p.x + p.w));
    const cy = Math.max(p.y, Math.min(y, p.y + p.h));
    const dx = x - cx;
    const dy = y - cy;
    if (dx * dx + dy * dy < radius * radius) return true;
  }
  return false;
}

export function findSafeSpawnPoint(dungeon, nearX, nearY, minDist, maxDist, radius = 16) {
  for (let attempt = 0; attempt < 28; attempt++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = minDist + Math.random() * Math.max(0, maxDist - minDist);
    const sx = nearX + Math.cos(angle) * dist;
    const sy = nearY + Math.sin(angle) * dist;
    if (!isInsideObstacle(sx, sy, radius + 6, dungeon)) {
      return { x: sx, y: sy };
    }
  }
  // Safe clamped fallback
  const fallback = resolveCircleWorld(
    nearX + (Math.random() - 0.5) * maxDist,
    nearY + (Math.random() - 0.5) * maxDist,
    radius + 8,
    dungeon
  );
  return { x: fallback.x, y: fallback.y };
}

export function damagePropsInCircle(dungeon, x, y, radius, damage, onBreak) {
  let broken = 0;
  for (let i = 0; i < dungeon.props.length; i++) {
    const prop = dungeon.props[i];
    if (!prop.alive) continue;
    const dist = Math.hypot(prop.x - x, prop.y - y);
    if (dist <= radius + prop.radius) {
      prop.hp -= damage;
      prop.hurtTimer = 0.16;
      if (prop.hp <= 0) {
        prop.alive = false;
        broken++;
        if (typeof onBreak === 'function') {
          onBreak(prop);
        }
      }
    }
  }
  return broken;
}

// ---------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------

export function drawDungeonFloor(ctx, dungeon, camX, camY, viewW, viewH, time = 0) {
  const sx = Math.max(0, Math.floor(camX - 16));
  const sy = Math.max(0, Math.floor(camY - 16));
  const sw = Math.min(dungeon.width - sx, Math.ceil(viewW + 32));
  const sh = Math.min(dungeon.height - sy, Math.ceil(viewH + 32));

  // Void background outside dungeon bounds
  ctx.fillStyle = '#0e0a16';
  ctx.fillRect(camX, camY, viewW, viewH);

  if (dungeon._floorCanvas && sw > 0 && sh > 0) {
    ctx.drawImage(dungeon._floorCanvas, sx, sy, sw, sh, sx, sy, sw, sh);
  } else {
    // Simple fallback if offscreen canvas unavailable
    ctx.fillStyle = '#332b40';
    ctx.fillRect(dungeon.wallThickness, dungeon.wallThickness, dungeon.width - dungeon.wallThickness * 2, dungeon.height - dungeon.wallThickness * 2);
  }

  // Subtle animated rune pulses on the floor for environmental life
  const cx = dungeon.width / 2;
  const cy = dungeon.height / 2;
  if (rectOverlap(camX, camY, viewW, viewH, cx - 130, cy - 130, 260, 260)) {
    ctx.save();
    ctx.strokeStyle = '#f0c465';
    ctx.globalAlpha = 0.14 + Math.sin(time * 2.1) * 0.06;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 86, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Subtle animated emerald alchemy pulse in East Lab
  if (rectOverlap(camX, camY, viewW, viewH, 2190, cy - 130, 270, 260)) {
    ctx.save();
    ctx.strokeStyle = '#4dff91';
    ctx.globalAlpha = 0.14 + Math.sin(time * 3.0) * 0.08;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(2324, cy, 118, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Subtle animated frost-blue crypt pulse in North Crypt
  if (rectOverlap(camX, camY, viewW, viewH, cx - 140, 100, 280, 280)) {
    ctx.save();
    ctx.strokeStyle = '#6ec6ff';
    ctx.globalAlpha = 0.12 + Math.sin(time * 2.4 + 1.2) * 0.06;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, 236, 108, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawPillar(ctx, p) {
  const { x, y, w, h, kind } = p;
  const topHeight = Math.round(h * 0.56);
  const faceHeight = h - topHeight;

  // Cast shadow on floor
  ctx.fillStyle = 'rgba(10, 6, 18, 0.45)';
  ctx.fillRect(x + 8, y + h - 8, w + 4, 20);

  // Dark pixel outline shell
  ctx.fillStyle = OUTLINE;
  ctx.fillRect(x - 2, y - 14, w + 4, h + 16);

  // Color theme per chamber
  let topCol = '#5c5273';
  let topHi = '#7c7099';
  let faceCol = '#3f3654';
  let trimCol = '#c9933c';

  if (kind === 'crypt') {
    topCol = '#4f5d73';
    topHi = '#70829e';
    faceCol = '#343e4f';
    trimCol = '#84b4d9';
  } else if (kind === 'armory') {
    topCol = '#614d54';
    topHi = '#876d76';
    faceCol = '#423339';
    trimCol = '#d98a5b';
  } else if (kind === 'mossy') {
    topCol = '#4a5459';
    topHi = '#6b787d';
    faceCol = '#31393d';
    trimCol = '#5fa365';
  }

  // Raised 3/4 top cap
  ctx.fillStyle = topCol;
  ctx.fillRect(x, y - 12, w, topHeight + 12);
  ctx.fillStyle = topHi;
  ctx.fillRect(x + 2, y - 10, w - 4, 6);
  ctx.fillRect(x + 2, y - 10, 4, topHeight + 6);

  // Inner carved square on cap
  ctx.strokeStyle = 'rgba(20, 16, 28, 0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 10, y - 2, w - 20, topHeight - 8);

  // Vertical front stone face
  ctx.fillStyle = faceCol;
  ctx.fillRect(x, y + topHeight, w, faceHeight);
  // Subtle brick horizontal seam
  ctx.fillStyle = 'rgba(18, 12, 26, 0.55)';
  ctx.fillRect(x, y + topHeight + Math.floor(faceHeight * 0.5), w, 2);
  // Accent trim band
  ctx.fillStyle = trimCol;
  ctx.fillRect(x + 4, y + topHeight + 2, w - 8, 4);

  // Mossy tufts on mossy/crypt pillars
  if (kind === 'mossy' || kind === 'crypt') {
    ctx.fillStyle = '#4e8a52';
    ctx.fillRect(x + 6, y + h - 8, 10, 6);
    ctx.fillRect(x + w - 16, y - 8, 12, 5);
  }
}

export function drawDungeonObstacles(ctx, dungeon, camX, camY, viewW, viewH, time = 0) {
  const pad = 96;
  const vx = camX - pad;
  const vy = camY - pad;
  const vw = viewW + pad * 2;
  const vh = viewH + pad * 2;

  // Draw visible solid stone pillars
  for (let i = 0; i < dungeon.pillars.length; i++) {
    const p = dungeon.pillars[i];
    if (rectOverlap(vx, vy, vw, vh, p.x, p.y - 16, p.w, p.h + 24)) {
      drawPillar(ctx, p);
    }
  }

  // Draw visible flickering wall/pillar torches
  for (let i = 0; i < dungeon.torches.length; i++) {
    const t = dungeon.torches[i];
    if (t.x >= vx && t.x <= vx + vw && t.y >= vy && t.y <= vy + vh) {
      drawTorch(ctx, t, time);
    }
  }
}

export function drawDungeonLighting(ctx, dungeon, camX, camY, viewW, viewH, time = 0, playerX = dungeon.width / 2, playerY = dungeon.height / 2) {
  ctx.save();

  // 1) Warm flickering torchlight pools (additive glow — keeps gameplay bright & readable!)
  ctx.globalCompositeOperation = 'lighter';
  const pad = 240;
  for (let i = 0; i < dungeon.torches.length; i++) {
    const t = dungeon.torches[i];
    if (t.x < camX - pad || t.x > camX + viewW + pad || t.y < camY - pad || t.y > camY + viewH + pad) {
      continue;
    }
    const flick = 1 + Math.sin(time * 9.5 + t.phase) * 0.06 + Math.cos(time * 15 + t.phase) * 0.04;
    const rad = (t.radius || 200) * flick;
    const grad = ctx.createRadialGradient(t.x, t.y - 8, 8, t.x, t.y - 8, rad);
    grad.addColorStop(0, 'rgba(255, 175, 85, 0.16)');
    grad.addColorStop(0.45, 'rgba(255, 110, 45, 0.075)');
    grad.addColorStop(1, 'rgba(255, 90, 30, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(t.x, t.y - 8, rad, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle warm lantern aura around the player
  const pGrad = ctx.createRadialGradient(playerX, playerY, 16, playerX, playerY, 210);
  pGrad.addColorStop(0, 'rgba(255, 232, 190, 0.08)');
  pGrad.addColorStop(1, 'rgba(255, 220, 170, 0)');
  ctx.fillStyle = pGrad;
  ctx.beginPath();
  ctx.arc(playerX, playerY, 210, 0, Math.PI * 2);
  ctx.fill();

  // 2) Soft atmospheric dark-purple edge vignette (preserves crisp center visibility)
  ctx.globalCompositeOperation = 'source-over';
  const vCx = camX + viewW * 0.5;
  const vCy = camY + viewH * 0.5;
  const outerR = Math.hypot(viewW, viewH) * 0.62;
  const innerR = Math.min(viewW, viewH) * 0.34;
  const vig = ctx.createRadialGradient(vCx, vCy, innerR, vCx, vCy, outerR);
  vig.addColorStop(0, 'rgba(14, 10, 26, 0)');
  vig.addColorStop(0.65, 'rgba(14, 10, 26, 0.16)');
  vig.addColorStop(1, 'rgba(10, 7, 20, 0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(camX, camY, viewW, viewH);

  ctx.restore();
}
