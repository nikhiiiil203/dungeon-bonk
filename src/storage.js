// Persistent localStorage wrapper for Dungeon Bonk with safe fallbacks and validation

import { CUSTOMIZATION_OPTIONS, DEFAULT_CUSTOMIZATION } from './config.js';

const STORAGE_KEYS = {
  customization: 'dungeon_bonk_customization_v1',
  stats: 'dungeon_bonk_stats_v1',
  muted: 'dungeon_bonk_muted_v1'
};

const MAX_NAME_LENGTH = 16;

const DEFAULT_STATS = Object.freeze({
  bestScore: 0,
  bestTime: 0,
  bestLevel: 0,
  totalGold: 0,
  runs: 0,
  muted: false
});

const memoryFallback = new Map();

function getStorage() {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Accessing localStorage can throw in restricted contexts.
  }
  return null;
}

function readRaw(key) {
  const storage = getStorage();
  if (storage) {
    try {
      const value = storage.getItem(key);
      if (value !== null) {
        memoryFallback.set(key, value);
      }
      return value;
    } catch {
      // Fall through to in-memory fallback.
    }
  }
  return memoryFallback.has(key) ? memoryFallback.get(key) : null;
}

function writeRaw(key, value) {
  const serialized = String(value);
  memoryFallback.set(key, serialized);
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(key, serialized);
    } catch {
      // Ignore quota or privacy mode errors; memory fallback already holds the value.
    }
  }
}

function readJSON(key) {
  const raw = readRaw(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeJSON(key, data) {
  try {
    writeRaw(key, JSON.stringify(data));
  } catch {
    // Ignore serialization errors.
  }
}

function pickValidId(value, options, fallback) {
  if (typeof value !== 'string') return fallback;
  return options.some(item => (typeof item === 'string' ? item === value : item.id === value))
    ? value
    : fallback;
}

function sanitizeName(value) {
  if (typeof value !== 'string') return DEFAULT_CUSTOMIZATION.name;
  const cleaned = value.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH).trim();
  return cleaned.length > 0 ? cleaned : DEFAULT_CUSTOMIZATION.name;
}

function sanitizeCustomization(input) {
  const raw = input && typeof input === 'object' ? input : {};
  return {
    name: sanitizeName(raw.name),
    outfit: pickValidId(raw.outfit, CUSTOMIZATION_OPTIONS.outfits, DEFAULT_CUSTOMIZATION.outfit),
    skin: pickValidId(raw.skin, CUSTOMIZATION_OPTIONS.skins, DEFAULT_CUSTOMIZATION.skin),
    hat: pickValidId(raw.hat, CUSTOMIZATION_OPTIONS.hats, DEFAULT_CUSTOMIZATION.hat),
    cape: pickValidId(raw.cape, CUSTOMIZATION_OPTIONS.capes, DEFAULT_CUSTOMIZATION.cape),
    starter: pickValidId(raw.starter, CUSTOMIZATION_OPTIONS.starters, DEFAULT_CUSTOMIZATION.starter)
  };
}

function toNonNegativeNumber(value, fallback = 0) {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return num;
}

function sanitizeStats(input, mutedOverride) {
  const raw = input && typeof input === 'object' ? input : {};
  const muted = typeof mutedOverride === 'boolean' ? mutedOverride : Boolean(raw.muted);
  return {
    bestScore: Math.floor(toNonNegativeNumber(raw.bestScore, 0)),
    bestTime: toNonNegativeNumber(raw.bestTime, 0),
    bestLevel: Math.floor(toNonNegativeNumber(raw.bestLevel, 0)),
    totalGold: Math.floor(toNonNegativeNumber(raw.totalGold, 0)),
    runs: Math.floor(toNonNegativeNumber(raw.runs, 0)),
    muted
  };
}

export function loadCustomization() {
  const stored = readJSON(STORAGE_KEYS.customization);
  return sanitizeCustomization(stored);
}

export function saveCustomization(cust) {
  const sanitized = sanitizeCustomization(cust);
  writeJSON(STORAGE_KEYS.customization, sanitized);
}

export function loadMuted() {
  const raw = readRaw(STORAGE_KEYS.muted);
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  const stats = readJSON(STORAGE_KEYS.stats);
  if (stats && typeof stats.muted === 'boolean') {
    return stats.muted;
  }
  return false;
}

export function saveMuted(muted) {
  const flag = Boolean(muted);
  writeRaw(STORAGE_KEYS.muted, flag ? 'true' : 'false');
  const storedStats = readJSON(STORAGE_KEYS.stats);
  if (storedStats && typeof storedStats === 'object') {
    writeJSON(STORAGE_KEYS.stats, sanitizeStats(storedStats, flag));
  }
}

export function loadStats() {
  const stored = readJSON(STORAGE_KEYS.stats);
  const mutedRaw = readRaw(STORAGE_KEYS.muted);
  const mutedOverride = mutedRaw === 'true' || mutedRaw === '1'
    ? true
    : mutedRaw === 'false' || mutedRaw === '0'
      ? false
      : undefined;
  return sanitizeStats(stored || DEFAULT_STATS, mutedOverride);
}

export function saveStats(stats) {
  const sanitized = sanitizeStats(stats);
  writeJSON(STORAGE_KEYS.stats, sanitized);
  writeRaw(STORAGE_KEYS.muted, sanitized.muted ? 'true' : 'false');
}

export function recordRunResult(result) {
  const data = result && typeof result === 'object' ? result : {};
  const prev = loadStats();
  const score = Math.floor(toNonNegativeNumber(data.score, 0));
  const time = toNonNegativeNumber(data.time, 0);
  const level = Math.floor(toNonNegativeNumber(data.level, 0));
  const gold = Math.floor(toNonNegativeNumber(data.gold, 0));

  const updated = {
    bestScore: Math.max(prev.bestScore, score),
    bestTime: Math.max(prev.bestTime, time),
    bestLevel: Math.max(prev.bestLevel, level),
    totalGold: prev.totalGold + gold,
    runs: prev.runs + 1,
    muted: prev.muted
  };

  saveStats(updated);
  return updated;
}
