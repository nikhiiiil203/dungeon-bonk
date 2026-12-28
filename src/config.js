// Single source of truth for Dungeon Bonk configuration & data definitions

export const WORLD = {
  WIDTH: 2600,
  HEIGHT: 2000,
  TILE: 48,
  WALL_THICKNESS: 64
};

export const RUN = {
  MINI_BOSS_1_TIME: 90,   // 1:30 Giant Zombie Brute
  MINI_BOSS_2_TIME: 210,  // 3:30 Elder Hex Witch
  FINAL_BOSS_TIME: 300,   // 5:00 Dungeon Warden
  MAX_WEAPONS: 5,
  MAX_WEAPON_LEVEL: 5,
  MAX_PASSIVE_LEVEL: 5
};

export const PLAYER_BASE = {
  RADIUS: 15,
  SPEED: 225,
  MAX_HP: 120,
  DASH_SPEED: 620,
  DASH_DURATION: 0.18,
  DASH_COOLDOWN: 1.05,
  JUMP_DURATION: 0.48,
  JUMP_COOLDOWN: 1.35,
  JUMP_HEIGHT: 56,
  SLAM_RADIUS: 125,
  SLAM_DAMAGE: 38,
  SLAM_KNOCKBACK: 460,
  MAGNET_RADIUS: 105,
  INVULN_HIT: 0.55
};

export const CUSTOMIZATION_OPTIONS = {
  starters: ['bat', 'sword'],
  outfits: [
    { id: 'crimson', label: 'Crimson', primary: '#c94046', secondary: '#7a2228', accent: '#f0b85a' },
    { id: 'cobalt', label: 'Cobalt', primary: '#3d74c7', secondary: '#214275', accent: '#e8d9a8' },
    { id: 'emerald', label: 'Emerald', primary: '#38986b', secondary: '#1f593e', accent: '#f2ca63' },
    { id: 'amethyst', label: 'Amethyst', primary: '#8952b8', secondary: '#4d2b6d', accent: '#9df0e8' },
    { id: 'obsidian', label: 'Obsidian', primary: '#3d3c47', secondary: '#1e1d24', accent: '#ff7847' },
    { id: 'gold', label: 'Sunforged', primary: '#d49a31', secondary: '#7d5416', accent: '#fff2cc' }
  ],
  skins: [
    { id: 'fair', label: 'Fair', color: '#f3cfb3', shade: '#d4a182' },
    { id: 'warm', label: 'Warm', color: '#e2b086', shade: '#b88259' },
    { id: 'tan', label: 'Tan', color: '#c48658', shade: '#925d39' },
    { id: 'deep', label: 'Deep', color: '#875438', shade: '#5e3622' },
    { id: 'goblin', label: 'Moss', color: '#7eb36a', shade: '#4f7a41' },
    { id: 'ghost', label: 'Pale', color: '#c9d7e0', shade: '#8ea2b0' }
  ],
  hats: [
    { id: 'helm', label: 'Knight Helm' },
    { id: 'wizard', label: 'Wizard Hat' },
    { id: 'bandana', label: 'Bandana' },
    { id: 'crown', label: 'Crown' },
    { id: 'spikes', label: 'Spiky Hair' },
    { id: 'hood', label: 'Rogue Hood' }
  ],
  capes: [
    { id: 'ember', label: 'Ember', color: '#e04f3e', trail: '#ffae42' },
    { id: 'royal', label: 'Royal', color: '#4578db', trail: '#8be9fd' },
    { id: 'venom', label: 'Venom', color: '#52c462', trail: '#b7ff70' },
    { id: 'void', label: 'Void', color: '#9c4ce0', trail: '#f08cff' },
    { id: 'frost', label: 'Frost', color: '#c7e3f5', trail: '#ffffff' },
    { id: 'shadow', label: 'Shadow', color: '#2b2933', trail: '#766f8f' }
  ]
};

export const DEFAULT_CUSTOMIZATION = {
  name: 'Bonk Hero',
  outfit: 'crimson',
  skin: 'warm',
  hat: 'helm',
  cape: 'ember',
  starter: 'bat'
};

export const WEAPON_DEFS = {
  bat: {
    id: 'bat',
    name: 'Bonk Bat',
    evolvedName: 'Mega Bonk Bat',
    evolvePassive: 'knockback',
    color: '#d99855',
    evolvedColor: '#ffae42',
    icon: '🏏',
    shortDesc: 'Wide arc knockback that bowls enemies into each other.',
    evolvedDesc: 'Colossal shockwave bat with explosive chain bowling.',
    starter: true,
    base: { damage: 24, cooldown: 0.92, range: 105, arc: Math.PI * 0.95, knockback: 460, count: 1 }
  },
  sword: {
    id: 'sword',
    name: 'Dungeon Sword',
    evolvedName: 'Phantom Blade',
    evolvePassive: 'crit',
    color: '#b8d4e8',
    evolvedColor: '#69f0ff',
    icon: '⚔️',
    shortDesc: 'Fast sweeping slash with sharp critical strikes.',
    evolvedDesc: 'Rapid phantom slashes that launch piercing wave beams.',
    starter: true,
    base: { damage: 20, cooldown: 0.56, range: 112, arc: Math.PI * 0.78, knockback: 185, count: 1 }
  },
  flail: {
    id: 'flail',
    name: 'Spinning Flail',
    evolvedName: 'Inferno Morningstar',
    evolvePassive: 'area',
    color: '#a3a8b8',
    evolvedColor: '#ff6d3b',
    icon: '⛓️',
    shortDesc: 'Heavy spiked ball orbiting around you through crowds.',
    evolvedDesc: 'Orbiting blazing morningstars scorching everything near you.',
    starter: false,
    base: { damage: 15, cooldown: 0.1, range: 86, knockback: 150, count: 1, orbitSpeed: 3.1, orbRadius: 15 }
  },
  hammer: {
    id: 'hammer',
    name: 'Cursed Hammer',
    evolvedName: 'Earthshaker',
    evolvePassive: 'strength',
    color: '#7e66b8',
    evolvedColor: '#c77dff',
    icon: '🔨',
    shortDesc: 'Overhead ground slam creating a stunning shockwave.',
    evolvedDesc: 'Shatters the floor with massive fissure rings & heavy stun.',
    starter: false,
    base: { damage: 46, cooldown: 1.95, range: 122, knockback: 380, stun: 0.75, count: 1 }
  },
  staff: {
    id: 'staff',
    name: 'Fire Staff',
    evolvedName: 'Hex Inferno',
    evolvePassive: 'haste',
    color: '#ff7043',
    evolvedColor: '#ffd166',
    icon: '🔥',
    shortDesc: 'Launches homing fireballs that burst on impact.',
    evolvedDesc: 'Volley of bouncing meteor orbs that chain-detonate.',
    starter: false,
    base: { damage: 27, cooldown: 1.25, range: 460, blastRadius: 56, speed: 390, knockback: 160, count: 1 }
  }
};

export const PASSIVE_DEFS = {
  strength: {
    id: 'strength',
    name: 'Might Tome',
    icon: '💪',
    color: '#e85d5d',
    statLabel: '+16% Damage',
    pairsWith: 'hammer',
    perLevel: 0.16
  },
  haste: {
    id: 'haste',
    name: 'Haste Tome',
    icon: '⚡',
    color: '#f2c94c',
    statLabel: '+12% Attack Speed',
    pairsWith: 'staff',
    perLevel: 0.12
  },
  crit: {
    id: 'crit',
    name: 'Precision Lens',
    icon: '🎯',
    color: '#56ccf2',
    statLabel: '+8% Crit Chance',
    pairsWith: 'sword',
    perLevel: 0.08
  },
  area: {
    id: 'area',
    name: 'Giant Rune',
    icon: '🔮',
    color: '#bb6bd9',
    statLabel: '+14% Area & Range',
    pairsWith: 'flail',
    perLevel: 0.14
  },
  knockback: {
    id: 'knockback',
    name: 'Bonk Gauntlet',
    icon: '🥊',
    color: '#f2994a',
    statLabel: '+22% Knockback',
    pairsWith: 'bat',
    perLevel: 0.22
  },
  speed: {
    id: 'speed',
    name: 'Swift Boots',
    icon: '👢',
    color: '#6fcf97',
    statLabel: '+10% Move Speed',
    pairsWith: null,
    perLevel: 0.10
  },
  maxhp: {
    id: 'maxhp',
    name: 'Vital Heart',
    icon: '❤️',
    color: '#eb5757',
    statLabel: '+28 Max HP & Heal',
    pairsWith: null,
    perLevel: 28
  },
  magnet: {
    id: 'magnet',
    name: 'Lodestone',
    icon: '🧲',
    color: '#64b5f6',
    statLabel: '+35% Pickup Range',
    pairsWith: null,
    perLevel: 0.35
  }
};

export const SHRINE_BUFFS = [
  { id: 'fury', name: 'Shrine of Fury', icon: '🔥', desc: '+18% Damage & +10% Crit for the run.' },
  { id: 'zephyr', name: 'Shrine of Zephyr', icon: '🌪️', desc: '+15% Move Speed & +15% Attack Speed.' },
  { id: 'bastion', name: 'Shrine of Bastion', icon: '🛡️', desc: '+45 Max HP, full heal, & +25% Knockback.' },
  { id: 'harvest', name: 'Shrine of Harvest', icon: '💎', desc: '+40% Pickup Range & pulls all gems now.' }
];

export const ENEMY_DEFS = {
  zombie: {
    id: 'zombie', name: 'Zombie', hp: 32, speed: 68, damage: 9, radius: 14, xp: 8, gold: 1, mass: 1.0, score: 10
  },
  sprinter: {
    id: 'sprinter', name: 'Sprinter Zombie', hp: 22, speed: 128, damage: 11, radius: 12, xp: 12, gold: 2, mass: 0.8, score: 16
  },
  slime: {
    id: 'slime', name: 'Dungeon Slime', hp: 56, speed: 56, damage: 12, radius: 18, xp: 14, gold: 2, mass: 1.3, score: 20, splits: true
  },
  mini_slime: {
    id: 'mini_slime', name: 'Mini Slime', hp: 24, speed: 82, damage: 8, radius: 11, xp: 7, gold: 1, mass: 0.65, score: 8
  },
  ogre: {
    id: 'ogre', name: 'Brute Ogre', hp: 135, speed: 60, damage: 20, radius: 22, xp: 28, gold: 5, mass: 2.3, score: 45, canCharge: true
  },
  witch: {
    id: 'witch', name: 'Hex Witch', hp: 62, speed: 78, damage: 14, radius: 15, xp: 24, gold: 4, mass: 1.0, score: 40, ranged: true
  },
  giant_brute: {
    id: 'giant_brute', name: 'Giant Zombie Brute', hp: 1150, speed: 76, damage: 28, radius: 34, xp: 160, gold: 35, mass: 4.5, score: 350, boss: true, miniBoss: true
  },
  elder_witch: {
    id: 'elder_witch', name: 'Elder Hex Witch', hp: 1950, speed: 86, damage: 26, radius: 30, xp: 240, gold: 50, mass: 3.5, score: 500, boss: true, miniBoss: true
  },
  warden: {
    id: 'warden', name: 'The Dungeon Warden', hp: 3800, speed: 84, damage: 34, radius: 40, xp: 400, gold: 120, mass: 6.0, score: 1200, boss: true, finalBoss: true
  }
};

export function getCustomizationColors(cust) {
  const outfit = CUSTOMIZATION_OPTIONS.outfits.find(o => o.id === cust.outfit) || CUSTOMIZATION_OPTIONS.outfits[0];
  const skin = CUSTOMIZATION_OPTIONS.skins.find(s => s.id === cust.skin) || CUSTOMIZATION_OPTIONS.skins[1];
  const cape = CUSTOMIZATION_OPTIONS.capes.find(c => c.id === cust.cape) || CUSTOMIZATION_OPTIONS.capes[0];
  return { outfit, skin, cape };
}
