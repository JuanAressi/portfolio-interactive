# portfolio-interactive

Interactive 3D portfolio (Three.js + CSS3D monitor card). Public URL on GitHub Pages.

## Skill routing

When the user's request matches an available skill, invoke it via the Skill tool. When in doubt, invoke the skill.

Key routing rules:

- Product ideas/brainstorming → invoke /office-hours
- Strategy/scope → invoke /plan-ceo-review
- Architecture → invoke /plan-eng-review
- Design system/plan review → invoke /design-consultation or /plan-design-review
- Full review pipeline → invoke /autoplan
- Bugs/errors → invoke /investigate
- QA/testing site behavior → invoke /qa or /qa-only
- Code review/diff check → invoke /review
- Visual polish → invoke /design-review
- Ship/deploy/PR → invoke /ship or /land-and-deploy
- Save progress → invoke /context-save
- Resume context → invoke /context-restore
- Author a backlog-ready spec/issue → invoke /spec

## Project context

Personal portfolio of Juan Aressi (Systems Engineer, full stack developer, co-founder of Cubrama).
The 3D desk scene (Three.js + CSS3D monitor) is the core of the project and must be preserved.
Goal of the current work: redesign for clients, show client projects, proper mobile layout,
and a cleaner, faster implementation.

## Working rules

- Work one ticket at a time, on its own branch. Do only what the ticket asks; list anything
  out of scope in the final report instead of fixing it.
- Code, identifiers and comments in English. UI copy in Spanish and English.
- Verify every ticket with: unit tests, build, e2e, and screenshots at 1440x900 and 390x844.
- At the end of each ticket, update the "Commands" and "Roadmap" sections of this file.
- Never kill processes by name pattern (pkill -f, killall). Only stop processes this session
  started, by PID. Other projects may be running on this machine.
- Never use git worktree remove --force on a worktree that has junctions or symlinks to node_modules; remove the link first.
- OG images and icons are committed PNGs. If name, role, scene framing or favicon change, run
  npm run og:generate and npm run icons:generate in the same ticket.

## Commands

Requires Node >= 22.23 (Astro 7). The site is served at `/`. `BASE_PATH` overrides the base for
`astro` and Playwright, and `SITE` overrides the site URL for `astro` (`SITE=https://example.com
npm run build`). Both are read from the environment, not from a `.env` file; the production
defaults are in `astro.config.mjs`.

Spanish lives at `/` and English at `/en/`. Both are `src/components/Portfolio.astro` with a
different `locale`; the text is in `src/i18n/es.ts` and `src/i18n/en.ts`, which must have the same
keys (`src/i18n/dictionaries.test.ts`). The monitor's job cards stay in `src/js/jobs-data.ts`.

- `npm run dev` — Astro dev server (`http://localhost:4321/`)
- `npm run build` — static build into `dist/`
- `npm run preview` — serve `dist/`
- `npm test` — Vitest unit tests
- `npm run test:e2e` — Playwright against `astro preview` (needs a fresh build)
- `npm run check` — `astro check` (types for `.astro` and `.ts` files)
- `npm run verify` — unit tests, build and e2e
- `npx wrangler dev` — serves `dist/` on the Workers runtime, with `public/_headers`, the 404 page
  and `html_handling` applied (`astro preview` applies none of them; needs a fresh build)
- `npx wrangler deploy --dry-run` — validates `wrangler.jsonc` and the assets without uploading.
  Production deploys come from `.github/workflows/deploy.yml` on push to `main`; pull requests run
  the same pipeline without the deploy step
- `npm run models:optimize` — rebuilds every model in `src/assets/models` from the originals in
  `assets-src/models` (out of the bundle); each model's steps are in `scripts/optimize-models.mjs`.
  Every model ends as one mesh per material (`join`, `prune`); the keyboard and the books share one
  material because the scene overrides their color (`merge-materials`)
- `npm run og:generate` — captures the internal `/og/<locale>/` pages into `public/og-<locale>.png`
  (1200×630) over its own dev server, and the internal `/og/project/<locale>/<slug>/` pages (the project on
  the monitor, still) into `public/og-projects/<slug>-<locale>.png` (T9b; the project list is in the script). Rerun it when the name, the role (`meta.role`) or the scene
  change; the PNGs are committed and neither the build nor CI generates them. Like
  `poster:generate`, it launches Chromium on the real GPU (`scripts/real-gpu.mjs`: D3D11 on Windows,
  GL/EGL elsewhere) and fails if WebGL is SwiftShader or llvmpipe
- `npm run poster:generate` — captures the scene's first frame (Home, no text) at 1440×900 and, on the
  phone, the top window (390×844 viewport) into `public/posters/poster-{desktop,mobile}.webp`, the still the page shows until the scene renders,
  without WebGL, and with Save-Data (`navigator.connection.saveData`). Needs a fresh build; committed.
  Rerun when the scene, the lights or the Home camera change. On the real GPU like `og:generate`
  (`scripts/real-gpu.mjs`); it refuses a software renderer.
- `npm run og:generate -- --only=how` — the same on the real GPU for the "How it's made" page only: `/og/how/<locale>/`
  into `public/og-how-<locale>.png` (T12b). Use `--only=how` so the home and project images stay as they are.
- `npm run lighthouse` — Lighthouse 13 (performance, accessibility, best practices, SEO) on the built site, on the
  real GPU (`scripts/real-gpu.mjs` flags), for `/`, `/en/`, a project page and "How it's made", desktop and phone.
  It serves `dist/` with `astro preview` (started and stopped by the script) and writes `docs/perf/lighthouse.json`:
  `after` is the run, `before` is the previous one (`--keep-before` keeps the old `after`). Build first.
- `npm run test:e2e:browsers` — the browser suite on Firefox and WebKit too (`scripts/test-browsers.mjs` sets
  `CROSS_BROWSER`, which adds those projects in `playwright.config.ts`; CI runs Chromium only). Playwright installs
  them once: `npx playwright install firefox webkit`. Chromium-only checks (CDP throttling, `first-paint`) skip there.
- Accessibility: `tests/a11y.spec.ts` runs axe (`@axe-core/playwright`, WCAG 2 A and AA) on every route and state;
  serious and critical violations fail. The site's own frame (SofiGior) is excluded: it is not ours.
- `npm audit`: the dev-only findings left are in `@gltf-transform/cli` (its fix is a major, 3.x, breaking
  `models:optimize`); documented, not forced.
- `npm run perf:js` — measures the built JavaScript (gzip): what the home loads before the scene, and the whole build
  (`scripts/measure-js.mjs`). The numbers committed in `docs/perf/js-size.json` are the "before" (847e1bc) and the
  "after"; the e2e of "How it's made" fails when the build no longer matches the "after", so measure again and commit.
  Lighthouse (all four categories, real GPU) is measured by `npm run lighthouse` and kept in `docs/perf/lighthouse.json`.
  The page reads these files, and the test counts, at build time (`src/data/build-facts.ts`).
- `npm run icons:generate` — builds `favicon.ico` and `apple-touch-icon.png` from
  `public/favicon.svg`; also committed
- `/styleguide/` — internal page (noindex, out of the sitemap) with the tokens, the type, the
  `LineSignature` at rest and active, the two `Button` variants and the favicon at 16, 32 and 180 px.
- `npm run captures:generate [-- <slug> ...]` — captures the client projects (list in
  `scripts/generate-captures.mjs`) into `assets-src/projects/<slug>/<desktop|mobile>/` as WebP under
  300 KB: `hero`, `frame-NN` (one per scroll step of 80% of the viewport) and `long` (the steps
  stitched below sticky headers, without floating widgets and with sticky columns in place, scaled
  down to fit). Also writes `assets-src/projects/index.html`, a contact sheet of all
  of them. Out of the bundle and committed; rerun when a project's site changes. It scrolls step by
  step instead of `fullPage` so scroll reveals run and pinned sections render; the page's JS runs on
  Playwright's paused clock and `Math.random` is seeded, so two runs give the same frames. Needs
  network; takes a few minutes

- `npm run scene:profile [-- --modes d3d11,swiftshader] [--out docs/perf/<name>]` — measures the
  scene per section (Home, Work, About, Contact) at 1440×900 and 390×844 (CPU 4× slower), on the
  real GPU (`d3d11` on Windows, `gl-egl` elsewhere; default `<gpu>,swiftshader`) and on SwiftShader.
  It refuses a real-GPU mode whose renderer is SwiftShader. Draw calls and triangles (shadow passes
  included), textures, frame and render time p50/p95 over 5 s of scroll, JS heap, plus an inventory
  of every mesh with what the camera path never sees (desktop, ultrawide and mobile aspects). Needs a fresh build; writes
  `docs/perf/baseline.{json,md}` (the T13 numbers and the proposed budget). `--compare
  docs/perf/baseline.json` also writes `<out>-comparison.md`; `--inventory-only` prints just the
  inventory. Takes about 10 minutes,
  most of it SwiftShader; do not run anything else meanwhile or the times are not comparable

- `npm run scene:bake [-- --samples 192 --resolution 2048 --blender <path> --skip-build]` — lights the
  static scene in Blender and writes what the site loads: `src/assets/models/room.glb` (the room,
  desk, props and cube as three meshes with the lightmap's uv set in `TEXCOORD_1`) and
  `src/assets/lightmaps/room-{base,monitor}-{2048,1024}.webp`. Steps (`scripts/bake/`): `astro build`;
  `export-scene.mjs` opens `?debug=bake`, which builds the scene's source (`src/js/static-source.js`)
  and takes out its geometry (`userData.bakeOnly` for what no camera ever sees: it blocks light and
  takes no room in the atlas) and its lights; `bake.py` runs in headless Blender 5.2 LTS (Cycles on
  the CPU, OpenImageDenoise through the compositor; settings in `bake-config.json`) and bakes two
  maps, A (every light but the screen's) and B (the screen's, with a white light); `finalize.mjs`
  optimizes. Takes about 10 minutes on 12 cores. Blender: `--blender`, `$BLENDER`,
  `~/.local/opt/blender/blender` or `blender` in the PATH. The result is committed, like the OG
  images. **If the static geometry or the lights change (room, desk, props, cube, light
  parameters), run it in the same ticket**: the scene does not build them at run time any more.
  Light units, calibration and numbers: `docs/perf/bake-notes.md`
- `npm run camera:measure -- --out <file.json> [--dist dist]` — the camera's linear and angular speed per frame
  while the page scrolls (slow, flicked, and a nav jump), on the real GPU, 1440×900 and 390×844.
  `-- --report <before.json> <after.json> --out <file.md>` writes the comparison table and a chart. Needs a build
  with `?debug=perf`'s `camera()`; the numbers of the damped camera are in `docs/perf/camera-motion.md`
- `npm run contrast:measure [-- --dist dist --out docs/perf/contrast]` — the WCAG ratio of every text of every
  section, in both languages, over what is really behind it, on the real GPU (method in `scripts/contrast-lib.mjs`:
  the worst pixel under the glyphs). Fails under 4.5:1. `tests/contrast.spec.ts` runs the same check in CI on
  software WebGL. Needs a fresh build. **Rerun when the lights, the poses, a text color or a section's layout change**
- `npm run scene:capture -- --out <dir> [--dist dist] [--viewport desktop|mobile] [--points 6,7]` —
  screenshots of the scene at nine points of the camera path, 1440×900 and 390×844, on the real GPU,
  from any built `dist/` (to compare against `main`, build it in a worktree and pass its `dist`).
  `npm run scene:diff -- <dirA> <dirB> [--out <dir>]` counts the pixels that differ per image and
  writes a side-by-side of each pair. Two captures of the same build differ by at most 1 level

Scene conventions (T14, T15): the static scene is not built at run time: `src/js/baked-room.ts` loads
`room.glb` and two lightmaps and draws albedo (vertex colors) × (map A + map B × `uMonitorColor` ×
`uMonitorIntensity`) with a patched `MeshBasicMaterial`, no real-time lights or shadows for it. The
procedural pieces (`src/js/geometry-parts.ts`, shared materials in `src/js/scene-materials.ts`) and
the models are only built by `static-source.js`, for the bake. Every mesh has a stable `name` and
`userData.static` / `userData.bakeGroup` (`room`, `desk`, `monitor`, `props`); new static geometry
goes there and gets baked. The monitor, its screen and the real lights stay dynamic (the lights only
light the monitor now). The room takes the color of what the monitor shows with
`setMonitorLight(color, intensity)` (exported by `src/js/scene.js`, 400 ms, none with reduced
motion): 1 is the screen's light as it was baked (`MONITOR_BAKE_INTENSITY`), 0 is off.

Camera (visual-feel): the poses of `camera-poses.ts` are waypoints. The scroll moves the camera from one
section's rest position to the next over 88 % of the way (`HOLD_SHARE`, smootherstep), and
`camera-damping.ts` follows that on a critically damped spring with a top speed; the scene reports itself
settled only once both are still. Reduced motion jumps at each section's anchor, undamped.

Texts (visual-feel): on the desktop they sit straight on the scene, with `--text-shadow-scene` and no panels
(Contact keeps its card). `[data-reveal]` elements fade in and out with the scroll (`src/js/reveal.ts`,
IntersectionObserver; nothing is hidden without JS or with reduced motion). New text in a section gets
the attribute.

Loading any page with `?debug=perf` loads `src/js/perf-debug.ts` (a separate chunk) and exposes
`window.__perf` (`snapshot()`, `start()`/`stop()` for a recording, `inventory()`, `scroll()` for the
eased scroll, each section's rest position and whether scroll and camera settled, `camera()`, `cubeInFrame()` for the box of the cube on the desk (T10: the Experience panel
must not cover it), `monitorScreen()` for where the monitor's screen lands in the
frame: the section camera's rules are checked on it) and
`window.__scene.setMonitorLight` (what `scene:capture` uses) and `monitorLight()` (the light the screen gives
the room now, `{ color, intensity }`: T9's e2e reads it). A normal visit neither loads nor
exposes it (`tests/perf-debug.spec.ts`). `?debug=bake` builds the scene's source instead of loading
the baked one and exposes `window.__bake.export()` (`scene:bake` only).

Absolute URLs (canonical, hreflang, `og:image`, JSON-LD, robots, sitemap) come from `site` and
`base` in `astro.config.mjs`. The head text is under `meta` in the dictionaries, and the links
shared by Contact and the JSON-LD are in `src/data/profile.ts`.

Response headers live in `public/_headers`. Every matching rule applies and repeated headers are
joined, so `/_astro/*` detaches the `Cache-Control` from `/*` before setting `immutable`. Only files
with a content hash may be `immutable`: that is everything under `/_astro/`, `.glb` and `.woff2`
included.

The e2e suite needs `npm run build` first and filters a single console message: the
`GPU stall due to ReadPixels` warning SwiftShader's compositor emits (`tests/console-problems.ts`).
For measurements on the real GPU, launch Chromium with `--use-angle=gl-egl`; Playwright's default
is software WebGL, where a frame takes seconds.

`src/assets/fonts/Manrope/Manrope-Variable-latin.woff2` is generated from the TTF in
`assets-src/fonts/Manrope` with `pyftsubset` (needs `fonttools` and `brotli`):
`--unicodes` set to Google Fonts' latin range, `--layout-features='*' --flavor=woff2`.

Under a coding agent (`AI_AGENT` set), `astro dev` and `astro preview` detach as background
servers; stop them with `astro dev stop` / `astro preview stop`, or pass `--ignore-lock` to
keep them in the foreground (Playwright's `webServer` relies on this).

## Design decisions (agreed)

- Identity: the colored "code lines" motif (bars, dots, squares). Gray at rest, color when
  active/hovered — same language as the Rubik cube logo. One row of lines per section as a
  signature, not repeated filler.
- Section titles have no numbering ("02 / projects" style is banned).
- Text entrance: the glitch runs over text already in the HTML (`[data-glitch]`), on the first load
  of the session and on arrival from a language link. Never with prefers-reduced-motion.
- Hero entrance: the one the site had before T8 (the line's marks slide in, the name comes from the right,
  the texts in sequence, the nav last at 1.3 s). The nav is clickable from the first frame.
- Texts fade in (14 px rise, staggered) as they come into view and out as they leave.
- No solid blocks behind texts: legibility comes from framing and a soft shadow, 4.5:1 at least.
- The URL hash follows the active section (`replaceState`, no hash at Home), so a reload or a
  language link stays on the section.
- Fonts: Manrope for text; JetBrains Mono only for metadata (years, role, tech tags).
- Favicon and Home nav button: mini cube.
- Default language Spanish at `/`, English at `/en/`.
- Mobile: 3D scene in a fixed top window (~40% of the viewport), content below on a solid
  background; text never over the 3D scene. Bottom nav pill stays, showing the active
  section label; content reserves bottom space so the nav never covers it.
- Camera: one continuous, damped move tied to the scroll, as the original site felt: each section's pose
  is a waypoint, with soft ends and no long plateaus (reversible). Never block or hijack native scroll.
- Scroll hint: in the hero, a gray line filling with color, hidden after first scroll.
  Desktop: right progress bar split into one segment per section.
- Projects: Voryn and SofiGior (sofigior.com). On desktop the monitor shows the live site.
  Employers stay as a separate Experience section, readable without hover.
- Contact: main CTA is a personal mailto ('Escribime'), secondary LinkedIn; GitHub and CV below.
  Cubrama appears only as a small footer link ('Cofundador de Cubrama').
- Tokens (`src/styles/tokens.css`, imported by `global.css`): colors, the agreed gradients, the radii
  (control 12px, card 16px, window 20px, pill) and the two fonts. Section colors: home and Voryn blue,
  SofiGior pink, Experience green, Contact orange, rest state gray.

## Roadmap

Phase A — base (no visual changes)

- [x] T1 Migrate build to Astro 1:1
- [x] T2 Scene bugs and cleanup (duplicated desk, loader onError, dead code, source maps)
- [x] T3a Assets and render-on-demand (requestRender, lighter models, woff2 font)
- [x] T3b Deferred 3D and light mobile scene
- [x] T4a Language routes with server-rendered text
- [x] T4b SEO/OG, favicon, sitemap, 404
- [x] T5 Deploy to Cloudflare Workers: first real deploy verified on 2026-11-03 at https://portfolio.juan-aressi.workers.dev
  - Still open: private repo and turning off GitHub Pages (manual), custom domain (see Readme).

Phase B — redesign

- [x] T6a Project captures (`npm run captures:generate`) for the mockups and T9
- [x] T6b Design tokens and primitives: `tokens.css` (values that matched the site exactly are replaced
  in `global.css`; the rest waits for the tickets that use them), JetBrains Mono 400/500 subsets (latin +
  Spanish), `LineSignature` and `Button` with unit tests, `/styleguide/` with e2e. `/` and `/en/` match
  `main` pixel for pixel at 1440×900 and 390×844. Favicon: isometric cube in `#6366f1`/`#334155`/`#1e293b`
- [ ] T6 Identity tokens and mockups
- [x] T7 Mobile layout (below 768 px wide or 600 px high): the scene is a window at the top (12 px
  sides, 38svh, `--radius-window`), sized by a ResizeObserver; the solid band hides what passes behind it
  and under the nav; the nav is a pill 12 px from the sides, 60 px high, with the active item's label; the
  languages are a pill in the window; h1 44 px, h2 32 px; the mobile poster is the window's still.
  `uExposure` unchanged: the poster's mean luma is 0.88 of `main` (within −15 %). Desktop pixel for pixel
  equal to `main` at 1440×900. Screenshots at 390×844 in `docs/screens/t7/`. Known: the home window opens
  on the monitor's idle screen (the start pose is T8).
- [x] T7c Mobile layout polish: one line signature row per section on the phone (its first row; the
  extra blocks of Home and About are hidden), everything left-aligned (Experiencia and Contacto with
  their lists), no vertical decorative lines or right progress bar on the phone. Desktop unchanged
  (the rules sit in the native media block). On the phone the active section is the one that has
  passed the window's band + 32 px (`scroll.ts`), not the middle of the screen: a short Work used to
  lose to About when the page landed on it (`/en/#work`). e2e in `tests/mobile-polish.spec.ts`.
  Screenshots in `docs/screens/t7c/`.
- [x] T7b Section-based camera (holds + transition bands): one pose per section and layout as data in
  `src/js/camera-poses.ts` (its framing rules in `FRAMING`). The camera holds still while a section is
  in view and moves only in a band of 35 % of the viewport before the next section's anchor (the same
  anchor the nav uses), with ease in-out; it is a function of the scroll, so it reverses. Reduced
  motion jumps at the anchor. Mouse sway is gone: the camera is still while a section is in view
  (the design decision). GSAP ScrollTrigger was not used: the scroll is ours (FakeScroll lerp) and a
  second scroll source would fight it; the bundle grows by 0 (it shrinks 0.9 KB gzip without the old
  curve). The skill `greensock/gsap-skills` is installed in `.agents/` and `.claude/` (not committed).
  Desktop progress bar: one segment per section (passed full in `--gradient-blue`, current partly,
  the rest `rgba(255,255,255,0.14)`). The last section's anchor never passes the page bottom, so the
  phone's last section gets its camera at the bottom. The scroll eases onto its target within 0.05 px
  so anchors are reached exactly. Monitor geometry in `src/js/monitor-screen.ts`. The inventory (what
  no camera sees) now samples the layouts' poses; the room's four meshes keep the same visibility, so
  the baked room does not need a new bake. Posters regenerated (Home moved). OG not regenerated: the
  share image is the Contact pose and its framing is unchanged. `scripts/generate-og.mjs` now writes
  its output with `fileURLToPath` (the `URL` pathname broke on Windows). Screenshots in
  `docs/screens/t7b/`. e2e: `tests/section-camera.spec.ts`; units: `camera-poses.test.ts`.
- [x] T8 Hero: the name (80 px desktop, 44 px phone, with the entrance glitch), the role in mono (14 px,
  uppercase, `--color-meta`), the pitch, two `Button`s ("Ver trabajos" / "Hablemos", through `data-scroll-to`)
  and one `LineSignature` active in blue. The rotating texts and the `header` copy are gone. The scroll cue
  is a 2 px line (`rgba(255,255,255,0.14)`) filled with `--gradient-blue` in a loop, with "SCROLL" in mono;
  the first scroll hides it (`is-scrolled` on the root), static with reduced motion.
  Entrance: everything ends by 800 ms (`tests/hero.spec.ts` reads the animations); the nav joins at 300 ms
  and takes clicks from the first frame (no `pointer-events: none`); a click is marked at once (the
  scroll controller keeps that section active until the scroll arrives), so the nav answers in under
  300 ms from the load. The subtitle's `text-gray` is `--color-meta` now. The start pose is T7b's Home
  (the monitor small on the right, the whole desk), so the camera did not change in T8.
  Monitor at rest: a screen saver in the CSS3D card (`src/js/work-card.ts`): six rows of the line motif in
  gray on `#0b1016`, one row lit at a time, every 4 s; still with reduced motion. Posters: no visible
  change (the poster is captured without the CSS3D card and the framing did not move). OG: not
  regenerated here, see the report of T8: this machine renders the room at the low tier, and the
  output differs from the committed images with the same framing. Screenshots in `docs/screens/t8/`.
- [x] T0c Share images and posters on the real GPU: `og:generate` and `poster:generate` launch
  Chromium with D3D11 (Windows) or GL/EGL and fail on SwiftShader/llvmpipe (`scripts/real-gpu.mjs`,
  unit tests in `scripts/real-gpu.test.mjs`). OG and posters regenerated with the T8 hero.
  Screenshots in `docs/screens/t0/`.
- [x] T9 Projects with the monitor: `#projects` ("Trabajos" / "Work") between Home and `#experience`
  (the old `#work`, "Experiencia" / "Experience"). Nav: Inicio (mini cube), Trabajos, Experiencia, Sobre mí,
  Contacto. Data in `src/data/projects.ts` (captures copied to `src/assets/projects`, the optimized
  `assets-src/projects`). Desktop: cards (buttons) on the left, the monitor in the scene, the detail on a
  solid panel on the right. Cards select on hover, focus and click; the store is `src/js/projects-state.ts`
  (selected project, section in view, browsing), the page's controls are `src/js/projects-dom.ts`, the
  screen's DOM is `src/js/project-screen.ts`, and the scene draws the screen (CSS3D, `scene.js`).
  SofiGior is embedded in an iframe (its headers allow it: no X-Frame-Options, no frame-ancestors), created
  only while the section shows it and interactive only while browsing (Explorar / Volver / Esc; the camera
  goes to the screen, 90 % of the window). Voryn is not embeddable (its CSP allows only Tiendanube as an
  ancestor): its capture scrolls slowly on the screen, static with reduced motion. The light is the
  project's color while the section is in view, and a low neutral light (`MONITOR_IDLE_INTENSITY`) at rest.
  Phone: the cards are links to the project pages, the one in view (IntersectionObserver, by its ratio in
  the band) picks the project, and the window shows its capture (no site). Sandbox: `allow-same-origin` is
  needed for the site to run (CORS otherwise); Chrome warns about it, so the frame exists only while shown.
  Posters and OG regenerated (the room's idle light changed). e2e: `tests/projects.spec.ts`; units:
  `projects-state`, `projects-dom`, `project-screen`, `project-explore`, `src/data/projects`. Screenshots in
  `docs/screens/t9/`. The "Ver caso" links go to the project pages of T9b.
- [x] T10 Experience: the list of jobs (`src/components/Portfolio.astro`, `src/styles/experience.css`). Persiscal
  runs "Feb 2025 — Nov 2026" in both languages (`src/js/jobs-data.ts`). Desktop: a solid panel on the right, the rows
  are buttons (hover, focus and click select; the first is active on entering), the active row has a green
  `LineSignature`, and the monitor shows the active job while the section is in view (store
  `src/js/experience-state.ts`, controller `src/js/experience-dom.ts`, the scene reads the store). The panel sits high
  enough to end above the cube at 1440×900 (checked on the projected box, `cubeInFrame()`). Phone: an accordion, the
  open row shows role, outcome and technologies, and its line signature (one row per section, T7c). e2e:
  `tests/experience.spec.ts`; units: `experience-state`, `experience-dom`, `jobs-data`. Screenshots in `docs/screens/t10/`.
  Known, outside T10: a page opened on `#experience` on the phone lands with the section’s top under the window
  (the browser’s own fragment jump runs after `scroll.ts` placed it, so the 16 px under the band is lost).
  Not changed here: it is the same in `main`.
- [x] T11 About and Contact: About is the text on a solid panel on the left (desktop, clear of the monitor),
  the stack chips in mono, and its line signature is gray at rest and orange while the section is in view
  (`data-section-signature`, `src/js/section-signature.ts`). Contact: "¿Tenés un proyecto?" / "Got a project?",
  the primary mailto button and LinkedIn, GitHub and the CV in a row, and the footer (credit to Cubrama with the
  link, and "Cómo está hecho" / "How it's made", which the T12b page answers). The copy is in
  `src/i18n/es.ts` and `en.ts` (`about.text`, `contact.*`, `footer.*`). Styles in `src/styles/about-contact.css`.
  The camera poses did not change, so the share image and the posters did not need a regeneration. `#work` lands
  on Projects (`LEGACY_SECTION_HASHES` in `src/js/scroll.ts`). The console prints one `console.info` line with the
  name and the link (`src/js/signature.ts`); `tests/console-problems.ts` counts only errors and warnings, and
  `collectConsoleSignature` reads the line. `public/humans.txt`. e2e: `tests/about-contact.spec.ts`; units:
  `section-signature`, `signature`, `scroll-hash`. Screenshots in `docs/screens/t11/`. Left for a cleanup: the
  dead rules of the old lists in `global.css` (`.company-item`, `.right-aligned-panel`, `.vertical-line`,
  `.little-dot`, `.horizontal-fade-in`, `.section-signature`).
- [x] T12 Final QA and Lighthouse (`chore/final-qa`)
  - Lighthouse on the real GPU for `/`, `/en/`, a project page and "How it's made", desktop and phone, before (`main`, 671eabc)
    and after, in `docs/perf/lighthouse.json`. Every target met: accessibility, best practices and SEO >= 95; performance
    >= 90 desktop (home es 90 -> 91) and >= 80 phone (all 97-100). The page reads the table.
  - axe (WCAG 2 A/AA, serious and critical) on every route and state: 0 violations. Keyboard walk: every stop has a visible
    focus, and the nav reaches each section (`tests/a11y.spec.ts`).
  - Fixed: the phone landing (a section's title under the window: `scroll-margin-top` in `global.css`); the nav latency test
    measures the input event (3 ms desktop, 14 ms phone with 4x CPU; the boot's longest main-thread task, 200-330 ms, stays a
    known cost); probe WebGL contexts left alive (Firefox lost the scene's context); the dead CSS of the old lists (pixel check:
    29 of 30 captures identical, the other within the noise of the same build).
  - npm audit: astro 7.4.13 (a moderate advisory on @astrojs/node's image endpoint, not used here). Left: 4 moderate, dev-only,
    all in @gltf-transform/cli (its fix is a major, 3.x, breaking `models:optimize`); documented, not forced.
  - Tests: Chromium 194 pass. WebKit 193 pass, 1 skipped (`first-paint`, a Chromium API). Firefox 178 pass, 16 skipped, each
    with a reason in the spec: `test.fixme` where a test waits for the scene's monitor after several scene boots in one run
    (it passes alone, in 4-7 s; the Experience, hud-polish, i18n, about and no-webgl specs), and `first-paint`.
  - Live smoke test (https://portfolio.juan-aressi.workers.dev, after the deploy of this ticket): 15 routes answer 200 (the
    home, the English home, two project pages in each language, How it's made in each language, styleguide, robots, sitemap,
    humans.txt, the share images, the poster); an unknown path answers 404 with the 404 page. The scene renders on desktop
    (5.1 s) and on the phone (1.7 s). The console has only the 404 response of the unknown path (expected) and SwiftShader's
    GPU notice on this machine (headless Chromium without a GPU).

Phase C — scene performance (no visual changes; compare against `main` with screenshots)

- [x] T13 Measurement: `?debug=perf` hook, `npm run scene:profile`, baseline and budget in `docs/perf/`
- [x] T14 Geometry: static pieces merged by material (draw calls −52% on desktop), monitor's hidden faces dropped, bake-ready names and `userData`. Walls and desk keep their hidden faces: they draw the shadow maps (`docs/perf/geometry-notes.md`)
- [x] T14b Props: every GLB is one mesh (keyboard, mouse, books, chair, handles), handles 2,144 → 1,220 triangles; desktop 31–36 draw calls (`docs/perf/props-notes.md`)
- [x] T15 Baked lights: static scene baked in Blender (two lightmaps, 2048 desktop / 1024 mobile), no real-time shadows, Rubik cube on the books, `setMonitorLight` (`docs/perf/bake-notes.md`)
- [x] T16 Adaptive quality: the quality controller (`src/js/quality.ts`) picks the tier from the layout,
  cores, memory and GPU name; the low tier is 1024 lightmaps, pixel ratio 1 and no antialias; the pixel
  ratio follows the frame time within the tier's range; posters for the first paint and for no WebGL or
  Save-Data
- [x] T0 Cube and real-GPU profile: grey cube (top a little lighter than the sides, grooves dark grey),
  one orange sticker (top of the corner piece) whose light the cube's other pieces do not get (light
  linking in `bake.py`), re-baked. Real GPU measured on Windows with D3D11 (AMD Radeon RX 5500 XT),
  `docs/perf/gpu-d3d11.{json,md}`: frame p50 16.7 ms and p95 16.7–16.8 ms on desktop and on mobile
  (CPU 4× slower), draw calls 4–7 desktop / 4–6 mobile, triangles 22–29k. About crop in
  `docs/perf/bake-cube-crop.png`
- [x] T0b Cube angle and greys: a vertical edge of the cube points at the About camera (progress 0.75),
  stickers raised (top `#e9e9e9`, left `#d0d0d0`, right `#a8a8a8`), grooves dark grey, and the cube body is
  its own mesh in `room.glb` with a floor of light of its own (`CUBE_OWN_LIGHT` in `baked-room.ts`, not the
  room's). Measured on the About crop (`docs/perf/bake-cube-crop.png`, sRGB luminance of flat patches):
  top sticker 138, left 108, right 96, grooves about 15. Re-baked; `room.glb` has four meshes now

Phase D — client pages

- [x] T9b One page per project: `/trabajos/<slug>/` and `/en/work/<slug>/`, generated from `src/data/projects.ts`
  (`src/pages/trabajos/[slug].astro`, `src/pages/en/work/[slug].astro`, `src/components/ProjectPage.astro`):
  the hero is the capture, then what I did, the tags, the full capture in normal scroll (the phone's on the
  phone), the links to the site and the back link to Work, and the next project. No 3D scene. Metadata per
  page (`SeoHead`'s `page` prop): title, description, canonical, hreflang, article OG with the project's
  share image (`public/og-projects/`, GPU, from `/og/project/…`). In the sitemap, not in `/og/`.
  View transition: the Work section's screen and the hero share the name `project-capture`. The project
  pages declare `@view-transition { navigation: auto }`; the home declares it only when a project link is
  followed (`projects-dom.ts`). A static opt-in on the home stalled the page after language switches and
  returns (no frames in Chromium, reproduced with a two-page site), so those stay plain navigations. Unverified
  in a real browser: the transition's visual result (only that it starts and the page loads). Screenshots in
  `docs/screens/t9b/`. e2e: `tests/project-pages.spec.ts`.
- [x] T12b "How it's made" page: `/como-esta-hecho/` and `/en/how-its-made/` (`src/components/HowItsMade.astro`, the
  words in `src/data/how-its-made.ts`, the numbers read at build time by `src/data/build-facts.ts`). No 3D scene. Sections:
  the stack with the versions from `package.json`; the scene (draw calls and triangles before and after from
  `docs/perf/baseline.json` and `gpu-d3d11.json`, and the before and after crops); the performance (JavaScript from
  `js-size.json`, the frame p95 on the real GPU, the two quality tiers as `quality.ts` sets them); the quality (the unit
  and browser test counts from the runs, CI, and the Lighthouse table from `lighthouse.json`). SEO: canonical, hreflang,
  the OG image of `/og/how/` (real GPU), and the sitemap. e2e: `tests/how-its-made.spec.ts`; units: `how-its-made`.
  Screenshots in `docs/screens/t12b/`. Honest notes: the total JavaScript grew from T9 to T11 (the page says so), and the
  frame p95 before and after are not comparable (Intel and AMD GPUs), so the page shows the frame only on the real GPU.

Phase E — feel (after the first client review)

- [x] Visual adjustments (`fix/visual-feel`)
  - Camera: continuous and damped (`HOLD_SHARE`, `camera-damping.ts`); the poses are waypoints. Replaces T7b's holds and
    bands. Max step per frame on the real GPU, flicked scroll: desktop 0.352 → 0.015 units and 13.4° → 0.87°, phone
    0.119 → 0.014 and 10.2° → 0.88° (`docs/perf/camera-motion.md`).
  - No panels behind Work's detail, Experience and About (Contact keeps its card). Every text is 4.5:1 or better over
    the scene on both viewports (`docs/perf/contrast.md`). The project detail starts high, clear of the cube at 1440×900;
    at 1280×720 the end of the detail and of the Experience list still cross it.
  - The hero's entrance is the one from before T8; texts fade in and out with the scroll (`reveal.ts`).
  - Cube: no `CUBE_OWN_LIGHT`, one neutral sticker grey with the books' luminance, re-baked on Linux. Replaces the
    greys and the own light of T0b. About has no technology chips. The re-bake also has the left wall the previous
    `room.glb` lacked (a blue strip at the left of the desktop Home).
  - Known: a blue patch at the bottom right of the Contact view (phone window and share image) is still there.
  - Posters and OG regenerated on the real GPU. e2e: `reveal.spec.ts`, `contrast.spec.ts`, `section-camera.spec.ts`.
    Screenshots and scroll videos in `docs/screens/visual-feel/`.
