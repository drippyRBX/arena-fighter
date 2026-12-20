# AREAS OF DOOM

Small, clean 1v1 arena fighter — AREAS OF DOOM. Canvas 960x540, fixed-step 60Hz sim, no framework.
Real sprite-sheet models (Style C) reused from Anime Pixel Dungeon assets, packed
into two small atlases in `assets/` (fighters 480KB, decor 148KB). No emoji objects.

## Play
- Pick 1 of 6 fighters: Sun God, Fox Sage, Death, Krampus, Swordsman, Flame Cook.
  Signature looks stay recognizable with small original tweaks to names/colors/details.
- **FIGHT CPU** — solo vs AI, works fully offline.
- **CREATE ROOM / JOIN** — online 1v1 with a 5-letter room code.
- **Accounts** — username + password (synthetic `@areasofdoom.game` email, stays
  logged in). Guest play always allowed. Profile picture + banner upload from
  the phone gallery (any image; GIFs stay animated up to 750KB, photos are
  cropped/compressed), or pick a fighter model. Wins/losses/main fighter saved
  and shown on the menu, in the online lobby, and next to HP bars.
- Best of 3 rounds, 60s timer, HP bars, KO, victory screen, rematch (CPU).

## Controls
- Phone: left virtual joystick (up = jump, down = block), ATK / ABL / DASH / ULT buttons.
- PC: WASD or arrows, J attack, K ability (projectile), L/Shift dash, S/down block, U ultimate.
- **ULT meter** fills when you deal or take damage. At 100% the ULT button glows:
  tap it for a ~1.5s cutscene (big pose + move name), huge special-move damage,
  screen shake, and an 8s transformation (aura, bigger sprite, +speed/+damage).

## Online (Firebase Firestore, host-authoritative)
Reuses Firebase project `anime-pixel-dungeon-b5a49`, collection `arenaRooms`.
Host simulates the match; guest sends inputs (~12/s), host sends snapshots (~12/s).
Accounts use Email/Password auth (must be enabled in Firebase Auth) with
synthetic `@areasofdoom.game` emails — no real inbox, so no email reset.
Profiles live in Firestore `arenaPlayers/{uid}`; username claims in
`arenaUsernames/{name}`. Guests use anonymous auth for rooms if available.

**Required Firestore rules** (add to the project's rules, then Publish):
```
match /arenaRooms/{code} {
  allow read, create, update: if true;
  allow delete: if false;
}
match /arenaPlayers/{uid} {
  allow read: if true;
  allow create, update: if request.auth != null && request.auth.uid == uid;
  allow delete: if false;
}
match /arenaUsernames/{name} {
  allow read: if true;
  allow create: if request.auth != null && request.resource.data.uid == request.auth.uid;
  allow update, delete: if false;
}
```
Tighten later (e.g. `if request.auth != null` with Anonymous sign-in enabled).
Until rules allow it, room create/join will show a clear error; CPU mode is unaffected.
Note: the authorized-domains list in Firebase Auth may need the deploy domain added
if anonymous auth is used.

## Deploy
Static site — upload the whole folder to GitHub Pages (new repo, e.g. `arena-fighter`)
or any static host. No build step. Give Rizz a fresh `?v=N` link after deploys.

## Test
`node test/game.test.mjs` — movement, hitboxes, ability projectile, block, KO/rounds,
room codes, CPU input, snapshot roundtrip, ult meter/cutscene/transformation,
account username/email/credential validation.

## Known limits (honest)
- Online sync is ~12 updates/s with no interpolation on the guest yet — playable,
  but guest view will feel steppier than host. Not yet tested with two real devices.
- Attack/ability timing uses setTimeout delays inside the sim (host-side only).
- No sound yet. No character balance pass beyond basic stat differences.

## Clean HD rebuild (Dec 20, 2026)
- New clean HD 2D anime fighters (NOT pixelated, smooth rendering):
  Sun God, Fox Sage, Death, Swordsman — 8 frames each
  (idle/run/jump/punch/kick/ability/hurt/victory) sliced/chroma-keyed from
  green-screen sheets into `assets/fighters-hd.webp` (320px cells, 1.2MB).
- **Krampus + Flame Cook HD sheets PENDING** (image generation limit) —
  they still use old small art, flagged "HD art pending" in-game.
- Movement: run pose + bob, jump frame, dash, punch→kick attack frames,
  ability frame, hurt/victory, facing flip, idle breathing bob.
- **Ult cinematic (no slide-in portrait):** charge zoom on attacker →
  full-screen action scene (Sun God uses approved punch-down cinematic art
- Ult cinematic is fully animated: the fighter leaps/rises, winds up, dives onto the opponent (Sun God sky punch-down, Fox Sage dash barrage, Death scythe dive, Swordsman spinning slash rush, Krampus sack slam, Flame Cook dive kick), camera zooms/pans following, speed lines, afterimages, impact shockwave/debris, then lands and transforms. No static picture overlay.
- Canvas is responsive letterboxed (uniform scale, internal resolution matches display x DPR): arena/characters never stretched or smushed in portrait or landscape.
  impact flash, shockwave rings, debris, opponent hurt frame, move banner.
  Then 8s transformation.
- Playable movement sample: `areas-of-doom-movement-sample.html`
  (standalone, joystick + WASD, 4 HD fighters, dummy, ult starts full).

## Unlocks — NO summoning
- Sun God free (+300 starter gems). Fox Sage 500 gems, Swordsman 800,
  Flame Cook 1,200. Death + Krampus are hard quest-line unlocks
  (Death: 10 wins + 5 ults; Krampus: 15 wins + 3,000 damage).
- Earn gems: win +150, loss +40, daily +100, quests (wins/damage/ults/
  matches) claimable in QUESTS. Progress saves locally for guests and to
  the account profile when logged in.

## Codes + Owner
- CODES: redeem codes for gems and/or character unlock. Codes stored only
  as SHA-256 hashes in Firestore `arenaCodes/{hash}` with max uses + expiry;
  each player can redeem a code once (tracked in profile).
- Owner: username **rizz** claims `arenaMeta/owner` on first login
  (first-claim wins). Owner sees OWNER panel: create any code, any gems /
  character reward, max uses, expiry days. Random code if left blank.

**Extra Firestore rules needed:**
```
match /arenaCodes/{hash} {
  allow read, update: if true;
  allow create: if request.auth != null;
  allow delete: if false;
}
match /arenaMeta/{doc} {
  allow read: if true;
  allow create: if request.auth != null;
  allow update, delete: if false;
}
```
Honest limit: without a server, code creation/owner checks are client-side —
rules above let any signed-in user create a code doc if they know the API.
Tighten `arenaCodes` create + `arenaMeta` to the Owner uid once claimed:
`allow create: if request.auth != null && request.auth.uid == "<owner-uid>";`

## Bug audit (Dec 20)
Fixed: green-key color overflow, neighbor-frame fragments, attack landing
during pause/after KO, room-code collision overwrite, guest snapshot missing
animation state, match rewards double-count, locked fighter selectable,
pixelated rendering everywhere. Tests: 38 pass. All `$("id")` refs exist,
zero emoji, local HTTP 200 for all files. Not phone/two-device tested yet.

## Big polish (Dec 20, 2026) — maps, matchmaking, DOOM RATING
- **Bigger landscape arena:** world expanded 960x540 → **1280x720** (uniform
  letterbox, never smushed). Fighters/hitboxes/physics/ult paths scaled up.
- **6 maps** (real generated HD stage art, `assets/maps/*.webp`, ~1.1MB total):
  Sky Islands, Volcanic Doom, Cherry Shrine, Frozen Aurora,
  Desert Colosseum, Neon Rooftop. Map select on menu (CPU + room host pick),
  random map in matchmaking, parallax drift + ambient motes, per-map floor.
- **Animation polish (hide the moving pictures):** frame crossfade between
  poses, eased run/dash/hurt lean, idle breathing, jump stretch, landing
  squash + dust, afterimage trails on dash/ult/fast motion, guest snapshot
  interpolation toward host state.
- **Matchmaking:** MATCHMAKE button → Firestore `arenaQueue`, nearest
  DOOM RATING (window starts ±150, widens the longer you wait), transaction
  claim so two players can't grab the same opponent, auto-created room,
  random map, cancel button, 45s timeout → prompt to fight CPU. Guests and
  accounts both queue.
- **DOOM RATING:** chess-style elo, **starts at 1200**, K=32, online matches
  only (CPU doesn't move it). Tiers: Rookie/Bronze/Silver (1200)/Gold/
  Platinum/Diamond/Grand Doom/DOOM GOD. Shown on menu, profile, victory
  screen (+/- delta), and LEADERBOARD (top 20 from `arenaPlayers`).
  Saved locally for guests, to account profile when logged in.
  Honest limit: rating is client-reported (no server) — fine for friends,
  not cheat-proof.

**Extra Firestore rules needed:**
```
match /arenaQueue/{uid} {
  allow read: if true;
  allow create, update, delete: if request.auth != null;
}
```
(Leaderboard reads `arenaPlayers`, already allowed. Rating field rides in
the existing profile doc — no new rule.)

## Deploy file list (publish)
- `index.html`, `game.js`, `style.css`, `README.md`
- `assets/fighters-hd.webp`, `assets/decor.webp`
- `assets/maps/sky-islands.webp`, `assets/maps/volcanic-doom.webp`,
  `assets/maps/cherry-shrine.webp`, `assets/maps/frozen-aurora.webp`,
  `assets/maps/desert-colosseum.webp`, `assets/maps/neon-rooftop.webp`
- Publish ALL Firestore rules blocks in this README (rooms, players,
  usernames, codes, meta, queue) in project `anime-pixel-dungeon-b5a49`.
- Not needed for deploy: `areas-of-doom-sample.html`,
  `areas-of-doom-movement-sample.html`, `assets/fighters.webp`,
  `assets/ult-sungod.webp`, `test/`.

Tests: `node test/game.test.mjs` — **88 pass, 0 fail** (adds maps, rating
math/tiers, matchmaking window, smooth-pose lean/squash). All `$("id")`
refs exist, zero emoji. Not phone/two-device tested yet.

## Rotation, chat/DMs/staff, difficulty/techs (Dec 20, 2026) — deploy ?v=2
- **ROTATE SCREEN** (menu + pause): fullscreen + `screen.orientation.lock("landscape")`
  where allowed; pressing again unlocks/exits. Fallback prompt "Turn your phone
  sideways" (arena model icon + animated phone model, ROTATE NOW / PLAY ANYWAY) —
  iPhone Safari can't lock orientation, portrait letterbox still works.
- **FLIP CONTROLS** (menu + pause, saved `aod_flip_controls`): joystick right,
  buttons left.
- Landscape auto-suggested once ever on first match start in portrait
  (`aod_rotate_suggested`), dismissible.
- **Global chat** (`arenaChat`): realtime last 60, 240-char cap, role tags
  (OWNER/ADMIN), tap name/DM button to DM, block/unblock (blocked hidden),
  staff + author can delete. Guests can read; log in to send. Muted/banned can't send.
- **DMs** (`arenaDMs`): inbox threads, conversation, block. Rules below make
  DMs readable ONLY by the two participants — staff/Owner cannot read others' DMs.
- **OWNER MENU** (Rizz): code maker (existing), all players list, grant
  gems (up to 1,000,000) / characters, ban (1h/1d/7d/forever + reason) / unban,
  mute 1h / unmute, promote/demote admins.
- **ADMIN MENU** (admins Rizz picks): all players, grant gems (cap 1,000) /
  characters, ban/mute regular players only, chat delete. Admins can NEVER
  ban/mute/grant against Owner or other admins, and can't promote (enforced in
  `canModerate` + rules below). Owner can't ban self. Banned players can't
  start matches or chat; standing re-read before chat/DM/staff actions.
- Role/ban/mute/block fields live on `arenaPlayers/{uid}`:
  `role` ("player"/"admin"), `bannedUntil` (-1 = forever), `banReason`,
  `mutedUntil`, `blocked` [uids]. Owner is `arenaMeta/owner` uid (username rizz claims).
- **Room share:** CREATE ROOM shows a big room-code card with COPY CODE and
  SHARE (Web Share API, clipboard fallback); shared link `?room=CODE` prefills JOIN.
- **Bot difficulty:** Easy/Medium/Hard/Nightmare selectable on menu (saved
  `aod_bot_diff`): reaction time, aggression, block/parry rate, ability/ult use,
  tech use, damage/speed multipliers (Easy .7x dmg, Nightmare 1.28x).
- **Techs** (HELP / TECHS panel in menu + pause): dash-cancel (dash out of
  attack/ability), air dash (once per jump), parry (fresh block tap as hit
  lands: zero damage, attacker staggered, +meter), combo counter (HUD +
  "N HITS!", resets when hit/after 2.2s), wall bounce (hard knockback into
  arena edge bounces back +3 damage). Hard/Nightmare bots use techs too.
- Tests: **117 pass, 0 fail** (adds rotation helpers, moderation matrix,
  parry/combo/dash-cancel/air-dash/wall-bounce, difficulty, share text).
  All `$("id")` refs exist, zero emoji. Not phone/two-device tested yet.

**Extra Firestore rules needed (chat/DMs/staff) — add + Publish:**
```
function isOwner() {
  return request.auth != null &&
    exists(/databases/$(database)/documents/arenaMeta/owner) &&
    get(/databases/$(database)/documents/arenaMeta/owner).data.uid == request.auth.uid;
}
function myRole() {
  return get(/databases/$(database)/documents/arenaPlayers/$(request.auth.uid)).data.role;
}
function isAdmin() { return request.auth != null && myRole() == "admin"; }
function isStaff() { return isOwner() || isAdmin(); }

match /arenaChat/{msg} {
  allow read: if true;
  allow create: if request.auth != null && request.resource.data.uid == request.auth.uid
    && request.resource.data.text.size() <= 240;
  allow update: if false;
  allow delete: if request.auth != null &&
    (resource.data.uid == request.auth.uid || isStaff());
}
match /arenaDMs/{msg} {
  // Private: only the two participants can read. Staff/Owner get NO access.
  allow read: if request.auth != null &&
    (resource.data.from == request.auth.uid || resource.data.to == request.auth.uid);
  allow create: if request.auth != null && request.resource.data.from == request.auth.uid
    && request.resource.data.text.size() <= 240;
  allow update: if request.auth != null && resource.data.to == request.auth.uid;
  allow delete: if request.auth != null &&
    (resource.data.from == request.auth.uid || resource.data.to == request.auth.uid);
}
match /arenaPlayers/{uid} {
  allow read: if true;
  allow create: if request.auth != null && request.auth.uid == uid;
  // Self edits own profile; Owner edits anyone; Admin edits regular players
  // only (never Owner/admins) and can never change role.
  allow update: if request.auth != null && (
    request.auth.uid == uid ||
    isOwner() ||
    (isAdmin() && resource.data.role == "player" &&
     request.resource.data.role == resource.data.role)
  );
  allow delete: if false;
}
```
Note: the `arenaPlayers` block above REPLACES the earlier one. Helper
functions go inside `service cloud.firestore { match /databases/{database}/documents { ... } }`.
Honest limits: chat has no profanity filter/rate limit yet; mute/ban checks are
client-enforced for gameplay (rules stop staff abuse + DM snooping, but a
modified client could still post — tighten create rules with banned/muted
lookups if needed); admin gem cap is client-enforced.

## Landscape arena menu (Dec 20, 2026) — deploy ?v=3
- Main menu redesigned as a **16:9 landscape stage** (like an actual arena
  game), replacing the cramped portrait stack from Rizz's screenshot.
  Selected map art is full-bleed behind the menu; the selected fighter stands
  **big in the center with animated idle** (persistent hero, breathing bob,
  spotlight) and changes when you pick a different fighter.
- Layout: profile card top-left (banner, pfp, name, wins/losses, gems,
  DOOM RATING, DAILY +100, LOG IN / PROFILE), title top-center, secondary
  rail down the left (CHAT, DMs, CODES, QUESTS, RANKING, OWNER/ADMIN when
  staff, HELP, ROTATE, FLIP CONTROLS — model icons, no emojis), selected
  fighter name/desc/map + status center-left, big play panel right
  (MATCHMAKE, FIGHT CPU, bot difficulty Easy→Nightmare, CREATE ROOM,
  room-code JOIN), bottom dock with the 6-fighter select row and 6-map
  select row. Room-share code card floats over the stage.
- **Portrait:** the same rectangular 16:9 stage is letterboxed (scaled,
  never stretched, never a vertical stack) with a "Rotate for the full
  arena menu" hint + ROTATE button above it; everything stays tappable.
  Landscape fills the screen.
- Smooth transitions: menu fade/scale-in, button hover lift, fighter/map
  card hover + selected lift. `prefers-reduced-motion` respected.
- All previous features kept and reachable from the stage (accounts,
  profile/banner, codes, quests, leaderboard, chat/DMs, owner/admin,
  difficulty, room codes, daily, flip controls, help/techs).
- `menuStageSize(vw,vh)` pure helper + tests. Tests: **128 pass, 0 fail**.
  All `$("id")` refs exist, no duplicate ids, zero emoji, local HTTP 200.
  Not phone-verified yet (no headless browser in VM) — Rizz's phone check
  is the real proof, especially portrait tap sizes.
- Deploy: `index.html`, `game.js`, `style.css`, `README.md` (assets
  unchanged, no new Firestore rules). Give Rizz `?v=3`.

## Grounding + animation polish (Dec 20, 2026) — deploy ?v=4 (includes v3 menu)
Rizz: fighters floated instead of standing on the ground, and the animation
read as "moving pictures". Root causes fixed:
- **Feet planted:** measured every atlas frame's alpha bbox — feet sit at
  y=316 of the 320px cell. Drawing now anchors there (`footAnchor`), trimming
  the empty padding under the feet. Idle no longer bobs the whole sprite up;
  instead weight shifts side to side with feet planted + breathing scale
  anchored at the feet.
- **Per-map floor line:** each map has its own `floorY` (614–622); the floor
  strip, map art, grounded fighter baseline, landing dust and ult impact
  rings all align to it. Grounded baseline blends out as a fighter jumps.
- **Contact shadows:** pinned to the floor under the feet (they used to follow
  the fighter into the air), with a darker core; shadow shrinks and fades as
  jump height grows (`contactShadow`).
- **In-between motion:** longer eased crossfade between poses (~170ms,
  smoothstep, slight slide), procedural skew bend, sprite drawn in horizontal
  bands with the top swaying more than the feet (hair/cloth lag illusion),
  attack/ability anticipation (wind back) -> strike -> follow-through, hurt
  recoil, run lean + stride dust on each footfall, landing squash, jump
  stretch — all eased with real frame time.
- **60fps interpolation:** render positions interpolate between fixed 60Hz
  sim steps, so motion is smooth on any refresh rate; guest snapshot
  interpolation kept.
- Tests: **138 pass, 0 fail** (10 new: foot anchor, per-map floor, contact
  shadow, idle weight shift, anticipation, recoil/skew, run sway). All
  `$("id")` refs exist, zero emoji. Not phone-verified yet.
- Deploy: `index.html`, `game.js`, `style.css`, `README.md` (assets
  unchanged, no new Firestore rules). Give Rizz `?v=4`.
