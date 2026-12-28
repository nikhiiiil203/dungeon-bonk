# Dungeon Bonk Module Contracts

Every swarm worker owns strictly the files assigned to them. Do NOT edit files outside your ownership. All modules import shared constants from `./config.js`.

## 1. `src/storage.js` (owner: `audio-storage`)
Exports:
- `loadCustomization()` -> object matching `DEFAULT_CUSTOMIZATION`
- `saveCustomization(cust)` -> void
- `loadStats()` -> `{ bestScore, bestTime, bestLevel, totalGold, runs, muted }`
- `saveStats(stats)` -> void
- `recordRunResult({ score, time, level, gold })` -> updated stats object
- `loadMuted()` -> boolean
- `saveMuted(muted)` -> void

## 2. `src/audio.js` (owner: `audio-storage`)
Exports:
- `createAudio(initialMuted = false)` -> controller object:
  - `unlock()` -> unlocks Web Audio context on user gesture
  - `setMuted(muted)` -> void
  - `isMuted()` -> boolean
  - `toggleMute()` -> boolean (new muted state)
  - `startMusic()` -> starts toggleable dark-dungeon chiptune synth loop
  - `stopMusic()` -> stops music loop
  - `playBonk(heavy = false)`
  - `playSlash(crit = false)`
  - `playHammer()`
  - `playFireball()`
  - `playExplosion()`
  - `playSlam()`
  - `playDash()`
  - `playJump()`
  - `playEnemyHit(crit = false)`
  - `playEnemyDeath(boss = false)`
  - `playPlayerHit()`
  - `playWitchZap()`
  - `playCrateBreak()`
  - `playPickup(kind)` (`'xp' | 'gold' | 'heal' | 'magnet' | 'chest'`)
  - `playLevelUp()`
  - `playEvolve()`
  - `playShrineComplete()`
  - `playBossSpawn()`
  - `playVictory()`
  - `playGameOver()`

## 3. `src/sprites.js` (owner: `sprites-world`)
All drawing functions render crisp pixel-art style directly onto a 2D Canvas context centered around `(x, y)` (with optional scale/flip/time).
Exports:
- `drawHero(ctx, x, y, opts)`:
  - `opts`: `{ customization, aimAngle, time, walkPhase, hitFlash, dashing, jumpZ, swingAnim, weaponId, evolved, scale, shieldFlash }`
  - `swingAnim`: `0` (idle) or `{ progress: 0..1, dir: 1|-1, weaponId }`
- `drawEnemy(ctx, enemy, time)`: renders `zombie`, `sprinter`, `slime`, `mini_slime`, `ogre`, `witch`, `giant_brute`, `elder_witch`, `warden` with hit flash, telegraph tint, facing flip, animation bob, shadows, crown/horns/staff/armor.
- `drawProp(ctx, prop, time)`: renders `crate` and `pot` breakables with wobble/damage cracks.
- `drawPickup(ctx, pickup, time)`: renders `xp` (tier `1|2|3`), `gold`, `heal`, `magnet`, `chest`.
- `drawShrine(ctx, shrine, time)`: renders glowing Charge Shrine with progress ring and rune crystal.
- `drawTorch(ctx, torch, time)`: renders wall/pillar torch sconce with animated pixel flame.
- `drawWeaponIcon(ctx, weaponId, x, y, scale, evolved)`: helper to draw pixel weapon icon if needed.

## 4. `src/dungeon.js` (owner: `sprites-world`)
Exports:
- `createDungeon()` -> dungeon object:
  - `{ width, height, wallThickness, rooms, pillars, torches, props, shrines, tiles }`
  - `pillar`: `{ x, y, w, h, kind }` (axis-aligned solid rect)
  - `torch`: `{ x, y, phase, radius }`
  - `prop`: `{ id, x, y, radius, hp, maxHp, kind: 'crate'|'pot', hurtTimer, alive }`
  - `shrine`: `{ id, x, y, radius, progress: 0..1, chargeTime, used, pulse }`
- `resolveCircleWorld(x, y, radius, dungeon)` -> `{ x, y, hitWall }` (pushes circle out of outer walls and pillars)
- `isInsideObstacle(x, y, radius, dungeon)` -> boolean
- `findSafeSpawnPoint(dungeon, nearX, nearY, minDist, maxDist, radius)` -> `{ x, y }`
- `damagePropsInCircle(dungeon, x, y, radius, damage, onBreak)` -> number broken (`onBreak(prop)` called once on break)
- `drawDungeonFloor(ctx, dungeon, camX, camY, viewW, viewH, time)` -> renders stone chambers, carpets, moss cracks, corridors, walls.
- `drawDungeonObstacles(ctx, dungeon, camX, camY, viewW, viewH, time)` -> renders pillars & torches & lighting glow.
- `drawDungeonLighting(ctx, dungeon, camX, camY, viewW, viewH, time, playerX, playerY)` -> warm flickering darkness vignette + torchlight pools (keeps gameplay clearly visible and punchy!).

## 5. `src/weapons.js` (owner: `combat-systems`)
Exports:
- `createWeaponSystem()` -> controller:
  - `reset(starterId)` -> resets weapons to level 1 starter
  - `getWeapons()` -> array of `{ id, level, evolved, cooldown, name, evolvedName }`
  - `hasWeapon(id)` -> boolean
  - `getWeapon(id)` -> weapon state or undefined
  - `addOrUpgrade(id)` -> upgrades weapon or adds at level 1
  - `evolveWeapon(id)` -> sets `evolved = true` and boosts stats
  - `canEvolve(id, passives)` -> boolean (`weapon.level >= MAX_WEAPON_LEVEL && !weapon.evolved && (passives[def.evolvePassive] || 0) >= 1`)
  - `getEvolvableIds(passives)` -> array of weapon IDs ready to evolve
  - `getComputedStats(weapon, playerStats)` -> `{ damage, cooldown, range, arc, knockback, count, blastRadius, speed, stun, orbitSpeed, orbRadius }`
  - `triggerPreviewSwing(id)` -> helper optional
  - `update(dt, ctxObj)` where `ctxObj` is:
    `{ player, playerStats, enemies, dungeon, audio, onHitEnemy, onDamageProps, onShake, onHitstop, spawnParticle, spawnFloatingText, onBossCheck }`
    Note: `onHitEnemy(enemy, damage, opts)` where `opts` = `{ isCrit, knockbackX, knockbackY, stun, sourceWeapon, bowling: boolean }`.
  - `draw(ctx, player, time)` -> draws active slash arcs, bat bonks, orbiting flails, hammer shockwaves, fireballs, crescent wave beams, explosions.
  - `getActiveSwingVisual(weaponId)` -> `{ progress, dir, weaponId } | null` for hero sprite animation.

## 6. `src/enemies.js` (owner: `combat-systems`)
Exports:
- `createEnemySystem()` -> controller:
  - `reset()` -> clears enemies, projectiles, puddles, timers, boss flags
  - `enemies` -> live array of enemies
  - `projectiles` -> live array of enemy hex orbs / warden bolts
  - `puddles` -> live array of witch poison puddles
  - `getActiveBoss()` -> current boss enemy or null
  - `spawnBossNow(kind, dungeon, player, audio, spawnFloatingText)` -> spawns `'giant_brute'|'elder_witch'|'warden'`
  - `update(dt, ctxObj)` where `ctxObj` is:
    `{ elapsed, endless, dungeon, player, audio, onPlayerHit, onEnemyDeath, onBossSpawn, spawnParticle, spawnFloatingText, onShake }`
    Handles:
    - Continuous wave pacing escalating over 5 minutes (+ Endless scaling past 300s)
    - Mini-boss 1 (`giant_brute`) at `90s`, Mini-boss 2 (`elder_witch`) at `210s`, Final Boss (`warden`) at `300s`
    - Enemy AI: Zombie shambling, Sprinter bursts, Slime wobble, Ogre telegraphed charge, Witch ranged hex orbs + poison puddles, Giant Brute shockwave leap/charge, Elder Witch hex ring + summon, Dungeon Warden multi-phase attacks (charge + radial bolts + slam ring)
    - Bowling collision damage: when an enemy is flying fast (`bowlingTimer > 0` from Bat/Mega Bonk Bat knockback) and slams into another enemy, deal bowling chain damage to both + sparks + bonus bonk sound!
    - Enemy-enemy separation & obstacle resolution using `resolveCircleWorld`
  - `damageEnemy(enemy, amount, opts, ctxObj)` -> applies damage, knockback, stun, hit flash, floating text, bowling velocity, death + Slime splitting + XP/gold/chest drop callback `onEnemyDeath(enemy, isFinalBoss)`
  - `draw(ctx, time)` -> draws puddles, telegraph rings, enemies (via `drawEnemy`), boss health indicators (small), and enemy projectiles.

## 7. `src/ui.js` (owner: `ui-lobby`)
Exports:
- `createUI(callbacks)`:
  - `callbacks`:
    - `onStart(customization)`
    - `onCustomizationChange(customization)`
    - `onResume()`
    - `onRestart()`
    - `onBackToLobby()`
    - `onToggleMute()`
    - `onSelectLevelUpChoice(choice)`
    - `onSelectShrineBuff(buffId)`
    - `onCloseChestModal()`
    - `onEnterEndless()`
  - Methods:
    - `showLobby(customization, stats)` / `hideLobby()`
    - `setLobbyPreviewStats(stats)`
    - `updateHUD(state)` where `state` has:
      `{ elapsed, endless, hp, maxHp, xp, xpNeeded, level, gold, kills, score, weapons, passives, dashCooldownPct, jumpCooldownPct, activeBoss, muted, shrineHint, heroName }`
    - `showLevelUpModal(choices, currentLevel)` / `hideLevelUpModal()`
      where `choice` is `{ kind: 'evolve'|'weapon'|'passive'|'heal', id, title, icon, color, desc, badge, levelText }`
    - `showShrineModal(buffs)` / `hideShrineModal()`
    - `showChestModal(rewards)` / `hideChestModal()` (`rewards`: array of `{ icon, title, desc, color, badge }`)
    - `showPauseModal(muted)` / `hidePauseModal()`
    - `showVictoryModal(summary)` / `hideVictoryModal()` (`summary`: `{ score, time, level, kills, gold, bestScore, bestTime }`)
    - `showGameOverModal(summary)` / `hideGameOverModal()`
    - `showBanner(text, color, duration)` (floating wave/boss alert banner like `"BOSS: GIANT ZOMBIE BRUTE!"`)
    - `updateMuted(muted)`
    - `destroy()`

## 8. `src/game.js` & `src/main.js` (owner: `engine-main`)
- `src/game.js` exports `createGame(canvas, ui)` with `start()`, `pause()`, `resume()`, `restart()`, `toLobby()`, etc.
- `src/main.js` mounts `createGame` onto `#game-canvas` and wires everything up cleanly.
- Make sure `src/game.js` handles:
  - Responsive canvas sizing with crisp DPR handling
  - Full-screen animated dungeon backdrop visible even behind the lobby overlay
  - `WASD`/Arrows movement, mouse aim (with fallback to movement direction), `Space` Jump & Slam (vertical hop with shadow & landing AoE shockwave), `Shift` Dash (i-frames + cape trail), `P`/`Esc` Pause, `M` Mute
  - Breakable crates/pots dropping XP, gold, heal hearts, or magnets
  - Charge Shrines charging smoothly while standing inside their ring and opening the Shrine Buff modal when full
  - Treasure Chest pickup dropped by mini-bosses/boss opening the Chest modal with instant multi-upgrade/evolution rewards!
  - Smooth level-up queue (if gaining 2 levels at once, show modals sequentially)
  - Juicy hitstop, screen shake, particle bursts, floating damage numbers, cape trail segments
  - Seamless Victory → Endless Mode transition
