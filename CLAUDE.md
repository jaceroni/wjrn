# WJRN Online Radio Network — Claude Code Context

## What this project is
A self-hosted independent internet radio SPA for **radio.jacewonmusic.com**. Three 24/7 streaming stations plus on-demand tribute podcast episodes. Built by Jace (Jacewon) — Creative Director background, deep DJ/radio roots.

---

## Stack
- **React + TypeScript + Vite + Tailwind CSS v4**
- Hosted on **DreamCompute VPS** (Ubuntu), `208.113.165.231`
- **AzuraCast** (Docker) runs the streams and podcast feeds on port 8443
- **Nginx** serves the static SPA and proxies everything else to AzuraCast

---

## Deployment — ALWAYS do this after every code change, no exceptions

```bash
bash deploy.sh
```

This builds locally, rsyncs `dist/` to the VPS, syncs nginx config, and reloads nginx. **Once edits are agreed upon in a session (the user has confirmed the change or asked for it directly), make the edits and then run `deploy.sh` as part of finishing the task — no need to ask for confirmation each time.** Claude Code handles the coding and deployment as one continuous process.

**`deploy.sh` forces world-readable permissions on `dist/` before the rsync** (`find dist ... chmod 755/644`; macOS rsync has no `--chmod`). Added 2026-11-23: an uploaded image arrived with owner-only (600) permissions, rsync `-a` preserved them, and nginx served a 403 for it.

SSH key: `/Users/jacebrown/Dropbox/Jacewon/Radio/newradiokey.pem`  
Web root on server: `/var/www/wjrn-landing`

**Roku app changes (`roku-app/`) — same rule, don't skip it.** After ANY edit under `roku-app/` (components, images, audio, fonts, manifest), immediately rebuild the sideload zip as part of finishing the task, without being asked:
```bash
cd roku-app && rm -f wjrn-roku-channel.zip && zip -r wjrn-roku-channel.zip manifest source components images audio fonts -x ".*"
```
This is the exact artifact the user drags into `http://<roku-ip>` (Development Application Installer) to get the new code onto the device, and from there into the Packager page (`http://<roku-ip>/plugin_package`) to produce the `.pkg` for a Roku Developer Dashboard submission. Producing this zip is not optional busywork to describe — it's a build artifact Claude has every tool needed to generate directly, exactly like `dist/` for the web app. Don't stop at explaining the steps; run them and hand over the file. (Roku TV device IP for this household, if ever needed: `192.168.1.52`.)

---

## Routing

The app is a **client-side SPA** — no React Router. Navigation uses `history.pushState` + a custom `spa-navigate` event so the React tree (and audio stream) never unmounts.

**CRITICAL**: Always use `navigate(path)` from `src/navigate.ts` for internal links. **Never use bare `<a href>` for internal navigation** — it causes a full page reload, destroying the PlayerProvider and stopping any audio playback.

```ts
import { navigate } from "../navigate";
// Usage: onClick={(e) => { e.preventDefault(); navigate("/the-rock-garden"); }}
```

`App.tsx` listens for `popstate` and `spa-navigate` events and swaps the view component without unmounting the tree.

**Navigating must never interrupt whatever's currently playing, on any page.** E.g. if Rock Garden is playing and the user goes to the About page then clicks Home/the logo, playback must keep going — don't add a `stopPlayback()` call to nav-link handlers to "fix" some other homepage-specific issue (tried and reverted 2026-07-24; the actual ask turned out to need a vintage-player preset button instead, not a playback reset tied to navigation).

### URL → Component map
| URL | Component |
|-----|-----------|
| `/` | `AppRetro` → `NebulaHomepage` (main homepage) |
| `/the-rock-garden` | `StationLanding` (stationId: `rock_garden`) |
| `/bridge-city-hang-suite` | `StationLanding` (stationId: `bridge_city`) |
| `/the-golden-boombox` | `StationLanding` (stationId: `golden_boombox`) |
| `/library` | `Library` (record collection, see "Library page" below) |
| `/live` | `Live` (no header; the "jacewon" logo goes home via postMessage so audio survives; it's the `/live-stream/` room in a frame, `?embed=true`; phones get `&popout=true`, TV only). Added 2026-12-22 |

Nginx has explicit `location` blocks for each of these that serve `index.html`.

Two **standalone, non-SPA pages** also live under `public/` and have their own nginx `location` blocks: `/player/` (vintage receiver) and `/live-stream/` (live TV scene + `?popout=true`; see "Live show TV + floating LIVE badge" below). Linking to either from the SPA is a full page load, so open them with `window.open`/`target="_blank"` — never a same-tab navigate while audio is playing (the LIVE badge is the one place that deliberately stops playback first).

---

## Key files

```
src/
├── App.tsx                          # SPA router + PlayerProvider wrapper
├── navigate.ts                      # navigate(path) SPA helper
├── AppRetro.tsx                     # Homepage state management → renders NebulaHomepage
├── types.ts                         # Station, NowPlaying, RadioConfig interfaces
├── index.css                        # Shared keyframes (lava lamp, logo hover, marquee)
├── context/
│   └── PlayerContext.tsx            # ALL audio state — live + on-demand
└── components/
    ├── NebulaHomepage.tsx           # Full homepage UI (hero player embed, station cards, Twitch)
    ├── StationLanding.tsx           # Per-station landing page + on-demand episode feed
    ├── AboutWjrn.tsx                # About WJRN page (team grid)
    ├── MiniPlayer.tsx               # Persistent bottom bar player
    ├── TwitchScheduleRetro.tsx      # Twitch embed + weekly schedule
    └── AudioVisualizer.tsx          # Waveform visualizer component
```

---

## Audio architecture — PlayerContext

`src/context/PlayerContext.tsx` is the **single source of truth for all audio**. Both `AppRetro` and `StationLanding` consume it via `usePlayer()`. It handles:

- Live stream playback (`toggleStation`)
- On-demand episode playback (`playEpisode`)
- Seek controls (`seekBackward`, `seekForward`, `seekToStart`)  
- Azuracast now-playing metadata polling (all stations, every 15s)
- Time tracking for on-demand (`onDemandCurrentTime`, `onDemandDuration`)

### Critical rule — play/pause during on-demand
**Always use `togglePlayback()` for play/pause when on-demand is active.** Using `toggleStation()` clears `onDemandItem` and starts the live stream instead.

```
isOnDemand === true  →  use togglePlayback()
isOnDemand === false →  use toggleStation(stationId)
```

This applies in: `MiniPlayer`, `StationLanding` player card, `NebulaHomepage` phone player.

`MiniPlayer`'s center station logo and its "Go to this station" link both `navigate()` to that station's landing page (logo click was previously dead — fixed 2026-07-24).

### `wantsPlaybackRef` — the guard that makes pause actually stick
Every `<audio>` element created in `toggleStation`/`playEpisode` has an `oncanplay` handler that retries `audio.play()` (needed because the very first `.play()` call right after `.load()` often fails while the stream is still buffering). A live stream keeps buffering — and re-firing `canplay` — even while genuinely paused, so without a guard that retry silently un-pauses playback moments after the user pauses: `audioState` flips back to `"playing"` while whatever set `activeStationId` to `null` (the live-station pause path) never gets told to undo that, leaving the two out of sync (fixed 2026-07-24 — this is what caused MiniPlayer's pause button to "flicker" back to playing, and the vintage player embed to stay stuck showing "paused" with a dead ticker while the VU meter kept moving for real, since `analyserRef` reflects actual audio state, not React state). `wantsPlaybackRef` (a plain ref, not state — it must be readable synchronously inside the `oncanplay` closure) tracks *intent*: set `true` on every play/resume path, `false` on every pause/stop/ended path, and `oncanplay` no-ops unless it's `true`. If you add a new way to start or stop playback, set this ref there too or the same desync can reappear.

That fix alone introduced a second bug (fixed same day): `wantsPlaybackRef` is one ref shared across every `<audio>` element ever created, not per-element. Pause immediately followed by play tears down the old element and creates a new one, but a late `canplay` event can still land on the **old, already-torn-down** element after the ref has flipped back to `true` for the new one — it calls `.play()` on itself (empty `src` after teardown), fails, and its `.catch()` sets global `audioState` to `"error"` a beat after the new element set it to `"connecting"`/`"playing"`, making the just-clicked play button silently do nothing. Every handler in `toggleStation`/`playEpisode` (`onplay`, `onplaying`, `onwaiting`, `oncanplay`, `onerror`, the initial `.play().then()`, and on-demand's `onended`/`ontimeupdate`) now closes over an `isCurrent = () => audioRef.current === audio` check and no-ops if it's no longer the live element. Any new handler added to these audio elements needs the same `isCurrent()` guard, not just the `wantsPlaybackRef` one — they protect against two different races.

### Live-stream stall recovery (added 2026-11-12)
A live HTTP stream can die silently (wifi blip, server restart, TV sleep) with **no** `error`/`ended` event — the UI says "playing", metadata (a separate fetch) keeps flowing, `currentTime` is frozen, and pause→play on the same element does nothing. Fixed in both players: (1) resuming a *live* stream never uses a bare `.play()` — `reconnectLive()` (PlayerContext) / `reconnectStream()` (`public/player/index.html`) re-sets `src` with a cache-busting `?_=` param, `load()`s and plays on the **same element** (keeps the Web Audio graph + `isCurrent()` handlers intact; also lands on the live edge); (2) a 4s-interval watchdog reconnects if playback is supposed to be running but `currentTime` hasn't advanced for ~8s. On-demand episodes are exempt (they resume normally).

### On-demand exports from PlayerContext
```ts
formatTime(seconds)        // exported utility — "1:23:45"
OnDemandItem               // exported type
```

---

## Stations

| stationId | Name | AzuraCast station # | Color | Tailwind class |
|-----------|------|---------------------|-------|----------------|
| `rock_garden` | THE ROCK GARDEN | 2 | `#74b338` | `text-emerald-400` |
| `bridge_city` | BRIDGE CITY HANG SUITE | 4 | `#ff0066` | `text-pink-400` |
| `golden_boombox` | THE GOLDEN BOOMBOX | 3 | `#e2ac00` | `text-yellow-400` |

Stream URLs: `https://radio.jacewonmusic.com/listen/{shortcode}/radio.mp3`

### Podcast RSS feeds (on-demand tributes)
Fetched in `StationLanding.tsx` on mount. Public — no auth required.
- Rock Garden: `https://radio.jacewonmusic.com/public/2/podcast/1f163acc-8bf3-6530-930d-97733b708762/feed`
- Bridge City: `https://radio.jacewonmusic.com/public/4/podcast/1f163af9-33ea-6eb0-a61f-152390e696af/feed`
- Golden Boombox: `https://radio.jacewonmusic.com/public/3/podcast/1f163b5a-9eb7-6bc4-b5cd-43d7c7b481e2/feed`

### Listener counts are fake (intentionally)
Real Azuracast listener totals are low this early on, so `PlayerContext.tsx` overrides them with `fakeListenerCount(stationId)` — a deterministic function of wall-clock time (not `Math.random()` per render), bounded to roughly 50–150, with a different phase per station so they don't move in lockstep. It's a continuous function of time specifically so a page refresh a few seconds or minutes later shows a number close to what was there before, while still drifting naturally over longer stretches. Applied in three places: `INITIAL_METADATA` (module-load fallback), the pre-live mock-tick effect, and the real Azuracast fetch handler (replaces `azStation.listeners.total` outright — real online/offline status and now-playing metadata are untouched, only the listener number is faked). `totalListeners` (sum of the 3 advertised stations, excluding the unlisted `wjrn` default stream) is exposed via context and drives the "Broadcasting (icon) X Listeners" line in the header on all three pages (replaced "Live From California" 2026-07-24).

---

## Design system

**Brand accent**: `#d7b158` (gold) — used for WJRN elements site-wide (updated 2026-07-24 from `#b5945b`; more accessible on dark backgrounds). If you find a stray `#b5945b` it's stale — replace it.
**Body/heading text color**: `#f3ede2`, not stark white and not any other near-white — sitewide, every page, every viewport (changed 2026-07-24 to complement the logo's "Ink" brand-guide color). This took **two passes**: the first pass only replaced literal Tailwind `text-white`/`text-white/NN` classes across every component (`NebulaHomepage`, `StationLanding`, `AboutWjrn`, `HeroQuote`, `MiniPlayer`, `PopoutWidget`, `MobileNavOverlay`, `TwitchScheduleRetro`) with `text-[#f3ede2]`/`text-[#f3ede2]/NN`. A second pass was needed the same day after the user pointed out it wasn't actually complete — `#faf6f0` (a separate off-white already in use for headings in `TwitchScheduleRetro.tsx` and the quote body in `HeroQuote.tsx`, predating this rule and previously documented as "the site's established off-white") and a hardcoded `"#ffffff"` JS fallback string in `MiniPlayer.tsx` (`accentColor`, used when no station has ever been active) were both missed because neither is the literal string `text-white` — **any near-white text color needs to collapse to this one value, not just the Tailwind white utility.** Tailwind supports the slash-opacity modifier on arbitrary hex values already (same pattern as `bg-[#0c0908]/95` elsewhere in this codebase) — an `#f3ede2` at some opacity (e.g. `/60`) is expected to show up in devtools as an 8-digit hex like `#f3ede299` (0x99 ≈ 60%); that's the same color at reduced alpha, not a different stray value. **Scoped to text color only** — `bg-white/NN`, `border-white/NN`, `via-white`/`from-white`/`to-white` (gradient dividers), and the logo's own always-white filter (`.logo-base`, `filter: brightness(0) invert(1)`) were deliberately left untouched. If you add new text color, use `#f3ede2` (or `text-[#f3ede2]/NN` for a muted variant) — don't reach for `text-white`, a hex white, or any other off-white/cream value.
**Fonts**: `font-display` = Montserrat (headlines), `font-mono` = JetBrains Mono (UI labels)  
**Background**: flat `#120e0b` ("WJRN surface" color) on the homepage, About page, and station landing pages (station pages layer their own per-station radial mesh gradient on top). All three also render a tiled damask pattern on top of that base color — see below.

### Tiled background pattern (Homepage, About, Station pages)
`wjrn-tile-bg-1a.png` (neutral gold) on Home/About, `wjrn-tile-bg-{trg,bchs,gbs}.png` (station-tinted) per station page — all 618×618, in `src/assets/images/`. **Rendered as an SVG `<pattern>`, not a CSS `background-image: repeat`** — the CSS approach showed a persistent faint seam between tiles from browser texture-sampling at tile boundaries even though the source PNGs are pixel-perfectly seamless (verified via pixel sampling). The fix that actually worked:
```jsx
<pattern id="..." x="0" y="0" width="618" height="618" patternUnits="userSpaceOnUse" overflow="visible" style={{ overflow: "visible" }}>
  <image href={tileBg} x="-1" y="-1" width="620" height="620" style={{ imageRendering: "pixelated" }} />
</pattern>
```
Each tile overdraws 1px on all four sides (620×620 image inside a 618×618 cell). **`overflow="visible"` is required** — SVG `<pattern>` clips content to its own tile box by default, which silently defeats the overdraw if omitted (this was the actual bug the first two fix attempts missed).

### Shared CSS classes (`index.css`)
- `.animate-glow-one/two/three` — shared lava lamp blob animations
- `.animate-marquee` + `.mask-marquee` — scrolling text for long track titles (6%/94% edge fade via `mask-image`)
- `.logo-base` / `.logo-white-reveal` — logo always-white treatment (no hover distortion effect — removed 2026-07-21)
- `@keyframes verticalPulse` — used by phone visualizer bars
- `@keyframes platterBackspin` — one-shot counterclockwise turn, see station cards section below
- `button:not(:disabled) { cursor: pointer; }` — **Tailwind v4 preflight dropped the old default** that gave `<button>` a pointer cursor (present in v3, gone in v4). This restores it site-wide; don't assume a bare `<button>` shows a pointer cursor without this rule. `<a href>` is unaffected either way (browser default, not CSS-dependent).

### Lava lamp blobs / any rotating-via-CSS-transform element (anti-flicker rules)
Always include on animated blob divs, and on anything rotated via CSS `transform` (platter, tonearm, etc.):
- `will-change: transform`
- `backface-visibility: hidden`
- `transform: translateZ(0)` **only if it's not itself the thing being animated** — a CSS animation's keyframes replace the `transform` property outright while running, so a static inline `transform: translateZ(0)` gets clobbered the instant the animation starts (exactly when you need it). Bake `translateZ(0)` into the keyframes themselves instead if the element has a custom animation; for Tailwind's built-in `animate-spin` (can't edit its keyframes), `will-change`/`backface-visibility` alone still help.
- Use `px` blur values, **not** `vw` (vw recalculates every scroll frame)

This class of bug shows up as a visible size "pop" right when a rotation starts/stops — the browser promotes/demotes the element to its own GPU compositing layer at that moment, and the promotion itself is what reads as sudden growth. Note this is a *mitigation*, not a complete fix for blur: any non-zero rotation of a raster image via CSS forces pixel resampling, which softens edges — there is no CSS-only way to keep a continuously-rotating bitmap perfectly crisp (tried and reverted 2026-07-24 on the About page busts: reducing angle/increasing perspective distance helped only marginally, not worth the added complexity).

---

## Station cards — vintage turntable design (`NebulaHomepage.tsx`)

Each of the 3 station cards on the homepage is a vintage turntable cabinet graphic with functional overlays, not a plain gradient card. Assets live in `src/assets/images/`:

- `station-card-cabinet.png` (388×588, full cabinet incl. blank lower "drawer" where card content sits)
- `station-card-tonearm.png` (80×277)
- `station-card-platter-{trg,bchs,gbs}.png` (266×267, one per station, includes the vinyl label logo)

All overlay positions are **percentages measured against the native cabinet PNG**, defined as constants near the top of `NebulaHomepage.tsx` (`PLATTER_POSITION`, `TONEARM_POSITION`, `TONEARM_TRANSFORM_ORIGIN`, `TITLE_ZONE`, `PLAYER_ZONE`) — this lets the whole graphic scale responsively with card width. The cabinet PNG is drawn with a subtle seam splitting its lower drawer into two sub-panels; `TITLE_ZONE` floats centered in the smaller upper one, `PLAYER_ZONE` (now playing box, metrics, learn more) centers in the larger lower one.

**Tonearm mechanics**: `TONEARM_TRANSFORM_ORIGIN` (`66.25% 22.2%`) is a pivot dot baked into both the cabinet PNG (white dot) and the tonearm PNG (black dot) — found via alpha-channel pixel search, not eyeballed. `TONEARM_PLAYING_DEG` (currently `27`) is the rotation that lands the headshell on the vinyl grooves (not the label) — this was tuned empirically after the first two guesses (45°, then -45°) over/undershot.

**Hover vs. click behavior** (updated 2026-07-24):
- Hovering a card when **not** playing triggers a one-shot "backspin" — the platter does a single quick counterclockwise turn (`@keyframes platterBackspin`, -360deg, ease-out) like a record being spun back by hand, then rests (a full -360 turn lands at the same visual orientation, so there's no snap when it ends). This is JS-driven (`backspinningStations` state, set on `onMouseEnter`, cleared on the animation's own `onAnimationEnd`), **not** a pure CSS `:hover` animation — that was tried first and got cut off if the cursor left before the animation finished. State is keyed per-station so backspinning one card can't cancel another's still-running animation.
- Clicking is what swings the tonearm and starts real playback (`isSpinning = isActive && audioState === "playing"` drives both the tonearm rotation and the continuous forward `animate-spin`, which persists after mouse-leave while genuinely playing). The backspin class only applies when `!isSpinning`; hovering a card that's actually playing does nothing extra.
- **No hover lift/grow effect and no hover-triggered border/glow** on the card, in any state — explicitly requested and removed (including a brand-color blur glow behind the platter on `isActive` that survived several unrelated edits before being caught and removed — check for stray `blur-2xl`/`blur-3xl` glow divs here if touching this component). **A plain static `shadow-[0_20px_40px_rgba(0,0,0,0.45)]` is the one exception** — added 2026-07-25 for visual consistency with the hero player and About page headshots, which all share the same shadow value. Still no hover-triggered shadow changes. The About page team busts and the homepage `HeroQuote` bust use the same `0 20px 40px rgba(0,0,0,0.45)` value too, just as `drop-shadow` (a CSS filter, not `box-shadow`) since they're irregular transparent PNGs rather than rectangular cards — kept in sync with this value 2026-07-24.
- All top-level cards on the homepage (station cards + Twitch module) use `rounded-2xl` uniformly — not `rounded-3xl`.
- No "SELECT THE STATION TO PLAY NOW:" label above the cards on mobile anymore (removed 2026-07-24) — it was a `md:hidden` mobile-only line sitting right above the card grid.
- **Track title marquee-scrolls when long, matching the vintage hero player's ticker** (added 2026-07-25) — `shouldMarqueeTitle = isSpinning && meta.trackTitle.length > 22` (same 22-char threshold as `PopoutWidget.tsx`'s `isLongTitle`). Reuses the existing shared `.animate-marquee`/`.mask-marquee` CSS (see `index.css`) rather than anything from the vintage player itself (that's a separate vanilla-JS ticker in `public/player/index.html`, not reusable here) — same seamless-loop technique already used in `PopoutWidget.tsx` and `StationLanding.tsx`'s on-demand title: duplicate the text with trailing spaces (`` `${title}     ${title}` ``) and animate `translateX` 0% → -50% on an infinite loop. Only marquees while `isSpinning` (this specific card's station is the one genuinely playing) — an offline/inactive card with a long title just truncates normally.

## Twitch section — cabinet + knockout video window (`TwitchScheduleRetro.tsx`)

Same faceplate-with-knockout technique as `public/player/wjrn-receiver-front-ko.png` (see below), applied to the Twitch live section. Assets in `src/assets/images/`: `twitch-card-bg.png` / `twitch-card-bg-ko.png` (desktop, 923×388) and `twitch-card-bg-mobile.png` / `twitch-card-bg-ko-mobile.png` (mobile, 582×657, screen on top / content below).

- The **non-KO** variant (opaque glass) is the base state; the **KO** variant (real alpha-transparent cutout, found via pixel search — not just visually white) swaps in once `isLiveActive` is true, revealing the Twitch Embed SDK video mounted underneath at the exact same `SCREEN_WINDOW`/`MOBILE_SCREEN_WINDOW` coordinates.
- `isLiveActive` comes from the real Twitch Embed SDK `ONLINE`/`OFFLINE` events, registered via `embed.addEventListener(Twitch.Player.ONLINE/OFFLINE, ...)` **on the `embed` instance itself, not on `embed.getPlayer()`** — this was the actual, confirmed root cause of a 2026-07-25/26 bug where `isLiveActive` never updated and the card stayed stuck on the countdown even while the channel was genuinely live (the card looks identical to "not live" either way since the opaque glass graphic covers the video regardless, so this read as "the stream just isn't showing"). The object `embed.getPlayer()` returns is a **playback-control proxy only** — confirmed by logging its actual prototype method list, which is exactly `play/pause/seek/setChannel/setMuted/setVolume/getMuted/getVolume/getChannel/getCurrentTime/getDuration/getQuality/isPaused/getPlayerState/...` and nothing event-related, no `addEventListener`, no `.on()`. An earlier fix attempt wrongly assumed this was a *timing* issue (`getPlayer()` "not ready yet" right at `VIDEO_READY`) and added a bounded retry loop calling `getPlayer().addEventListener(...)` up to 25 times — that retried the wrong object 25 times and always failed identically, which is what proved it wasn't a timing bug at all. If you ever need player-level events again, register them on `embed`, not on whatever `embed.getPlayer()` returns.
- Both `#twitch_schedule_module` wrappers (desktop and mobile) carry an explicit `aspectRatio` inline style (`923/388` desktop, `582/657` mobile) matching the cabinet PNGs' native dimensions — added because the console logged a Twitch autoplay warning ("requirements for autoplay were not met: style visibility"), and the container previously had near-zero rendered height for a moment before the `<img>` (sized via `w-full h-auto`, no width/height attributes) finished loading and established real height through normal layout. This alone did **not** fully fix the visibility requirement, though — see the viewport-visibility point below.
- **Twitch's autoplay explicitly requires the player to be visible in the viewport at creation time, not just correctly sized** (per Twitch's own embed docs: "minimum size requirements and visibility are necessary for autoplay to begin") — this card sits near the bottom of the homepage, well below the fold, so the embed was being created (and immediately attempting autoplay) long before a visitor ever scrolled it into view, reliably failing that check even while the channel was genuinely live (fixed 2026-07-25, same day as the aspect-ratio fix — that one alone wasn't sufficient). The embed-creation `useEffect` now wraps `loadSdkAndCreate()` (SDK script load + `new window.Twitch.Embed(...)`) in an `IntersectionObserver` (`threshold: 0.1`) on `embedContainerRef.current`, and only fires it once the container actually intersects the viewport — a no-op delay if it's already on-screen at mount, since `IntersectionObserver` reports current state immediately on `observe()`.
- **Video window = the PNG's true opening, not the clear core** (fixed 2026-11-12): `SCREEN_WINDOW` desktop x416–848, y51–296 of 923×388; `MOBILE_SCREEN_WINDOW` x75–507, y51–296 of 582×657 (where alpha first reaches opaque — the fully-clear core sits inside a ~20px partial-alpha vignette and left black gaps, same lesson as `StationLiveTV`). `JOIN_BUTTON_ZONE` has its own fixed left/width so it doesn't follow the screen window.
- **Responsive breakpoint, not responsive text-shrinking**: below 768px (`DESKTOP_BREAKPOINT_QUERY`, tracked via `window.matchMedia` + a `isDesktopLayout` state, not CSS `hidden`/`block`) the component renders an entirely different mobile JSX tree with the mobile graphic. This matters because the desktop graphic's wide 2.38:1 aspect ratio physically runs out of height for the schedule list at anything narrower — cramming smaller text into it was tried first and hit a hard floor. The `isDesktopLayout` matchMedia approach (rather than CSS-hiding both trees) means only one Twitch Embed ever mounts at a time — mounting two hidden live video embeds simultaneously would double bandwidth for nothing.
- The "JOIN THE LIVE CHAT" button sits **inside** the cabinet frame, in the blank space directly below the screen window (`JOIN_BUTTON_ZONE`), not below the whole card — this was a repeated point of confusion during development (the card's total height includes a lot of blank cabinet below the screen before the frame's bottom edge).
- **No hover effect and no border** on `#twitch_schedule_module`, matching the station cards.
- **The mobile tree has no "WEEKLY LIVE BROADCAST SCHEDULE" *label*** (removed 2026-07-24) — just the `Calendar` icon + that one heading line. The actual event list (`BROADCAST_EVENTS.map(...)`) is still there right below the description; an earlier pass wrongly dropped the whole list too and had to be corrected the same day. **`MOBILE_CONTENT_ZONE.top` was also bumped `44% → 48%`** to actually move the content block's start point down away from the screen window — removing content above it does nothing for that on its own, since the zone's `top` is a fixed anchor, not derived from its content's height; only changing `top` itself moves where the block begins.

**Debugging pattern that mattered repeatedly in this redesign**: when the user reports a visual bug that a local dev-server screenshot can't reproduce, check the *actual deployed* `radio.jacewonmusic.com` with a real Playwright screenshot before assuming the user is looking at a stale page — but also don't assume your own measurements are correct just because a screenshot "looks right" at one viewport; the real bugs turned out to be (a) an unmeasured/eyeballed asset position that was simply wrong, and (b) content overflowing at viewport widths (768–1279px) that hadn't been tested, not caching or user error. Test multiple realistic widths, not just one.

## Live show TV + floating LIVE badge (added 2026-10-26)

All three stations' live shows go out on the **one** Twitch channel (`jacewonmusic`), so "live" is a channel-level fact; *which station's* show it is comes from the weekday (Pacific), not from Twitch. Schedule lives in `src/utils/showSchedule.ts` (`SHOW_WEEKDAY`: Rock Garden Tue, Bridge City Wed, Golden Boombox **Thu** — moved from Fri 2026-10-26). The show "day" rolls over at 4 AM Pacific so a late show still counts as that day's. Countdown math is Intl-based (DST-safe), unlike the older fixed `-7` offset in `TwitchScheduleRetro.tsx`.

- **`LiveStatusContext.tsx`** (wraps the app in `App.tsx`): one tiny non-autoplaying Twitch embed parked off-screen (`left:-9999px`) purely to receive `ONLINE`/`OFFLINE` (registered on the `embed` instance, per the Twitch section above). Exposes `isChannelLive` and `liveStationId` (today's station, only while the channel is live). **Unverified on a real stream** — whether Twitch fires `ONLINE` for an off-screen embed hasn't been confirmed, same as the homepage card's ONLINE case.
- **`StationLiveTV.tsx`**: sits below the on-demand section on every station page, using `wjrn-twitch-live-stream-tv-1280x825.png` (a real transparent hole — no KO/non-KO swap). `SCREEN_WINDOW` = the *true* opening, x131–1148, y113–690 (where alpha first reaches opaque) — **not** the fully-transparent core (x198–1082, y178–625), which sits inside a ~55px partial-alpha vignette and left a visible ~50px gap on every side when used (fixed 2026-10-26). It runs the **same embed path as the homepage card** (visible autoplaying embed created once the TV is in the viewport via IntersectionObserver, `ONLINE`/`OFFLINE` on the embed instance) — always created, not gated on "live"; an opaque dark countdown screen covers it while offline — and reports its result into `LiveStatusContext` via `reportChannelLive`, so on a station page the proven path is authoritative and the hidden probe only matters for the badge on other pages. The opening is ~1.76:1, close to 16:9, so there's little letterboxing.
- **Bottom-row CTAs**: the PNG has "JOIN THE CHAT ON ⧉" (left of the `jacewon` logo) and "◻ GIVE US A FOLLOW" (right) baked in; `CHAT_ZONE`/`FOLLOW_ZONE` are padded invisible `<a target="_blank">` click zones over them (gold-pixel-measured, % of the native canvas). Twitch → `twitch.tv/jacewonmusic` (the only channel); Instagram is per-station (`therockgarden.tv`, `bridgecityhangsuite`, `goldenboomboxsessions`). The `jacewon` logo opens the pop-out (below).
- **Standalone `/live-stream/` page + pop-out** (`public/live-stream/index.html`, single-file vanilla JS like `/player/`): backdrop mode = 1920×1080 `wjrn-twitch-live-stream-page-bg-1920x1080.jpg` scaled to *cover* the window; `?popout=true` = just the 1280×825 TV, letterboxed to fit (same two-mode pattern as the vintage player). The backdrop already has a TV baked in; the page overlays the real frame PNG at **x471 y102, scale 0.766** (found by pixel-matching the frame against the image — if the backdrop art changes, re-measure). The video/countdown screen is the same true-opening window as `StationLiveTV`. It's channel-wide (no weekday rule: live whenever the channel is), counts down to the soonest show of any station, and takes `?station=` for the Instagram CTA, but while the channel is live the CTA follows whichever show is on air (weekday rule) instead; offline it's `?station=`, else the default account `instagram.com/jacewonmusic/` (also used when live on a non-show day). The Twitch chat CTA is the single channel, so never dynamic. **The schedule is duplicated inline from `showSchedule.ts` — keep both in sync.** **Room decor ported from the Skywave page (jacebrown.design/skywave, same room picture so its measured coordinates carry over unchanged; scene mode only, hidden in popout via `.backdrop-fx`):** a seven-segment VCR clock over the blank VCR display (x1094 y800 50×17, `#68a818` with Skywave's two-layer glow, 12-hour no AM/PM, colon blinks 1s; reads the **viewer's device clock**, like the player's wall clock) and cigarette smoke (Skywave's retuned incense recipe — 60 thin streaks on offset-paths, 0.18 shade, 10–18s climbs — in a 240×640 box with its tip at the lit end, (662, 1002)). The smoke is stacked above the TV (z-index 3), as on Skywave, so it drifts over the screen's lower-left and fades by about y370. Re-measure if the backdrop art changes. Opened by the logo click zone on `StationLiveTV` (`window.open`, 1280×825 clamped to the screen). `deploy.sh` copies the two images into `public/live-stream/`; nginx has `/live-stream/` blocks.
- **`LiveNowBadge.tsx`** (click behavior updated 2026-10-26: **always calls `stopPlayback()`**, then on desktop `window.open`s `/live-stream/?station=<live station>` in a new tab; below `md` it keeps the old navigate-to-station-page + scroll-to-TV, since the cover-scaled scene crops the TV on a portrait phone): fixed bottom-right `wjrn-twitch-live-badge.png`, sits above the mini player when it's visible, session-dismissible (X), hidden while the TV it points at is already on screen. Phone click → `navigate()` to the live station's page + smooth-scroll to `#station-live-tv` (off a show day, the homepage's `#twitch_schedule_module`). Playback *is* stopped on click, deliberately — an explicit exception to the "navigation never interrupts playback" rule, because the viewer is choosing the broadcast.
- **Test without streaming**: `?fakelive=1` (today's station) or `?fakelive=rock_garden` (etc.) forces the live state, remembered for the session; `?fakelive=0` clears it. Only the badge + TV layout are exercised — the embed will just show Twitch's offline screen.
- **Friday → Thursday migration done everywhere** (2026-10-26): homepage Twitch card (`BROADCAST_EVENTS` + countdown `targetDays` [2,3,4]), `twitchLiveSchedule` in `AppRetro.tsx`, the vintage player's Boombox ticker. The sample on-demand episode "Friday Night Cyphers" in `StationLanding.tsx` is an episode title, not a schedule — deliberately left.

## Button graphics — Learn More / Join Chat / Listen Now (added 2026-08-06)

Three button surfaces across the site now render a real designed PNG (not a CSS gradient) as `backgroundImage` (`backgroundSize: "100% 100%"`, `backgroundRepeat: "no-repeat"`), with text/icon overlaid on top instead of inside it:
- **Homepage station cards** — "Learn More About This Station" (`NebulaHomepage.tsx`): `wjrn-home-player-button-{trg,bchs,gbs}.png`, text in that station's brand color (`textColorClass`, same green/pink/gold as elsewhere on the card).
- **Twitch card** — "Join the Live Chat" (`TwitchScheduleRetro.tsx`, both the desktop and mobile trees): `wjrn-home-player-button-twitch.png`, text in `#f3ede2` (sitewide off-white, not stark white).
- **Station landing pages** — "Listen to This Station Now" (`StationLanding.tsx`): `wjrn-station-page-player-button-{trg,bchs,gbs}.png` per `config.listenButtonBg`, text in plain black (kept black here — not switched to brand-color text like the homepage button, since that revision was homepage-specific).

**No hover-lift/border**, consistent with the rest of these cards, but there IS a deliberate hover cue on the text itself — landed after a few rejected rounds (elastic-bounce, blur-morph, and an over-intense same-color glow were all tried and cut; see `feedback_patterns` memory for the full story if touching this again):
- Homepage + Twitch buttons: on hover the text gets a **contrasting dark** `text-shadow` (`0_0_8px_rgba(0,0,0,0.9),0_0_2px_rgba(0,0,0,0.9)` — tight + wide layer combined) **and** scales up slightly (`scale-[1.0375]`, i.e. +3.75%). Critically, these two effects are split across **two different elements** — the outer `<a>` owns the `text-shadow` transition, an inner `<span>` wrapping the text+icon owns the `scale` transition — because animating both on one element via one `transition-[scale,text-shadow]` caused a visible jerk right at hover-start (GPU-composited `scale` vs. CPU-repainted `text-shadow` fighting each other). Never make a glow the same hue as the text itself (even at reduced opacity) — it just reads as blur, not a glow; the shadow color must contrast in lightness against the text.
- Station-page button: text stays plain black with **no** glow (a light off-white glow behind black text there didn't read well) — instead the Play/Pause icon **and** its label text scale up together as one unit (`scale-[1.0375]`) on hover, wrapped in a single `<span>` per playback state so they move as a group rather than independently.
- If you add `group`/`group-hover:` to a button that's nested inside another element that already has an unnamed `group` class (e.g. the station card or Twitch card wrapper both already use `group` for other hover effects), you MUST use a **named group** (`group/lm`, `group/chat`, etc. + matching `group-hover/lm:`) — a bare `group-hover:` is a plain CSS descendant selector with no "nearest ancestor" scoping, so hovering *anywhere* on the card would otherwise trigger the button's effect too.
- Tailwind v4 gotcha if tuning any of this further: `scale`/`translate`/`rotate` are their own independent CSS properties now, not sub-parts of `transform` — an arbitrary `transition-[transform,...]` will NOT animate a `scale-*` utility; list `scale` explicitly (`transition-[scale,...]`) or use the `transition-transform` utility, which already expands to `transform,translate,scale,rotate`.

## About WJRN team busts (`AboutWjrn.tsx`)

Each team member card shows a sculpted terracotta bust (transparent-background PNG, `src/assets/images/bust-{jace,cindy,phil}-{default,alt}.png`) instead of a headshot photo (photos were tried first, then removed 2026-07-24 in favor of the busts alone). Interaction model:

- **Hover reveals the alt pose; click no longer toggles anything** (changed 2026-07-24, superseding the click-toggle model described below in old commit history) — `hoveredBusts: Record<number, boolean>` set via `onMouseEnter`/`onMouseLeave` per bust index (plus `onFocus`/`onBlur` for keyboard-focus parity, since hover has no keyboard equivalent otherwise). Default pose always renders unless that specific bust is currently hovered. A click-and-drag tilt *while* hovering keeps showing the alt pose throughout — hover, not the click, is what's driving it, so nothing changes there — and it only reverts to default once the cursor genuinely leaves that bust's box, drag or no drag. If the cursor exits the box mid-drag (native `mouseenter`/`mouseleave` are bounding-box-based, independent of mouse-button state), the pose reverts to default immediately even though the tilt itself keeps tracking via the `window`-level drag listeners below — that's the specified behavior, not a bug to "fix" by trying to keep them in sync.
- **Ambient tilt**: every bust continuously turns toward the cursor's horizontal position, computed independently **per bust from its own screen position** (`Math.atan2(cursorX - bustCenterX, TILT_DEPTH)`), not one shared page-wide ratio — a bust far from the cursor changes only slightly per pixel of cursor movement since `atan2`'s slope flattens out at wide angles, while a nearby bust sweeps a wide range for the same movement. This was a deliberate redesign from an earlier single-shared-value version, specifically to get "closer reacts faster" as an emergent property of real angle-to-cursor math rather than a bolted-on damping system.
- **Click-and-drag overrides** the ambient tilt for that one bust only (tracked via `draggedIdx`/`draggedTiltDeg`, picks up from wherever the bust currently is — no jump on grab) while every other bust keeps following the ambient cursor position. Drag tracking is on `window`, not the element, so it keeps working if the cursor leaves the bust's box mid-drag.
- Bust images are sized via intrinsic `w-auto h-auto` + `max-w/max-h` (never `object-fit: contain`, which stretches raster images past their native resolution on wide screens and blurs them — this was a real bug, fixed 2026-07-24).
- Max tilt angle is 14° with `perspective(1000px)` — tuned down once already (24°→14°) for a "growing" GPU-layer-promotion artifact (see anti-flicker rules above) and blur was raised as a separate concern afterward, but further angle/perspective tuning didn't meaningfully help and was reverted — see the anti-flicker section note above before attempting this again.

---

## Rock Garden Disco microsite (started 2026-11-22) — `disco/`

A standalone, non-SPA page at **`/the-rock-garden/disco/`**: a spinnable "root ball" whose tiles are the reels from `@therockgarden.tv` (Three.js, one tile per reel, any count). Eventually one per station (`/bridge-city-hang-suite/disco/`, `/the-golden-boombox/disco/`) — the per-station bits are the `window.DISCO_CONFIG` block in `index.html`. Full spec lives in the handoff doc Jace supplied (ball/room/gestures/disco mode); the **prototype is `disco/prototype/index.html` — port it, don't redesign it**.

- `disco/site/` = source of truth (`index.html`, `disco.js`, `embed-test.html`, vendored `vendor/three.module.js` r160, logo PNG). `deploy.sh` rsyncs it to `public/the-rock-garden/disco/` (git-ignored generated copy) before the Vite build.
- **Feed data lives OUTSIDE the web root**: `/var/www/wjrn-disco-data/<station>/{reels.json,covers/}`, mapped in by nginx at `.../disco/data/`. `deploy.sh` runs `rsync --delete` on `/var/www/wjrn-landing`, which would wipe anything the feed script wrote there.
- **Source = a YouTube playlist, not Instagram** (Jace's call 2026-11-22; Instagram/Meta route abandoned). Rock Garden: playlist `PLUSeDm1idbX0` ("TRG", 71 videos). `disco/feed/feed.py` (Python + Pillow; the VPS has no Node) syncs it → `reels.json` + trimmed covers every 15 min via cron, **using a YouTube Data API key (required)** stored in `/var/lib/wjrn-disco/<station>/youtube-api-key` (600). Skips non-embeddable/deleted/private/live videos (no blank tiles); records durations so playback can start at a random point. Keeps last good `reels.json` on any error. **Don't use the playlist's public RSS feed: it returned 14 of 71.** `python3 disco/feed/test_feed.py` runs the suite against a mock YouTube. `disco/feed/install.sh` + `README.md` cover server setup + the API-key walkthrough.
- **The API key is IP-restricted to the VPS's IPv4 (208.113.165.231)**, and the VPS prefers IPv6 for Google, so `feed.py` forces IPv4 for every connection (otherwise: 403 "Permission denied on the service"). Live since 2026-11-23: 71 videos, `placeholderFallback: false`.
- **Logo slab material: `logoStyle` in `DISCO_CONFIG` (`index.html`) = `'opal'` (default) or `'agate'` (the original sage stone).** The opal went through two rebuilds on 2026-11-23. v1 (smooth colour fields) "looked like a heat map or a hologram" — a colour field sitting on the stone is what real opal ISN'T. v2 = real physics: many crystal DOMAINS, each with its own hidden axis, flashing only while that axis lines up with the light/eye half-vector, so tilting makes patches blink on/off in different places and hue slides along the palette within a flash. Then Jace sent a reference photo of a real opal and v3 was tuned to NUMBERS measured from it (Jace does the visual judging; never eyeball): reference = 16.5% of the stone flashing at once, flash colours green 35 / red-pink 24 / orange 20 / yellow 18, flash mean saturation 0.57 / brightness 0.90, body = translucent periwinkle-grey mean RGB (151,162,184) (NOT ivory). Shader (`logoMat` fragment): cool blue-grey body with lavender/deeper areas; `opalLayer()` run twice — large patches (`q*3.0`) and small angular flakes (rotated, anisotropic `xf`, gathered into clusters by `zone`); stone's tangent frame from `dFdx/dFdy(vP,vUv)`; a "dome" offset `Ha.xy += q*0.22`; 12-stop `OPAL[]` palette weighted ~1/3 green; `smoothstep` flash cores. Tuning knobs = the `OPAL_DEFS` #defines (OPAL_BODY, OPAL_CW0/CW1 and OPAL_FW0/FW1 flash-window widths for large/small layers — bigger = more/longer flashes — OPAL_COARSE/FINE layer weights). **Measured result (22 tilts of ~2.5deg in both directions, middle of the slab, same pixel classification as the photo): flash share mean 18.6% (10-30% swinging with tilt), green 33 / orange 19 / red-pink 19 / yellow 15 / violet 14 (violet kept on purpose: Jace asked for "purple there"), saturation 0.56, brightness 0.96, body (151,160,187), flashing areas overlap only 0.20 between consecutive tilts (they move).** Both styles share the same etched logo and disco-mode silver; the switch is the `uOpal` uniform. Soil slab NOT implemented (the etched logo is dark ink). GLSL gotchas: `patch` is a reserved word; the opal body is now cool blue-grey, a deliberate departure from the brand ivory.
- **The room is now a PICTURE, not the 3D sage cove (Jace's call 2026-11-23): `disco/site/bg-stage.webp`** (1152x2048 portrait illustration: glowing halo, far bank with rocks/ferns, pale floor pool). Config = `DISCO_CONFIG.stage` in `index.html`, with positions MEASURED from the file (not eyeballed): halo centre y=0.456, floor pool centre (0.50, 0.755) width 0.48, horizon edge y=0.543; `top/bottom` = the band (0.30..0.82) kept on screen on wide screens; `topRow` = the picture's top-row colours as a gradient, used to extend the sky upward on tall screens. `layoutStage()` (disco.js): scale `s = min(W/imgW, H/(band*imgH))` — phones fit the full picture width (sky extended up), wide screens show the halo-to-floor band and fill the sides with MIRRORED copies of the picture (alternating `scaleX(-1)` tiles, seamless); ball radius `R = min(0.30*picW, 0.28*H)`, centred in the halo (pushed down only if it would clip the top); camera distance from `R` via unit-sphere projection (`fitDist`); the view is slid with `camera.setViewOffset` so the ball lands exactly on the stage; the contact shadow is a DOM ellipse (`#shadow`) on the floor pool, sized to the ball's current on-screen radius, faded out in disco. Layers: `#bg` z -3, `#shadow` -2, disco room-video layer -1, canvas, tile-video layer 2. The canvas is transparent (`scene.background = null`); the 3D cove now only fades in for disco (alpha = `uDisco*(1-ROOM_VIDEO*uRoomVid)`, mesh hidden when disco~0). **Verified by numbers at 6 viewports (phone 390x844, 360x640, tablet 768x1024, laptop 1280x720, desktop 1600x900, ultrawide 2560x1080): ball lands on target within 3px (centre + radius), fully on screen, floats above the pool with a gap >= 0.15R, picture covers the screen with no seams** — run with `?stats=1` (logs `[disco] stage {...}`; also exposes `window.__disco.logoPoints()` for tests). Tests that tap by pixel coordinates assume the ball is near (500,331) R=260, i.e. a **1000x1018** viewport.
- **Zoom model (Jace's call 2026-11-23): the page starts FULLY ZOOMED OUT, and that is the picture's design size.** `layoutStage` sets the stage ball radius `R = min(0.26*picW, 0.28*H)` (diameter ~0.52 of the picture width = the old zoom-out limit); `clampDist` max = `fitDist()` so you can ONLY zoom IN from the start (min `f*0.32`, ~3.7x). The ball stays anchored at `(bx,by)` while it grows. **Depth:** the picture is a distant backdrop, so it scales by `1 + stage.depth*(ballGrowth-1)` (`depth: 0.10` in `DISCO_CONFIG.stage`) about the ball's anchor (`applyDepth`), and the DOM shadow rides the scaled floor pool (`placeShadow`) — the ball swells in front instead of everything scaling together. **Entering disco always pulls fully back out** (`enterDisco` sets `camDistTarget = fitDist()`); you can zoom in again afterwards. In the normal state the 3D room mesh is hidden (only the ball is in the 3D scene); disco keeps its room exactly as before. Verified numerically at 3 screen shapes (`window.__disco.view()` under `?stats=1`): starts at zoom 1.000x, zoom-out blocked, picture scale matches the formula, ball centre stays within 3px of its anchor, shadow within 2.5px of the scaled pool, disco entry returns zoom to 1.00x.
- **Opal "too polished" -> dulled (2026-11-23), measured not eyeballed.** Jace: flashes looked too sharp/polished; dull them without changing the colours. Baseline -> now (22 tilts, middle of the slab): flash share 18.0 -> 17.4%; flash colour mix green 37/36, red-pink 20/25, orange 17/17, violet 15/13, yellow 11/8; flash saturation 0.553 -> 0.569; body RGB (148,157,184) -> (147,157,187) (unchanged); **flash brightness 0.943 -> 0.843 (-11%); edge hardness (luminance step where flash meets stone) 0.111 -> 0.064 (-42%); 95th-percentile brightness 1.000 (clipped) -> 0.914; near-white glints gone.** How: `vor()` now also reports distance-to-seam (`vorE`) and each patch fades toward its seams (`OPAL_EDGE 0.55`); flash RGB scaled evenly by `OPAL_FLASHV 0.97` (hue + saturation unchanged); softer `fi` ramp; extra glow cut to `OPAL_GLOW 0.09`; the satin highlight on the opal stone cut to `OPAL_GLOSS 0.35`; `OPAL_BODY` 1.04 and the flash windows widened a touch to compensate so body tint + coverage didn't move. Re-measure with the scratchpad `opal3.mjs` + `opal_analyze3.py` pattern: capture the slab middle over ~22 small tilts, classify pixels in HSV.
- **Pinch/zoom "glitch, then no control until refresh" (2026-11-23).** Root cause (reproduced by simulating LOST pointerup events, not yet seen on a real phone): `pointers` remembered every finger that was down; a lost "finger up" (iOS system gesture, a pinch drifting off the glass, a browser/iframe stealing the touch) left a phantom entry forever, so every later touch read as a 3rd finger (ignored) or a phantom pinch. With 2 phantoms the ball turned 0.00 rad and never recovered. Fix: phantoms are forgotten after `STALE_MS` (4s) idle; touch events (`touchstart/end/cancel`) are cross-checked against the browser's real finger list (`reconcileTouches`), which prunes phantoms and restarts the surviving touch as a drag/pinch; everything resets on blur / pagehide / hidden / contextmenu; `lostpointercapture` + window-level pointerup/cancel end fingers too; `startDrag/startPinch` helpers; NaN guards (`clampDist`, camera distance, ball quaternion, zero-size `resize`); all three Safari `gesture*` events and `touch-action:none` on html/body. Tests: scratchpad `lock.mjs` (CDP touch events + synthetic phantom pointers): before = 3 of 4 lost-finger scenarios failed, after = all pass, healthy pinch/drag unchanged.
- **Start size + shadow strength (Jace, 2026-11-23).** The ball started a bit too small. `stage.startZoom: 0.25` in `DISCO_CONFIG.stage`: the start (and zoom-out limit) is now 25% of the way from the picture's design size `R0` to "the ball's sides touch the screen's sides" `RFULL = min(W,H)/2` — `R = R0 + startZoom*(RFULL-R0)` in `layoutStage` (0 = design size). Measured: phone 390x844 R 101 -> 125 (+23%, diameter 52% -> 64% of the width); desktop 1600x900 252 -> 301 (+20%); still on screen with a gap >= 0.4R above the floor pool at every size tested (6 viewports). **The anchor shadow was too intense: `stage.shadow` (peak opacity) 0.55 -> 0.30** (mid-stop is 0.55x of it; same soft shape), applied from the config in JS. Both are one number each.
- **BACKGROUND PICTURE REPLACED (2026-11-23, second image: misty mountains + lake, 1184x2096, `bg-stage.webp` = the supplied JPG re-encoded at q92, 202KB; the first picture's numbers above are superseded).** Measured from this file: sky glow centre y=0.390 (`halo`); the lake's pale floor pool centre (0.51, 0.708), width 0.42, vertical extent 0.648-0.768 (`ovalX/ovalY/ovalW`); band kept on screen on wide screens `top 0.234` (= halo - 0.156, same relation as before) .. `bottom 0.80` (just below the pool); top row is flat sage (181,186,156) so the sky extends upward seamlessly (new `topRow` gradient). Verified at 6 viewports after the swap: image loads (200), ball on target within 3px, fully on screen, gap above the pool >= 0.33R (phone 0.75R), picture covers the screen with no seams, start size / zoom-out limit / depth / disco pull-out all unchanged.
- **Ball hovers lower (Jace, 2026-11-23): `stage.lower: 0.30`** in `DISCO_CONFIG` removes 30% of the gap between the ball's bottom and the floor pool's centre (`by += lower * (poolY - (by+R))` in `layoutStage`; 0 = the earlier height). Measured gap at start: phone 94 -> 66px, laptop 93 -> 65px, desktop 116 -> 81px (0.23-0.54R, still >= 0.15R at all 6 viewports).
- **Disco -> normal "blasted/washed-out" flash (Jace, iPhone screenshot, 2026-11-23): cause NOT reproducible in headless Chromium (sky brightness fades monotonically to the resting value in both old and new code), so the fix is the likely cause, unconfirmed on a device.** The WebGL canvas was `premultipliedAlpha:false` and the cove shader's colour during the fade-out was the pale sage/haze room mixed toward the club (`mix(col, club, uDisco)`), with alpha `uDisco` -> 0: iOS Safari composites such a canvas as if it were premultiplied, so colour > alpha ADDS light = cream blast. Fix: renderer `premultipliedAlpha:true` (three's NormalBlending then writes true premultiplied colour/alpha) and the cove outputs the club colour only (`col = club`; its alpha does the fading, no pale sage mixed in). Verify on a real phone.
- **TWO BACKGROUND PICTURES (Jace, 2026-11-23; supersedes every earlier note about `bg-stage.webp`, its halo/pool numbers and the old `halo`/`lower`/`top`/`bottom`-for-everything config):** `disco/site/bg-mobile.webp` (1080x1920) and `bg-desktop.webp` (1920x1080), converted from `_resources/trg-disco-bg-{mobile,desktop}.jpg` (q90). `stageVariant()` in `disco.js` picks `'mobile'` when `innerWidth <= 820 || innerHeight > innerWidth*1.05`, else `'desktop'`; only that picture is loaded and a resize across the breakpoint swaps it (layoutStage rebuilds the tiles). Config = `DISCO_CONFIG.stage.mobile` / `.desktop` in `index.html` (+ shared `startZoom`, `shadow`, `depth`). **Mobile** `mode:'fit'`: fit the width, sky above extended with the picture's own flat top row (`topRow`, sampled), mirrored sides on wide portrait screens. **Desktop** `mode:'cover'`: fills the screen, crops the overflow (centre crop), and when cropped vertically puts the grass patch `anchorY` (0.80) down the screen. The ball rests over the **lighter patch of grass** (`ovalX/ovalY`, measured by blurred-luminance difference: mobile centroid (0.495,0.733), desktop (0.498,0.748); set to mobile (0.49,0.72), desktop (0.495,0.72)); `gap` = ball-bottom-to-patch distance in ball radii (mobile 0.53, desktop 0.28 = what the old layout measured); ball centre `by = patchY - R*(1+gap)`, and R0/R are capped so ball + gap + 7%H of headroom always fit above the patch. Shadow is centred on the patch (`ovalW` = width cap: mobile 0.42 / desktop 0.24 of the picture width). Verified at 8 viewports (incl. 844x390 landscape, 2560x1080, tablet portrait): right picture loads (200), ball on anchor within 3px, fully on screen, gap 0.28-0.53R, shadow within 3px of the patch, zoom-out limit holds, resize swaps pictures. Gotcha: `R0` is no longer always `min(0.26*dw, 0.28*H)`; it can be capped by the patch height (small landscape screens).
- **BALL ALWAYS CENTRED; THE PICTURE MOVES TO FIT IT (Jace, 2026-11-23, from a 1920x1080 devtools screenshot; supersedes the layout half of the two-pictures note above, i.e. `mode`/`anchorY`/`centre`/`cap`/`by = patchY - R(1+gap)`).** `layoutStage`: the ball anchor is `(W/2, H/2)` on both variants, at every zoom (pinch/scroll only change its size; verified worst offset 0.0px through in/out/in/out at 8 viewports). Size: mobile as before (`R0 = min(0.26W, 0.28H)`, start = R0 + startZoom(0.25)*(RFULL-R0)); desktop `startR: 0.205` (ball radius = 20.5% of the screen height, diameter ~41%; was ~64% before, i.e. 'zoomed out a bit') with `outRatio: 0.8` (fully-out = 80% of the start). The picture is then SCALED just enough to cover the screen and POSITIONED so the lighter grass patch lands `gap` radii below the ball's bottom (`pyT = H/2 + R(1+gap)`), centred under it horizontally (`ty = pyT - ovalY*dh`, `tx` clamped to cover). Mobile (`extendTop:true`) fills any gap above with the flat top-row gradient; desktop also covers the top. Desktop patch `ovalY` = 0.715 (re-measured: the lightest band is y 0.70-0.73); `gap` desktop 0.2 / mobile 0.53; shadow centred on the patch. The old centred-group/cap rules are gone.
- **Desktop picture slid down 25px (Jace, 2026-11-23):** `desktop.dropY: 0.023` (fraction of the screen height; ~25px at 1080) added to `pyT` in `layoutStage`, so the PICTURE (and the shadow, which rides the patch) moves down and the ball doesn't. Because the desktop picture must still cover the top, it scales up ~7.5% at 1920x1080 to allow the shift. Measured at 1080: patch 806 -> 831.
- **Picture drop now separate from the shadow (Jace, 2026-11-23, supersedes the 25px note):** the first drop moved the shadow WITH the picture (the shadow rides the patch), so nothing appeared to change. Now `pyT` (ball bottom + gap*R) is where the shadow stays (`stage.oy`, `stage.ox = bx`), and `pyP = pyT + dropY*H` is where the PICTURE's patch goes; `desktop.dropY: 0.0926` (~100px at 1080, a trial value Jace asked for). The picture scales up to cover the top (1.17x at 1080 with 100px; 1.07x with 25px), so a big drop costs visible scene. Measured at 1080: shadow y 806 (unchanged), patch in the picture 906.
- **Desktop zoom dance (Jace, 2026-11-23, from devtools screenshots; supersedes the desktop size/drop/depth numbers above):** `desktop.dropY: 0.023` (25px at 1080, Jace's pick via the console `setDrop` helper: `DISCO_CONFIG.stage.desktop.dropY = px/innerHeight; dispatchEvent(new Event('resize'))`); the page now STARTS fully zoomed out (`startR: 0.164`, `outRatio: 1.0`: R = 177 at 1080 = the old fully-out size, no zooming further out); `refR: 0.205` keeps the shadow/patch spot placed for the old start radius (shadow y 806 at 1080) so shrinking the start size doesn't move it; `desktop.depth: 0.55` (was the shared 0.10, which let the ball swell toward the viewer while the backdrop barely changed): the picture now grows 55% as fast as the ball (`applyDepth` reads `STAGE[variant].depth` live, tunable from the console). Reason for ~0.55: the ball's bottom is `z*R0` below centre, the ground at `bgScale*266px`; they only avoid crossing for all z up to the max zoom (3.3x) when depth >= ~0.5. Measured gap ball-bottom -> shadow: 89px at start, 75 / 55 / 25 / 18px at 1.44 / 2.1 / 3.1 / 3.3x zoom; picture scale 1.24 / 1.60 / 2.15 / 2.27. Ball stays at (960,540) throughout.
- **Logo double-tap also zooms back out (Jace, 2026-11-23):** `resetAll` sets `camDistTarget = fitDist()`, so a logo double-tap returns to the page's STARTING zoom (as well as recentring the logo, stopping playback and leaving disco). Verified: desktop R 587 -> 177, phone 327 -> 125, ball stays centred.
- **Logo reset: zoom and turn together (Jace, 2026-11-23):** the zoom-out used the fast exponential camera smoothing (~0.3s) while the ball's turn is a 0.85s ease-in-out (`faceAnim`), so it zoomed out first and then rotated. `resetAll` now starts `zoomAnim` (same 0.85s `easeInOut`, interpolated in log-distance) so both finish together; any pinch/wheel or entering disco cancels it. Measured during a reset: zoom 7/25/53/81% vs turn 4/15/37/68% at the same samples (same curve, the zoom a little ahead).
- **Favicon (2026-11-24):** `disco/site/index.html` has `<link rel="icon" href="/assets/images/wjrn-favicon.png">` (the WJRN icon, same as the rest of the site). Without it browsers request `/favicon.ico`, which nginx proxies to AzuraCast, so the tab showed AzuraCast's logo. Copy this line into the Bridge City / Golden Boombox pages. Browsers cache favicons hard; a stale icon needs a new tab.
- **STATUS: The Rock Garden disco is CLOSED OUT / shipped (2026-11-23).** Live at `/the-rock-garden/disco/`, signed off by Jace. Sound-on playback confirmed good on Jace's phone, and he chose to KEEP the synthetic disco loop (no custom `discoLoop` file wanted). Open items only: the Bridge City + Golden Boombox copies (each needs its own playlist, logo, background pictures, `DISCO_CONFIG` block, nginx location blocks and feed cron line).
- **Disco room video fills the screen for any video shape (Jace, 2026-11-23):** the room-projection scale only covered the 16:9 PLAYER FRAME (x1.25), but a 4:3 video sits inside that frame with black pillarbars, which showed as bars at the sides on 1920x1080. `ytPlace`'s room branch now takes the video's real picture aspect from the feed's trimmed cover size (`reel.w/reel.h`, clamped 1..2.4), computes the picture's size inside the 960x540 frame, and scales so that picture covers the viewport both ways (x1.03), never less than the old 1.25x overscan; top/bottom (or sides) crop. Verified with a stubbed 4:3 feed against real YouTube in disco: frame 2637x1483 at 1920x1080 (picture 1978px wide >= 1920) and 2400x1350 at 1440x1080; a table check of 16:9/4:3/3:2/1:1/2.35 at 4 screen sizes all cover. Caveat: it trusts the cover's aspect; a video whose bars are burned into a 16:9 picture the feed couldn't trim would still show them.
- **Room video: baked-in bars (Jace, 2026-11-23, follow-up):** some videos still showed side bars at 1920x1080 because the bars are burned into the video's own picture and a single thumbnail frame can't reveal them reliably (a loose scan of the 70 thumbnails also can't separate bars from dark scenes). So the room scale now never assumes a picture wider than `ROOM_MIN_ASPECT` = 1.25:1 (`DISCO_CONFIG.roomMinAspect`): at 1920x1080 scale 2.93, a 16:9 video shows its central 68% x 68%, hiding side bars up to ~32% of the width in total; wider videos just lose top/bottom. Bars larger than that (or lopsided ones) would still show. Raise toward 1.0 to hide more at the cost of more cropping.
- **YouTube's centre play/pause glyph (2026-11-23): tried hiding the video for 3-3.5s to outlast it, then REVERTED at Jace's request** (he'd rather see the icon than wait). The video shows immediately on PLAYING, as before. Don't re-add a reveal delay unless asked.
- **Disco exit, lights still hanging then snapping (Jace, 2026-11-23, 2nd report):** the light specks now fade as `uDisco^2` on top of the room's alpha (`smoothstep(uDisco)`), so they're gone well before the 1.5s ramp ends, and the cove colour is clamped to [0,1] (specks were up to 1.5, which makes rgb > alpha = invalid premultiplied colour; iOS then over-brightens low-alpha pixels). Headless can't show iOS compositing, so this is the best-evidence fix, not a confirmed one.
- **Birds redrawn + clouds kept high (Jace, 2026-11-23, from a phone screenshot):** big birds drawn as a thick round-capped stroke read as gummy worms. Birds are now FILLED wings that taper to points (`drawBird`), and capped smaller (soarers 22-30px, medium 14-22px, far 8-14px). Clouds: sprite's visible bottom (~75% down) is limited to the ball's top (`stage.by - stage.R`) with a floor of 20% of the height, so they sit in the sky/over the peaks and never down by the trees; spawn waits for the stage layout and clouds are re-clamped every frame. Measured lowest cloud pixel: 329 (ball top 326) on 390x844, 20-22% of height on larger screens.
- **Disco exit tail (Jace, 2026-11-23): the club lights hung on at ~20% for 3-5s, then snapped off.** Cause: `disco` approached its target exponentially (`1-exp(-dt*2.2)`), a long faint tail, and the room's alpha was `uDisco` itself, so the specks lingered until `coveMesh.visible` flipped off at 0.002. Now `disco` is a straight **1.5s linear ramp** (both directions) and the room alpha is `smoothstep(0,1,uDisco)` (gentler start/finish). Measured exit: 0.89 -> 0.00 in ~1.7s, then exactly 0.
- **Clouds + slower wings (Jace, 2026-11-23):** bird wing-beat rates cut a lot because the small ones read as mosquitoes/dragonflies: far 6-9 -> 1.6-2.3 Hz, medium 3.2-5 -> 1.1-1.7, soarers 0.9-1.5 -> 0.45-0.75 (the `rate:` in `spawn`). Light clouds: `<canvas id="clouds">` (z -3, after `#bg` so just above the picture, under the birds), code above the birds block in `disco.js`: 4 pre-rendered sprites (overlapping soft puffs, cool grey underside layer + bright top layer, flat faded base), 190-460px wide, 4-18 px/s (bigger = nearer = faster), alpha 0.2-0.6, mostly drifting left->right, max 6 (`DISCO_CONFIG.clouds = {max}` / `clouds:false`), hidden in disco.
- **Distant birds (Jace, 2026-11-23):** `<canvas id="birds">` (z -2, under `#shadow` and the WebGL canvas, so always behind the ball), code just above `frame()` in `disco.js`. Wing-stroke silhouettes in muted `#4a4636`: small faint far flappers, medium flappers, big slow soarers that alternate glide and flaps, and the odd loose V-flock (3-7). Spawn every 2.5-7s from either side (max 9, `DISCO_CONFIG.birds = {max}` or `birds:false`), in the sky band (5% of H down to just above the ball's fully-zoomed-out top, capped 55% H); hidden in disco, paused while the tab is hidden, off with prefers-reduced-motion.
- **Autoplay-blocked detection hardened (2026-11-23):** the page used to declare "autoplay blocked" (show YouTube's play button, take touches) after exactly 3s with no PLAYING. A slow connection leaves the player BUFFERING (state 3), not idle, so `ytStart` now keeps waiting (re-checking every 3s, up to ~12s) while buffering and only falls back when the player is genuinely idle. An intermittent "second video never reached PLAYING" was seen ~2 times in ~25 headless runs and could NOT be reproduced for diagnosis (no YouTube error code was reported); the test now counts "playing" only as visible AND `pe:'none'` (`yt5.mjs`), and `window.__disco.view()` (under `?stats=1`) exposes `yt` (player state/video id/time/last error) and `want` for diagnosing it if it recurs.
- **ZOOM RANGE (Jace, 2026-11-23, supersedes the "can only zoom in" parts of the two notes above): the page STARTS in-between but you can pinch OUT again.** Three sizes per screen (`layoutStage`): `R0` = fully zoomed out = the original zoom-out limit and the size the picture was drawn for (`min(0.26*picW, 0.28*H)`); `RFULL` = ball sides touch the screen sides (`min(W,H)/2`); `stage.R` = the START size = `R0 + startZoom(0.25)*(RFULL-R0)`. `fitDist()` = camera distance for the start size; `outDist()` = distance for `R0` (`distFor(R)`); `clampDist` allows `outDist()` (farthest) down to `outDist()*0.32` (~3.7x R0 in). **Entering disco pulls out to `outDist()`** (fully out, see more room). **Depth baseline is R0**, not the start size: `viewNow()` = `ballR/R0`, picture scale = `1 + stage.depth*(z-1)`, so at the start size the picture is already ~1.02x scaled and exactly 1.00x when fully zoomed out; the shadow rides the scaled pool. Verified at 6 viewports: start = R0 + 25% toward RFULL (e.g. phone 390x844: 101 -> start 125 -> sides-touching 195), pinching/scrolling out lands exactly on R0 (101) and a second push changes nothing, ball stays on its anchor with the picture back at scale 1.
- **Logo clusters are tighter than the handoff's (Jace's call 2026-11-23: logos were dominating).** `LOGO_CELL = 0.6` in `makeSeeds`: the 7-cell logo cluster is packed at 0.6x a video shard's spacing, so the slabs (and the logo, which fits the slab) are smaller and video shards bigger. Measured at 71 videos with `?stats=1` (logs `[disco] stats {videoTileR, logoSlabR}`): original (1.0) videoTileR 0.2442 / logoSlabR 0.6171 -> 0.6: 0.2553 (+4.5%) / 0.4998 (-19%). Values 0.78/0.65/0.55/0.45 were swept; gains flatten below ~0.55. 1 = the original size.
- **Playing-shard edge**: the video clip now matches the tile outline exactly (was inset 1.5%, leaving a sliver of the cover visible round the video) and the tile's cover fades out under the video (`y.vis`). The amber pulsing ring (a handoff-spec element) is now OFF by default (`playingRing: false` in `DISCO_CONFIG`; set `true` to bring it back) — Jace's screenshot showed a thin golden pulsing line round the playing tile that read as a glowing border.
- **On load the ball starts with a logo slab (east, `faceLogo(2, true)`) square-on, centered and level — exactly the state a logo double-tap leaves it in** (Jace's call 2026-11-22; supersedes the handoff doc's "newest reel faces the viewer on load").
- **Disco loop volume**: there is deliberately no volume setting — the listener's device volume is the only control. The synth placeholder is loudness-maximised (makeup gain → compressor → limiter → clamp, peak ≈0.93); a real loop file (`discoLoop` in `DISCO_CONFIG`) plays untouched at unity gain.
- Until `reels.json` exists, `placeholderFallback: true` makes the page show the prototype's 130 placeholder tiles; flip it to `false` once the feed is live.
- **Playback = the real YouTube IFrame player, masked by the tile** (built 2026-11-23, `ytStart/ytPlace/ytStop` in `disco.js`). A 640x360 embed lives in `#yt-layer` ABOVE the canvas and, every frame, is mapped onto the playing tile's plane with a perspective `matrix3d` (`quadMatrix`: 4 projected corners of a 16:9 box centred on the tile's outline, same camera + ball matrix as the WebGL scene) and `clip-path`ed to the tile outline (0.985x so the amber ring shows). It fades out as the tile turns away (`facing`) but keeps playing. **While playing it has `pointer-events:none`, so grabbing/spinning from a playing tile works.** **One persistent player** (`yt`, `ytEnsure`), booted in the background ~1.5s after load and reused for every video via `loadVideoById({videoId, startSeconds})` (random start from `duration` in reels.json, leaving >=40% / 60s to play; if unknown it seeks on first PLAYING). Reusing it means no ~2s iframe boot per tap, and once the browser has let it play with sound (iOS needs one real tap on YouTube's own play button the FIRST time) it should stay allowed. Stale events from the previous video are ignored by comparing `getVideoData().video_id`. Stops on ENDED / error (`stopVideo()`, frame hidden, player kept). **YouTube's title/info overlays can't be switched off, only cropped:** the player renders at 960x540 and `YT_ZOOM=1.5` zooms into the middle so the title bar + bottom strip fall outside the tile outline; captions are forced off via `cc_load_policy=0` + `unloadModule('captions'/'cc')`. The tile shows its static cover underneath so there's never a blank while loading. If the browser refuses sound-on autoplay (no PLAYING within 2.5s or `onAutoplayBlocked`) the player is shown and takes touches so the tap lands on YouTube's own play button, then goes back to ignoring touches — **untested on a real phone as of 2026-11-23; iOS Safari is the likely place for it to matter.** Gotchas: YouTube refuses bare-IP origins (error 150) — test from `localhost` or the real https domain; the page needs a referrer (`<meta name="referrer">`). The old Instagram `embed-test.html` was deleted.
- **Disco + a playing video (Jace's call 2026-11-23): the ball becomes the plain mirror ball (no video, no cover, no ring on it) and the video is projected onto the ROOM at ~27% (`ROOM_VIDEO` in `disco.js`; was 22%, +5 on Jace's request).** How: the WebGL canvas is `alpha:true, premultipliedAlpha:false`; the cove shader outputs alpha `1 - ROOM_VIDEO*uDisco*uRoomVid` (see-through only in disco, only while a video is projected); the SAME YouTube player (moving an iframe reloads it) is re-styled to cover the viewport and sent behind the canvas (`#yt-layer` z-index -1). The ball stays opaque so the video never shows through it. **The page colour lives on `<html>` only — a `<body>` background paints over the video layer and hides it.** Jace explicitly rejected "cover image on every shard" (the cover is a blurry still); a live video can't be copied onto 70 tiles (cross-origin iframe pixels, and 70 players would melt a phone). If a video is playing when disco starts, no loop starts (video is the music); the video ending in disco just clears the projection.
- Local browser testing (visual judging is Jace's job — numbers only): a separate `python -m http.server` process wasn't reachable from the sandbox, but a static server **inside the same node process** as Playwright was — see how it was done in the scratchpad `smoke.mjs` if repeating.

---

## Library page (`/library`, built 2026-12-22) — `library/`
**Purpose is song requests, not browsing the collection** (Jace, 2026-12-22): no shelf/genre filters and no helper prompts around the search box; the hero copy is Jace's wording. Look-only search of the studio's records, from CrateView's public JSON (`collection.json`, `folders.json`, `track-index.json`). Jace's choices: whole collection (duplicate copies shown once); cover, artist, title, year, shelf; "Request this" opens a box with the hotline number (213) 579-3748 (constants at the top of `Library.tsx`).
- `library/feed.py` runs on the VPS **only when someone presses "Sync library"** (no cron or other schedule, Jace's call 2026-12-22). It sends conditional requests, so unchanged files cost an empty 304 and nothing is rebuilt. Output: `/var/www/wjrn-library-data/library.json(.gz)` (outside the web root), mapped in at `/library/data/`. Keeps the last good file on any error or a >50% shrink. After editing it run `bash library/install.sh` (`deploy.sh` doesn't copy it). Test: `python3 library/test_feed.py`.
- **"Sync library" button** (public): POST `/library/sync` → `library/sync_server.py` (systemd `wjrn-library-sync`, 127.0.0.1:18002) runs that check, at most once per 30s. It only sees what CrateView has published; it does not sync Discogs.
- **Song titles:** CrateView's `track-index.json` lags (rebuilt only when WordPress's "Warm queued records" step finishes), so `feed.py` also reads `releases/<id>.json` for any release the index misses (100 per press, cached in `/var/lib/wjrn-library/`, missing files asked for again only after a source file changes).

---

## About page removed (2026-12-22)
Jace removed it: `AboutWjrn.tsx` is deleted and nginx 301s `/about` and `/about-wjrn` to `/`. Sections below that mention the About page or its busts are history (`HeroQuote` still uses the same bust interaction). Menu is now Home · Stations · Library · Live.

---

## "jacewon" logo destinations (2026-12-22, Jace's call: same window, never a pop-up)
Receiver embedded on the homepage → `/player/` (full page load, so homepage audio stops). `/player/` and `/live-stream/` → `/`. `/live` → `/` via postMessage (audio survives). Older notes below about the logo popping out the player are superseded.

---

## VCR Easter egg on the live room (2026-12-22)
Clicking the VCR in `/live-stream/` (also shown at `/live`) plays Skywave's 7 tapes on the TV, with static, hiss and a CH number; the click after the last ejects. `public/live-stream/vhs.js` is a copy of Skywave's module (only `glassSize()` differs); tape list and wiring are inline in `index.html`. **A live show always wins** (Twitch ONLINE or `/live/status.json`): the tape is ejected and the VCR disabled. On `/live` the radio pauses while a tape is in. Room mode only, so not on phones or the pop-out. **Lamp:** a click anywhere outside the TV (not on a button) turns the lamp off/on (`lamp.js` + `wjrn-room-lamp-off.webp`, both copied from Skywave; same room picture).

---

## Bouncing show logo (live room countdown, 2026-12-22)
The next show's logo (white, 6% opacity, painted on a canvas) bounces DVD-style behind the countdown in `/live-stream/` (and `/live`). Files `public/live-stream/logo-<stationId>.svg` are copies of `_resources/Logos/*-single-color.svg`. Only that countdown, not the station-page TVs.

---

## One address for the live room (2026-12-22)
`/live` is the only public address. nginx 302s a direct `/live-stream/` visit there unless the query has `embed=true` (the `/live` frame) or `popout=true` (station-page pop-out TV). The floating LIVE badge on desktop `navigate("/live")`s instead of opening a tab. Older notes about the badge or visitors opening `/live-stream/` are superseded.

---

## "Live" menu item lights up on air (2026-12-22)
`NavLiveLink.tsx` (used by every header and the mobile menu — don't hand-write the link again) turns into a red glowing sign while `isChannelLive` (Twitch) **or** `wjrn_live` is online (the relay). Preview with `?fakelive=1`, clear with `?fakelive=0`.

---

## Small decisions from 2026-12-22
- **Library search** lives in `src/utils/librarySearch.ts`: artist, album, song or any mix ("pink floyd money"). The request box shows the matched song. Search-box clear X is gold (`index.css`); no stock browser colors on alerts/controls.
- Homepage crate is a link to `/library` (press-and-spring on click; drag still tilts). Its source art is `_resources/wjrn-home-crate-1a.png` (copy into `src/assets/images/`).
- **Paragraph style:** homepage and station intros are `text-neutral-400`, regular weight, `leading-[1.75]` (home 17/19px, station 15/17px with left border). Jace rejected the brighter off-white for paragraphs.
- **Station intros are Jace's own wording.** Don't rewrite them; Jace rejected Claude-written ones.

---

## Social share image
`public/assets/images/wjrn-thumbnail.jpg` — referenced in `index.html` OG/Twitter meta tags. To update: replace the file, run `deploy.sh`. No code changes needed.

---

## Live relay — 92.3 FM (`live/`, started 2026-11-25)
Twitch audio relayed on the VPS: `streamlink` (audio_only) → `ffmpeg` (128k MP3) → a standalone Icecast on `127.0.0.1:18000` → `align.py` on `:18001` (trims the mid-frame start of each connection; without it Chrome took ~4.7s to start vs 0.8s) (NOT an AzuraCast station: the 2-core box has little CPU to spare). Public: `/listen/wjrn_live/radio.mp3` and `/live/status.json` (`{"live":bool,...}`, true only while audio is actually flowing). systemd: `wjrn-live-icecast`, `wjrn-live-relay` (polls every 20s, no Twitch API keys). Server files: `/opt/wjrn-live`, `/etc/wjrn-live`, `/var/www/wjrn-live-data`. `deploy.sh` syncs only the nginx part; after editing `live/`, copy it to the VPS and run `sudo bash install.sh`. **Dial slot:** `wjrn_live` (92.3, between WJRN and TRG) in `public/player/index.html` and `PlayerContext`/`MiniPlayer`/`PopoutWidget`; skipped while offline.

**Live takeover (Jace, 2026-11-27; replaces the LIVE-button idea, no new art needed):** while on air the vintage receiver (/player/, Android TV, homepage embed) plays ONLY 92.3. Show start moves current listeners there; a paused listener is retuned quietly and stays paused; knob/arrows/preset give static + the tuning message and stay put; show end returns each listener to their previous station (WJRN if they arrived mid-show). Station cards, station pages and the mini player are unaffected: on the homepage only playback started/controlled from the receiver is taken over (`playedViaReceiverRef` in `PlayerContext`; the embed's messages carry `byUser`), and picking a card mid-show plays that station. A synced (homepage) embed only ever retunes quietly; the parent page moves real listeners. Any Twitch broadcast on the channel triggers it. Roku has the same takeover (`changeStation`/`onLiveStatusChange`/`quietTune` in `MainScene.brs`, polled by `LiveStatusTask`; build_version 2, not yet tested on a device or submitted as of 2026-11-27). Every Roku station entry needs a `live` flag: comparing a missing field to `true` crashes BrightScript.

---

## AzuraCast operational notes

### Podcast episode metadata gets stripped on auto-generation
When "automatically generate podcast episodes from playlist uploads" is enabled, AzuraCast creates a podcast episode from the upload but **strips all metadata** (artwork, title, description). The workflow to add a new episode:
1. Upload track to station playlist normally.
2. AzuraCast auto-generates a blank podcast episode.
3. **Go to the Podcast screen in AzuraCast admin** and manually fill in the episode metadata (artwork, title, description, broadcast date).

If episode artwork shows as missing/placeholder in the on-demand section — this is always the cause.

### Azuracast API auth
- `/api/nowplaying` — **public**, no auth needed
- `/api/station/{id}/podcasts` — **protected**, requires API key (403 from external)
- Podcast RSS feeds at `/public/{id}/podcast/{uuid}/feed` — **public**, no auth needed

---

## Hero quote — rotating artist spotlight (`HeroQuote.tsx`)
Sits between the header and the vintage receiver embed on the homepage. Big chunky `font-display` quote (gold `“`/`”` bookend glyphs via `#d7b158`, cream body via `#f3ede2`, the sitewide body-text color — see Design System above) with a small `#f3ede2` attribution below it, and a sculpted bust image to the right using the **exact same ambient-tilt + click-drag interaction as the About page team busts** (`AboutWjrn.tsx`) — look-at-cursor `atan2` trig, drag overrides ambient until release — just a single bust instead of a per-index map since only one is ever shown at a time.

**Mobile sizing has been tuned several rounds, all deliberate, not oversights** — as of 2026-07-24: quote text is `text-[48px] sm:text-5xl md:text-6xl lg:text-[72px]`, attribution is `text-[17px] sm:text-[22px]` (`sm:` and up untouched throughout). History, in order: attribution 22→17 (25% off); quote 32→16 and attribution 17→9 (an over-correction — a request to shrink *only* the attribution by 50% accidentally also cut the quote, which hadn't been asked for); quote 16→24, attribution 9→11 (a correction, +50%/+25%); quote 24→48, attribution 11→17 (still too small on mobile, +100%/+50%). If asked to resize again, resize only the specific element named — don't assume "the hero text" means both the quote and the attribution together. The attribution is also `text-center sm:text-right` — centered on mobile to match the quote block's own `text-center lg:text-left`, right-aligned again from `sm` up to match the original mockup.

**Bust pose-swap has no opacity transition at all — it's instant, not a crossfade.** History: originally a 500ms dissolve, which read as an objectionable "flash" (two different, non-aligned poses cross-fading slowly makes a visible double-exposure ghost); cut to 120ms as a first fix; still visibly faded, so removed entirely per direct follow-up (2026-07-24) — the `style` transition on both pose `<img>`s is just `"transform 150ms ease-out"` now, no `opacity` term, so the `opacity-100`/`opacity-0` swap on hover snaps instantly while the tilt keeps its own separate smooth transition. Kept in sync between this component and `AboutWjrn.tsx`'s team busts, same as before.

**Superseded 2026-07-24, same day**: this used to be deliberately sized *down* from the station landing pages' `lg:text-[90px]` headline (to `lg:text-[72px]`, so the hero wouldn't compete with a station page's own headline). That decision was explicitly reversed later the same day — `StationLanding.tsx`'s `<h2>` now matches this component's sizing exactly (`text-[48px] sm:text-5xl md:text-6xl lg:text-[72px] font-extrabold leading-[1] font-display`), on the theory that headlines should read as one consistent system across the site rather than the hero deliberately standing down. If you're asked to touch either headline's sizing again, keep both in sync unless told otherwise — don't silently let them drift back apart.

`HERO_QUOTES` is a plain array (`{ quote, attribution, bust, bustAlt }`) — add entries as more busts get made (Pete Rock, Bob Dylan, Linda Ronstadt as of 2026-07-24). On mount a random entry is picked (`Math.floor(Math.random() * HERO_QUOTES.length)`); a `setInterval` (`ROTATE_MS`, 16s) then live-cycles through the set with a `FADE_MS` (400ms) opacity crossfade while the page stays open — a deliberate choice over reload-only rotation, to match the site's "always-on broadcast" feel; the `HERO_QUOTES.length < 2` early-return only matters if the array is ever back down to a single entry. Clicking the headline text (not the bust — that's the tilt/drag target) manually advances to the next quote.

**Auto-rotate pauses entirely while the cursor is anywhere in the section** (`isHovering`, set via `onMouseEnter`/`onMouseLeave` on the outer `<section>` — covers both the quote text and the bust, since they're both children of it) — added 2026-07-24 so a slow reader, or someone busy fiddling with the bust tilt, doesn't glance back to find the quote already changed with no way to get back to it. Resumes with a fresh `ROTATE_MS` countdown the moment the cursor leaves (not a resumed partial one — simpler, and the interval is only ever created while `!isHovering` in the first place, via the effect's dependency on `isHovering`). Clicking the headline no longer needs to separately manage the timer either: the cursor is necessarily still hovering right after a click, so it's already paused by this same mechanism until the cursor actually leaves.

**`quote` is one plain, un-broken string — do not hand-split it into a `quoteLines` array again.** That was tried (2026-07-24) specifically to force the attribution onto the same baseline as the quote's last line, but every hand-picked line-break budget eventually produced its own bad wrap somewhere (an orphaned single word stranded alone on a line) — tuning the character budget just moved the problem, it didn't remove it. Explicitly reverted per direct request the same day ("stop breaking the quote"). The attribution now lives on its own guaranteed-separate line instead: a single `<br/>` *after* the whole quote (never inside it) followed by a `block text-right` span, so it's simply below the quote, right-aligned, independent of wherever the quote itself happens to naturally wrap.

The `<section>` root carries `-mt-[31px] md:-mt-[14px]` — a deliberate reduction of the page's global `gap-[70px]` flex-column spacing (see `NebulaHomepage.tsx`'s root div) specifically between the header and this section, not a stray leftover. `NebulaHomepage`'s gap is one uniform value shared by every top-level section, so pulling in just this one gap requires a negative margin on this component rather than touching the shared value (which would shrink spacing everywhere). The `md:` split exists because mobile and desktop were tuned to different targets on different days: desktop stayed at the original 20%-off value (`-14px` → 56px) from 2026-07-24, while mobile was tightened further (through two rounds, landing at 39px) as a target shared across all three pages' headers (see "Mobile header-to-hero spacing" below) — don't collapse these back into one unprefixed value.

Hover reveals the alt pose (`isBustHovering`, plain boolean — no per-index map needed since only one bust is ever on screen here), same interaction as the About page team busts — click no longer toggles anything, and a click-and-drag tilt while hovering keeps the alt pose showing throughout, only reverting once the cursor actually leaves the bust. See `AboutWjrn.tsx`'s note on this for the mid-drag-cursor-exit edge case, which applies here identically.

---

## Mobile header behavior (all pages) + full-screen nav (`MobileNavOverlay.tsx`)
Below `md` (768px), every page's header (`NebulaHomepage`, `StationLanding`, `AboutWjrn`) hides the center nav row and the desktop "Broadcasting / Listeners" block via `hidden md:flex` (pre-existing). The header wrapper is `justify-between` (not `justify-center`) at every breakpoint — on mobile this now spreads **three** visible items: a mobile-only Antenna icon (far left), the logo (center), and a mobile-only hamburger button (far right); on desktop it's the original logo/nav/listener-block three-up. All three mobile-only elements are `w-5 h-5`/`h-5` sized to match the mobile logo's own height and share the header's `items-center` row, so they land on the same vertical line by construction — no separate alignment logic needed.

- **Antenna** (`<Antenna className="w-5 h-5 text-red-500 animate-pulse" />`, `md:hidden`): a pared-down live-on-air signal for mobile — icon only, no "Broadcasting"/listener-count text (that stays desktop-only in its own block).
- **Hamburger** (`<Menu className="w-5 h-5" />` in a `<button>`, `md:hidden`): dispatches the same `wjrn:open-mobile-nav` custom event described below. This is now the **only** mobile menu trigger.
- **The logo always just navigates home now, at every breakpoint** (superseded 2026-07-25) — it used to double as the mobile menu trigger (tap logo → open overlay, since there was no visible affordance otherwise), but that wasn't discoverable, so a dedicated hamburger replaced it. If you're touching the logo's `onClick` again, it should be the plain `navigate("/")` handler each page's other nav links already use — don't reintroduce the matchMedia branch.
- **The logo inside the open mobile menu itself also navigates home** (added 2026-07-25) — `MobileNavOverlay.tsx`'s logo (top of the overlay) is wrapped in a `<button>` calling the same `go("/")` helper the "Home" link below it uses, closing the menu and navigating in one motion. It previously had no `onClick` at all (purely decorative), which meant tapping it just closed the menu via the backdrop's own click handler without going anywhere.

**Shared, not duplicated per-page**: `MobileNavOverlay` is mounted exactly once, in `App.tsx` alongside `MiniPlayer`, and manages its own open/closed state internally via a `wjrn:open-mobile-nav` listener — the same custom-event-to-a-globally-mounted-listener pattern already used for `MiniPlayer`'s pop-out button (`wjrn:open-pip` → `App.tsx`'s `openPip`). Each page's hamburger button just fires that event; no `matchMedia` check is needed anymore since the button itself is already `md:hidden` in CSS, so it can only ever be clicked in the mobile layout to begin with. (An earlier version had the logo do a runtime `matchMedia(...).matches` check to decide navigate-vs-open-menu; that's gone now that a dedicated always-mobile-only hamburger exists.)

If you add a new top-level page with the same header pattern, copy the Antenna/logo/hamburger three-up and wire the hamburger to `window.dispatchEvent(new CustomEvent("wjrn:open-mobile-nav"))` — don't give the overlay its own local copy again.

The homepage's vintage player iframe embed (`NebulaHomepage.tsx`, the `hidden md:block` section right after `HeroQuote`) is hidden below `md` entirely — its tuning knob/tonearm/EQ hit zones are too small to hit reliably on a phone screen. Fine from `md`/tablet up. Don't re-show it below that breakpoint without rethinking the controls' hit-zone sizes first.

In `MobileNavOverlay.tsx`, the "Our Stations" eyebrow label is `text-[#d7b158]` (brand gold), not a muted white — changed 2026-07-24 for consistency with the gold eyebrow/accent text used elsewhere (station cards, nav dividers, etc).

### Mobile header-to-hero spacing — kept equal across all three pages
Below `md`, the gap between the header divider and each page's first content section is tuned to the same **39px** on `NebulaHomepage`, `StationLanding`, and `AboutWjrn` (2026-07-24: first unified at 52px, then cut a further 25% to 39px per a follow-up request — both rounds kept all three pages equal). Each page gets there differently because each had a different starting mechanism, so don't assume one shared class will work everywhere:
- `NebulaHomepage`: `HeroQuote`'s root `-mt-[31px] md:-mt-[14px]` against the page's `gap-[70px]` (70 − 31 = 39 on mobile; 70 − 14 = 56 unchanged on desktop).
- `StationLanding`: the hero grid section's `mt-[39px] md:mt-15` — this page never used the `gap-[70px]` pattern, it's a direct `margin-top` (`mt-15` = 60px was the pre-existing desktop value).
- `AboutWjrn`: the Hero section's `-mt-[31px] md:mt-0` against its own `gap-[70px]` (70 − 31 = 39 on mobile; `md:mt-0` cancels the offset back to the untouched 70px desktop gap).

If this ever needs to change again, update the mobile-side value on all three — they're independent classes, not a shared constant, since each page composes its gap differently.

**Separately**, the page-top clear space *above* the header itself (each page's root `pt-4 md:pt-6 lg:pt-8`) is `pt-[19px] md:pt-6 lg:pt-8` on mobile as of 2026-07-25 — a 20% increase from the original `pt-4` (16px → 19.2px, rounded to 19px), again mobile-only, again the same value on all three pages. `MobileNavOverlay.tsx`'s own logo row must be kept in sync with this value (`pt-[19px]`, not the original `pt-4`) — when the overlay's internal logo sits at a different vertical offset than the real header logo underneath, opening the menu reads as the logo visibly jumping a few pixels (caught and fixed 2026-07-25). If this page-top padding changes again, update both places.

The header's own `pb-6` (space between its content row and the divider line below it) is `pb-[22px]` on all three pages as of 2026-07-25 — a 10% cut from the original 24px, applied at every breakpoint (not mobile-only, unlike the spacing rules above).

---

## Parallax
`NebulaHomepage` has scroll-based parallax on the WJRN watermark, left/right side panels, and phone. **Disabled on mobile** via `if (window.innerWidth < 1024) return;` guard in the scroll handler. Preserve this guard when editing.

---

## WJRN Vintage Player — `public/player/`

A self-contained single-file HTML player at `radio.jacewonmusic.com/player/`. It is **not** part of the React SPA — it is a standalone HTML file with all CSS and JS inline. Deploy by running `bash deploy.sh` as normal (the `public/` directory is copied into `dist/` by Vite).

### Files
- `public/player/index.html` — the entire player (HTML + CSS + JS inline)
- `public/player/wjrn-receiver-front-ko.png` — faceplate PNG overlay (1280×443px). Automatically copied from `src/assets/images/wjrn-receiver-front-ko.png` by `deploy.sh` during the build process.
- `public/player/wjrn-player-thumbnail.jpg` — visual receiver thumbnail for social share/meta previews.

### Homepage embed
There is **no** "Activate Vintage Experience" button anymore — `wjrn-vintage-exp-button.png` in `src/assets/images/` is a leftover unused asset, not referenced anywhere in the code (verified 2026-07-25; if you find this asset, don't assume the button still exists). The player is embedded directly and always-visible: `NebulaHomepage.tsx`'s "Hero — Vintage Receiver Player Embed" section renders it as a plain `<iframe src="https://radio.jacewonmusic.com/player/?popout=true&sync=1">` inside a `w-full aspect-[1280/443]` box, `hidden md:block` (hidden on mobile — see "Mobile header behavior" section for why). The `?popout=true&sync=1` query params put it in the same popout-layout + cross-frame-sync mode described below, just permanently embedded rather than opened on demand.

- **Popout vs. Backdrop Modes**:
  - **Popout Mode** (`?popout=true` in URL): Disables the credenza backdrop, resets player coordinates to `left: 0; top: 0;`, and scales based on standard `1280x443` dimensions to fill the dedicated popup window.
  - **Backdrop Mode** (no query param): Renders a `1920x1080` room backdrop scene (`wjrn-player-backdrop.jpg`) and positions the receiver absolutely at `X: 320px, Y: 340px`, scaling the entire scene proportionally to fit any screen size.
  - **Drop Shadow**: In backdrop mode, a realistic double drop shadow (`box-shadow: 0 25px 45px rgba(0, 0, 0, 0.9), 0 10px 15px rgba(0, 0, 0, 0.7)`) is applied to `#player` to visually anchor the receiver to the credenza. The shadow is cleared (`box-shadow: none`) in popout mode.

### Design
- Fixed canvas: **1280×443 pixels**. All interactive elements are positioned absolutely at precise pixel coordinates matching knockout holes in the faceplate PNG.
- The faceplate PNG sits at `z-index: 2` over the content layer.
- All UI elements (art, VU meter, ticker, tuner tick, knob hit zones) are at `z-index: 1–4` behind or above the faceplate.

### Key coordinates (all `position: absolute` within `#player`)
| Element | left | top | width | height |
|---------|------|-----|-------|--------|
| Album art | 111 | 101 | 274 | 274 |
| VU meter canvas | 423 | 104 | 151 | 79 |
| Metadata ticker | 410 | 213 | 460 | 48 |
| WJRN preset hit | 884 | 213 | 98 | 48 |
| Tuner tick | computed | 133 | 6 | 38 |
| Tuning knob hit | 993 | 212 | 188 | 67 |
| Volume knob hit | 1015 | 285 | 74 | 79 |

### WJRN preset button
Added 2026-07-24 alongside a faceplate redesign that narrowed the metadata ticker to make room for it. Jumps straight to the unlisted 24/7 instrumental-only "WJRN" stream (`STATIONS[0]`, 89.1 MHz) regardless of what's currently tuned in — `goToStation(0)` if already playing/paused, `initAudio(0)` if the player hasn't started yet. Unlike the tuning knob/tuner screen (which cycle sequentially via `switchStation()`), this always targets index 0 directly.

### Stations
```javascript
const STATIONS = [
  { name: "WJRN", frequency: 89.1, stream: "https://radio.jacewonmusic.com/listen/wjrn/radio.mp3", api: "https://radio.jacewonmusic.com/api/nowplaying/wjrn" },
  { name: "The Rock Garden", frequency: 95.5, stream: "https://radio.jacewonmusic.com/listen/the_rock_garden/radio.mp3", api: "https://radio.jacewonmusic.com/api/nowplaying/the_rock_garden" },
  { name: "Bridge City Hang Suite", frequency: 102.7, stream: "https://radio.jacewonmusic.com/listen/bridge_city_hang_suite/radio.mp3", api: "https://radio.jacewonmusic.com/api/nowplaying/bridge_city_hang_suite" },
  { name: "The Golden Boombox Sessions", frequency: 105.9, stream: "https://radio.jacewonmusic.com/listen/golden_boombox_sessions/radio.mp3", api: "https://radio.jacewonmusic.com/api/nowplaying/golden_boombox_sessions" }
];
```

### Tuner tick position formula
- 88 MHz → X: 659px, 108 MHz → X: 1075px (416px / 20MHz = 20.8 px/MHz)
- `tickLeft = 659 + (freq - 88) * 20.8`

### Audio architecture
- Standard `<audio>` element with `crossOrigin="anonymous"`
- `AudioContext` → `AnalyserNode` (fftSize: 256) → `GainNode` → destination
- Separate `noiseGain` node for white noise static (procedural AudioBuffer, no external files). **Connects directly to `audioCtx.destination`, bypassing `outputSilencer`** (unlike `gainNode`, which routes through the silencer and is muted when `isSynced`) — the tuner static is a one-shot decorative effect on station change, not the actual stream, so there's no double-audio risk in letting it play even when this instance is embedded/synced on the homepage. If you ever hear "no static on the homepage embed" reported again, check this connection first.
- All audio initialized on first user click (browser autoplay policy)

### Cross-frame sync gotcha (`NebulaHomepage.tsx`'s `sendCurrentState`)
The effect that keeps this embed in sync with the real (audible) player used to send the iframe a `pause` message whenever the real audio was merely `"connecting"` (buffering) — not just when genuinely idle. Since every fresh play passes through a connecting phase, this raced against the iframe's own just-started local (muted) playback and paused it right after it started, leaving the embed stuck showing "paused" with a dead ticker until a second interaction (fixed 2026-07-24). The current logic only mirrors a pause when the real player is genuinely idle-while-loaded or fully stopped — never during `"connecting"`. If touching this effect, preserve that distinction; it's easy to reintroduce by adding a blanket `audioState !== "playing"` check back in.

### Google TV app = direct audio, no Web Audio (added 2026-11-15)
The TV app is a WebView on `/player/`. On the TV the Web Audio chain caused intermittent distortion, distorted tuner static and low volume (desktop/phone were clean). `directAudio = /Android/i.test(userAgent)` in `public/player/index.html` makes `initDirectAudio()` play the stream straight through `<audio>` (volume 1.0; TV remote sets loudness) with a stub `audioCtx` so the many `if (!audioCtx)` "started" checks still work. Consequences on Android only: EQ/balance/mono knobs inert, no tuner static, mute via `audioEl.volume`. **VU needle is simulated**: slow overlapping sines around mid-scale (no per-frame `Math.random()` — that read as jagged), smoothing `attack = 0.05` both directions for a floaty rise/fall, and "playing" is keyed off `!audioEl.paused` not `playerState` (stale `playerState` after TV sleep/reconnect had left the needle twitching in place; `onplaying` also resyncs it). Smoke is also off on Android (see TV perf memory).

### Interactions
- **Click anywhere** → init audio + start WJRN stream
- **Click artwork** → toggle play/pause
- **Volume knob click** → toggle mute/unmute
- **Tuning knob click** / **Tuner Screen click** → cycle to next station with static noise sequence
- **Loudness, Bass, Mid, Treble knobs** → interactive EQ cut / tube saturation filters
- **Power button click** → toggle mute/unmute (displays POWER – OFF / POWER – ON)

### Paused state UI
- Artwork: play icon (▶) or pause icon (⏸) overlay container `#art-overlay`
- Ticker: displays static centered "PAUSED – [STATION NAME]"

### Ticker Logic & Scrolling
- **Modes**: `A` = static centered text (pre-play, paused, tuning/volume alerts), `B` = metadata marquee, `C` = station description marquee.
- **Marquee Mechanism**: Seamless marquee loop measuring `el.scrollWidth` and duplicating text to fill the 460px width (was 569px before the 2026-07-24 faceplate redesign added the preset button — check for any other stray `569` literals if resizing again, there were three: initial `tickerX`, the repeat-count math, and the reset value in `setTickerScroll`).
- **Vertical Alignment**: Centered vertically via `display: flex; align-items: center;` combined with horizontal offsets.
- **Reset Prevention**: To prevent text from jumping back to the right side on the 15-second metadata polling interval, `setTickerScroll` checks `currentTickerText` and returns early if the mode and text have not changed.
- **Edge fade**: `#ticker-wrap` has a `mask-image`/`-webkit-mask-image` linear-gradient fade (`transparent 0%, #000 6%, #000 94%, transparent 100%`, matching `.mask-marquee` in the React app's `index.css`) so scrolling text softens into the background at the edges instead of clipping hard.

### Responsive Scaling
- Centered automatically in viewport using Flexbox.
- Scales proportionally on window resize based on viewport width & height using `Math.min(window.innerWidth / 1280, window.innerHeight / 443)` to prevent clipping on all screens.

