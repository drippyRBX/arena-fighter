# AREAS OF DOOM — Smash Fighter (from scratch)

Static site: `index.html`, `style.css`, `logic.js`, `game.js`. No build step. Fighters use **generated Style 1 sprite sheets** (Rizz pick #1): Sun God, Fox Sage, Swordsman, Flame Cook sliced/chroma-keyed into `assets/fighters-style1.webp` (8 frames: idle/run/jump/punch/kick/ability/hurt/victory), feet-anchored, aspect-preserved, frame crossfade + bob/lean motion. **Death + Krampus HD sheets pending** — flagged "HD ART PENDING" in-game, vector fallback until generated. Maps use quality stage art in `assets/maps/*.webp` as parallax backdrop; you fight **on the actual map ground** — each of the 6 maps is a long (2600-wide) grounded terrain with its own shape/material (grass hills, lava cracks, shrine terraces, ice drifts, sand dunes, neon rooftop), **no floating platforms**, and past either cliff edge there is no ground so fighters fall off to the blast zone. Smash camera follows both fighters and zooms out as they spread across the stage. Animated showcase in FIGHTERS section cycles idle/run/attack/power/ultimate/victory for the selected fighter + all cards; loading screen lineup too.

## Included
- Smash fighter on long grounded maps: % damage, scaling knockback, blast zones, 3 stocks, double jump/recovery, shield, dodge, combos, projectiles.
- Bots Easy/Medium/Hard/Nightmare; online room codes + matchmaking (host-authoritative Firestore polling snapshots ~350ms, guest input docs).
- Gems from battles; gem unlocks (Fox Sage 500, Swordsman 800, Flame Cook 1200); quest-line OP fighters Death (10 wins + 5 ults) and Krampus (15 wins + 3000 damage).
- Each fighter own **longer cinematic ult (3.4s)**: screen darkens + letterbox bars + name banner, charge glow, leap, hover with camera zoom/orbit + slow-mo, dive, slow-mo impact shockwave, land + transformation aura.
- Accounts login/create (synthetic email `@areasofdoom.game`, Firebase project `anime-pixel-dungeon-b5a49`), guest play, profile banner/pfp upload, custom title, overhead name/level/title, tap opponent for profile.
- DOOM RATING elo starts 1200, online only, leaderboard.
- Owner (username `rizz`) draggable panel in menu + battles: grant gems, unlock all, fill ult, give admin, ban/unban. Admin panel limited; admins cannot moderate Owner/admins (logic + rules should enforce).
- Clean sectioned menu: PLAY separate; FIGHTERS / MAPS / SOCIAL / MORE / SHOP own screens. Sprite/model icons, no emojis.
- Login/create screen, sick loading screen, fight loading VS screen, buyable spawn animations + victory animations in SHOP.
- Rotate landscape (fullscreen + orientation lock where allowed), flip controls, mobile joystick/buttons + PC WASD/J/K/L/U.

## Firestore rules to publish (add, do not remove existing)
```
match /doomSmashPlayers/{uid} {
  allow read: if true;
  allow create, update: if request.auth != null && (request.auth.uid == uid
    || get(/databases/$(database)/documents/doomSmashPlayers/$(request.auth.uid)).data.role == "owner"
    || (get(/databases/$(database)/documents/doomSmashPlayers/$(request.auth.uid)).data.role == "admin"
        && resource.data.role == "player"));
  allow delete: if false;
}
match /doomSmashRooms/{code} {
  allow read, create, update: if request.auth != null;
  allow delete: if false;
  match /state/{doc} { allow read, create, update: if request.auth != null; allow delete: if false; }
}
match /doomSmashQueue/{uid} {
  allow read: if true;
  allow create, update, delete: if request.auth != null && request.auth.uid == uid;
}
match /doomSmashChat/{id} {
  allow read: if true;
  allow create: if request.auth != null;
  allow update, delete: if false;
}
```
Tighten Owner claim after Rizz registers: only his uid should keep `role:"owner"`.

## Test
`node test/game.test.mjs` — 22 tests pass (unlocks/quests/shop/rating/knockback/shield/double-jump/blast/bot/moderation/XP + showcase/pose blending + Style 1 sprite atlas + long grounded terrain/no platforms/fall-off-edge/slope walking/camera zoom/ult phases).

## Honest limits
- Not phone/two-device verified in VM (no headless browser). Online sync is polling-based, playable lobby-style, not frame-perfect rollback.
- Staff/gem economy is client-reported until rules/server validation tightened.
- No sound yet. Profile images capped 750KB, stored as data URLs.
