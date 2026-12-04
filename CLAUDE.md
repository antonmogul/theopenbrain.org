# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

The Open Brain is an interactive, open-access neuroscience textbook built with Vue 3, developed with collaborators at the Montreal Neurological Institute (McGill University). It started in 2023 as a single-chapter reader for "The Retina" and has grown into a multi-chapter platform: chapters live in Supabase, readers can highlight and annotate text, students get quizzes, flashcards, Python labs and an AI tutor, professors get courses and analytics, and creators author chapters through a dashboard and a markdown/DOCX import wizard. Interactive figures use Lottie/GSAP; a set of ported research widgets (signal detection, attention, colour vision, retinal circuits, ...) and 3D prototypes live behind unlinked routes.

## Development Commands

### Development Server

```bash
npm start
# or
npm run watch:local
```

Runs the development server with Vite in development mode. Chapter content comes from Supabase, so you need a `.env` (see Environment Variables) or every chapter route renders only the app shell.

### Build Commands

```bash
npm run build              # Production build
npm run build:dev          # Development build
npm run build:stage        # Staging build
npm run build:prod         # Production build (explicit)
```

All builds automatically clear the `dist` directory before building (via `prebuild` script).

### Preview Builds

```bash
npm run preview            # Preview production build on port 4173
npm run serve:dev          # Build and preview development
npm run serve:stage        # Build and preview staging
npm run serve:prod         # Build and preview production
```

### Testing

```bash
npm test                   # Vitest unit suite (src/**/__tests__/) — the real one
npm run test:watch         # Vitest in watch mode
npm run test:ci            # Vitest with the default reporter (what CI runs)
npm run test:smoke         # Playwright smoke test against the preview build (scripts/smoke.mjs)
npm run smoke              # Same smoke script against an already-running server (--base URL)
npm run test:e2e           # Open Cypress (3 specs, stubbed with cy.intercept; not in CI)
npm run test:e2e:ci        # Run those Cypress specs headless (not in CI)
```

### Storybook

```bash
npm run storybook                  # Storybook dev server on :6006
npm run build-storybook            # Static build to storybook-static/
npm run storybook:coverage         # Fail if any src component lacks a story (scripts/check-storybook-coverage.mjs)
npm run storybook:coverage:admin   # Same, scoped to dashboard/admin components
npm run storybook:coverage:student-views  # Same, scoped to student components + views
npm run storybook:smoke:all        # Mount every story in Chromium; fail on console errors / non-localhost requests
npm run storybook:smoke:ci         # Serve storybook-static on :6010 and run smoke:all (what CI runs)
npm run storybook:smoke:chapter    # Chapter-only subset of the story smoke
npm run storybook:snapshots:ci     # Screenshot Guides/Foundations/chapter-block stories at 390 + 1280 into storybook-snapshots/ (CI artifact)
# Before/after visual check of a refactor (OPENBRAIN-118): SNAPSHOT_PREFIXES='*' SNAPSHOT_OUT=<dir> npm run storybook:snapshots:ci
# on each build, then BEFORE=<dir> AFTER=<dir> [NOISE=<diff.json of two same-code runs>] npm run storybook:diff
```

Story naming follows `.storybook/taxonomy.md` (Guides / Foundations / Chapter / Student / Dashboard / Widgets / Views / Legacy). Storybook is the design-system reference (the in-app `/styleguide` was retired in OPENBRAIN-114):

- **Guides** are MDX pages in `src/docs/` (Introduction, Designing for the book, Writing a chapter, Widget kit, Figma, Contributing). They embed their sources with `?raw` + `<Markdown>` (the chapter template, the widget kit's SKILL/design.md, taxonomy.md) so they can't drift. Plain MDX has no GFM tables here (no remark-gfm): put tables inside a `<Markdown>` block.
- **Theme**: `.storybook/theme.js` (manager + docs; brand.css values as hex), `manager-head.html` (IBM Plex faces), `brand/logo-white.svg` (static dirs: `brand/`, plus the brain atlas model folder for `/brain` and the widget thumbnails for the chapter timeline).
- **Toolbar**: Chapter (sets `data-chapter`), viewports at the breakpoints (390/768/1024/1280/1440), Motion, Theme, Accent, and a **Figma** button (local addon in `.storybook/manager.js`) that opens `parameters.design.url`. Links live in one map, `FIGMA_BY_TITLE` in `.storybook/figma.js` (story title → node id; `parameters.design.url` overrides); the Figma file is "Open Brain — Design System" (`NAjmvySrMHLtWYqn2zi4h4`), whose variables mirror brand.css.

### Linting and Formatting

```bash
npm run lint               # ESLint with auto-fix
npm run lint:ci            # ESLint, no fix, --max-warnings=120 (what CI runs)
npm run format             # Prettier --write .
npm run format:check       # Prettier --check . (what CI runs)
```

### Dependency Graph

```bash
npm run graph:visual       # madge → docs/architecture/graph.json (full edge list)
npm run graph:orphans      # Files nothing imports
npm run graph:cycles       # Circular dependencies
npm run graph:check        # dependency-cruiser layering rules (.dependency-cruiser.cjs)
```

See `docs/architecture/README.md`. These run via `npx -y`; nothing is added to `package.json`.

### What CI runs

`.github/workflows/ci.yml` runs on every pull request and on pushes to `main` and `dev`, on Node 20.20.0 with `npm ci --legacy-peer-deps`, in this order: `format:check` → `lint:ci` → `graph:check` → `test:ci` → `build` → `storybook:coverage` → `build-storybook` → `storybook:smoke:ci` → `storybook:snapshots:ci` (uploaded as the `storybook-snapshots` artifact) → `test:smoke`. Cypress is deliberately excluded (its specs would need a seeded Supabase). `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` are read from repository secrets; without them the build still passes but the smoke test drops its chapter-content assertions and keeps the structural ones (no horizontal scroll, no unexpected console errors, HTTP < 400).

The SQL execution tests (`src/__tests__/*.sql.test.js`) run migrations in PGlite and skip unless `HISTORY_SQL_HARNESS` points at `@electric-sql/pglite`. `.github/workflows/history-fixture-browser.yml` (every pull request, pushes to `main` and `dev`) installs PGlite 0.5.8 and runs them, `trendingHighlightsSync.sql.test.js` included, which applies the real schema migrations and checks RLS as `anon` and `authenticated`.

The same workflow renders the History chapter in Storybook and runs browser assertions on it. Its fixture, `src/stories/historyFullReaderData.json`, is a dated export of the **published** chapter, not a rebuild from migrations (OPENBRAIN-167): refresh it with `npm run history:fixture:export` at the end of a History editing session and before a History widget change, as its own pull request; `npm run history:fixture:drift` reports how far it has drifted from the live chapter. Both are local, read-only commands (GET with the publishable key); CI only checks the committed file. See `docs/architecture/history-fixture.md`.

### Deployment

```bash
npm run deploy             # deploy.sh: git push --follow-tags
npm version <patch|minor|major>  # Bumps version, then postversion runs deploy
```

Railway builds and serves `main` (`railway.json`). **Production is https://theopenbrainorg-production.up.railway.app** — the theopenbrain.org domain still points at the 2023 original on other hosting, so never probe or smoke it as production. The build runs `scripts/railway-build.sh`: `npm run build`, then Storybook into `dist/storybook` (non-fatal: a failed Storybook build still deploys the app). Keep that logic in the script: Railway strips quotes from an inline `buildCommand`, which failed every deploy from #37 to #41. `railway deployment list --service theopenbrain.org` and `railway logs --build <id> --service theopenbrain.org` show deploy state and build logs. The start command is `serve dist -l $PORT` **without `-s`**: the SPA fallback, the `/storybook` redirect, `cleanUrls: false` (Storybook's `iframe.html` needs it) and the cache headers all live in `public/serve.json`. `-s` would put its catch-all rewrite ahead of that file and serve the app shell for `/storybook/`. Storybook is linked with plain `<a href="/storybook/index.html">` (nav drawer, home footer, `/chapters`), never a `router-link`.

**The database is not part of the deploy.** Migrations reach production with `supabase db push` (the CLI is linked to project `ocenwbkdzmxhsvwlornp`); see `docs/production-sql.md` for the workflow and the applied-state ledger. Check `supabase migration list` before assuming a migration is live. `supabase db push --dry-run` connects without a password (the CLI's temporary login role). Back up before a risky push with `supabase db dump -f <file>` and `supabase db dump --data-only -f <file>` (needs Docker; on the Mac mini the runtime is Colima: `colima start`); keep dumps out of the repo, as the data dump includes `auth.users`.

### Clean Install

```bash
npm run clean              # Clear cache, remove node_modules, reinstall with --legacy-peer-deps
```

## Architecture

### Tech Stack

- **Framework**: Vue 3 (Composition API with `<script setup>`)
- **Build Tool**: Vite 5 (`@vitejs/plugin-vue` 5)
- **State Management**: Pinia 2 (UI state) + module-scope composables (auth, prefs, data)
- **Routing**: Vue Router 4
- **Styling**: Tailwind CSS 3 over CSS custom properties in `src/styles/brand.css`
- **Backend**: Supabase (Postgres + Auth + REST). Almost all access is hand-rolled `fetch` against the REST API (`src/services/api/client.js`, `src/utils/authHelpers.js`); a `supabase-js` client exists in `src/lib/supabase.js` and is used only by `useModules`, `useProfile` and `EditorView`.
- **Animations**: GSAP, Lottie (`lottie-web`); `three` for the 3D skull prototype (`/phrenology-3d`) and the brain atlas (`/brain`); `@google/model-viewer` is still installed but nothing imports it. `@formkit/auto-animate` is in `package.json` but nothing in `src/` imports it.
- **Content tooling**: TipTap (block editor), `marked` (markdown import), `mammoth` (DOCX import), Pyodide (Python playground and labs), Chart.js (dashboards)
- **Testing**: Vitest (unit, `src/**/__tests__/`, happy-dom) + Storybook 10 (story build and exhaustive story smoke, both in CI) + Playwright browser smoke (`scripts/smoke.mjs`, in CI) + 3 Cypress specs (stubbed with `cy.intercept`, excluded from CI)
- **Tooling**: ESLint 8, Prettier 3, Node 20.20 (`.nvmrc`)

### Directory Structure

```
src/
├── assets/
│   ├── json_backend/       # Legacy Chapter 1 JSON (text.json, animations.json, ...) — see Data Architecture
│   └── styles/             # admin-theme.css (dashboard)
├── components/
│   ├── chapter/            # Reader: TextComp, HighlightRenderer, ReaderSidebar, ReaderTopBar, ...
│   │   ├── text/           # Paragraph/section renderers, BreakImages, HoverImg
│   │   ├── Illus/          # Illustration/Lottie figure components
│   │   ├── sidebar/        # Reader sidebar panels
│   │   ├── highlight-toolbar/
│   │   ├── timeline/       # The chapter timeline dock + its map (ChapterTimeline, TimelineBars, ...)
│   │   └── demos/          # Story-only demo catalog
│   ├── dashboard/
│   │   ├── shared/         # Design-system primitives (Button, Switch, FormField, Badge, ...)
│   │   ├── sections/       # Creator dashboard sections
│   │   └── chapters/       # Chapter Wizard steps + ChapterBlockEditor
│   ├── deck/               # Slide decks: DeckStage, slides/ (the 16 layouts), SlidePreview, editor/ (deck editor)
│   ├── UI/                 # Legacy reader controls (some are re-export shims to dashboard/shared)
│   ├── Navigation/         # Menus
│   ├── quiz/  flashcard/  student/  settings/  lab/  ai/   # Student-facing features
│   ├── Editor/             # TipTap editor
│   └── dev/                # Dev-only helpers (role override, debug)
├── composables/            # ~40 composables: useAuth, useChapter, useHighlights, usePreferences, ...
├── services/api/           # REST client (client.js), chapters.js, versions.js
├── stores/                 # Pinia: index.js (useGeneral, useText), animation.js, comments.js, auth.js, student.js
├── widgets/                # catalog.js (widget registry), source/ (authors' original HTML), python/
├── styles/                 # brand.css (tokens), fonts.css, dashboard-sections.css
├── helper/                 # animationResolve, chapterTheme, readingProgress, chapterTimeline, readerJump, widget maths (sdt, retinabox, ...), perlin.ts
├── utils/                  # authHelpers.js (REST auth), format.js
├── lib/                    # supabase.js (supabase-js client, limited use)
├── mocks/                  # caseFiles.js, phrenology.js — prototype data
├── constants/  data/       # dashboard constants, playground demos
├── views/                  # One component per route (see Routing)
├── __stories__/  stories/  test/   # Storybook + test support
├── router/index.js
├── App.vue, main.js, index.css
```

Other top-level folders: `supabase/migrations/` (schema + seeds), `scripts/` (smoke, Storybook checks, chapter importers), `cypress/`, `.storybook/`, `docs/` (see `docs/README.md`), `claude/` (older planning notes), `public/publicAssets/` (fonts, Lottie JSON, models), `public/templates/chapter-template.md`.

### Key Architecture Patterns

#### State Management

**Pinia stores**

- **useGeneral** (`src/stores/index.js`): UI state (menus, modals, navigation), first-visit flag in localStorage, one-shot scroll-position return target (`savedPosition`), progress.
- **useText** (`src/stores/index.js`): the chapter tree the reader renders. Starts from the localStorage `sections` mirror or `null` (the Chapter 1 JSON is no longer bundled as a seed); `ChapterView` replaces it wholesale with the Supabase-transformed chapter via `updateText("*", data)`.
- **useAnimation** (`src/stores/animation.js`): GSAP/Lottie animation state.
- **useCom** (`src/stores/comments.js`): comments on highlighted text.
- **useAuthStore** (`src/stores/auth.js`): auth _modal_ UI state only (`activeAuth`, `authView`, error/success messages). It does not hold the session.
- **useStudentStore** (`src/stores/student.js`): student dashboard state.

**Composables** (`src/composables/`, module-scope refs, not Pinia)

- **useAuth** is the real auth source: `user`, `session`, `profile`, `loading`, sign-in/up/out. It is built on `src/utils/authHelpers.js`, which talks to Supabase Auth over REST and stores the session in localStorage under `sb-<project-ref>-auth-token` (it bypasses `supabase-js` because of issues with `sb_publishable_*` keys). It also keeps `services/api/client.js` in sync so authenticated REST calls carry the token. `devRoleOverride` (DEV only) lets you view the app as another role.
- **useChapter** loads and transforms a chapter (see Data Architecture). **useChapterCatalog** lists published modules for `/chapters`.
- **useHighlights** persists highlights to the Supabase `highlights` table per user; **useHighlightRenderer** / **useTextSelection** drive the reader UI. **useTrendingSharing** gates the highlight toolbar's "Share with readers" switch: one `rpc/trending_sharing_ready` call per page load, signed-in readers only, so the switch stays hidden until `20261007000000_trending_highlights_sync.sql` is pushed.
- **usePreferences** (`src/composables/usePreferences.js`):
  - Owns user-facing display prefs: `theme`, `accent`, `fontPair`, `readingSize`, `lineLength`, `reduceMotion`.
  - Module-scope refs (single source of truth, not a Pinia store).
  - localStorage keys are `ob.*` namespaced. Supabase `user_preferences` table syncs (debounced 800ms) when authenticated; LS-only when anonymous.
  - Rendering contract: components style off `data-*` attributes on `<html>` (`data-theme`, `data-accent`, `data-fontpair`, `data-reduce-motion`), not directly off the composable's values.
  - Dirty-tracking: server hydration skips fields the user has changed in this session so anonymous → signed-in transitions don't clobber unsaved changes.
  - To add a new pref: add LS key + default + watch + apply function in `usePreferences.js`; add column to `user_preferences` migration; add field to hydrate logic; add a UI control (Settings has no display preferences today; the motion switch lives in the reader's help panel).
- Dashboard/professor/student data composables (`useDashboard*`, `useProfessor*`, `useStudentCourses`, `useQuizzes`, `useFlashcards`, `useCodeLabs`, `useAITutor`, ...) each wrap REST calls through `services/api/client.js`, usually via `useCrudResource` / `withAsyncState`.

#### Routing

Routes are defined in `src/router/index.js`. All views except `HomeView` are lazy-loaded.

**Public reader routes**

- `/` — `HomeView`, the book's front door (OPENBRAIN-158): the brain atlas as the cover (see `/brain` below), the book's title block in its `lead` slot, then "How to read this book" and the colophon. `HomeView` is the one eagerly imported view, so it loads `BrainAtlas` with `defineAsyncComponent`, and the atlas fetches its three.js stage (`brainStage.js`, its own chunk with three inside) only when it will draw. The guard redirects signed-in users to `/chapters`.
- `/chapters` — chapter library (published modules).
- `/chapter/:number` — chapter overview.
- `/chapter/:number/:slug` — the reader (`ChapterView`). A `#<section slug>` (the overview page's section links; a subsection's id works too) lands on that section once fonts and images have settled, like `?resume=1`, and `holdLanding` keeps it there while late figures and stages still move the page (OPENBRAIN-145); `/chapters` and the home page open the reader directly.
- `/chapter/break/:video?` — break video.
- `/playground` — Pyodide Python playground.
- `/widgets` — widget library gallery (not in nav; shared with authors).
- `/deck` (`deck`) — the funder deck: the published deck a creator pinned in Dashboard → Decks (`rpc/get_pinned_deck`), or the bundled October copy (`src/data/decks/funding.js`) when Supabase isn't configured, the request fails or takes over 5 s, the function isn't pushed yet, or nothing is pinned (`data-deck-source="db|bundled"` on `.deck-view` says which).
- `/deck/templates` (`deck-templates`) — the 15 slide templates, bundled, no request.
- `/deck/s/:token` (`deck-shared`) — a published deck by its share link, no sign-in (`rpc/get_shared_deck`). Never falls back: a bad or old token renders "This link isn't available".
- `/lecture/:token` (`lecture`) — a dated lecture of a published deck (`LectureView`, `rpc/get_lecture`); anyone sees the slides, signed-in readers keep a note per slide. Unlisted and `noindex`; see Lectures under Data Architecture.
- All deck routes are unlisted and `noindex` and render `DeckView` (`source` prop: `bundled` | `pinned` | `shared` | `draft`, loaded by `useDeckSource`); `#N` opens slide N. See `docs/funding-deck.md`.
- `/styleguide` — retired (OPENBRAIN-114); redirects to `/storybook/index.html`, which is the design-system reference (Foundations/Colours, Typography, Layout read the live tokens).

**Role-gated routes** (`meta.requiresAuth` + `meta.requiredRole`)

- `/dashboard` — creator dashboard. Only `requiresAuth`, but the guard sends students to `/student` and professors to `/professor`, so it is creator-only in effect. `?section=chapter-wizard` opens the Chapter Wizard (`/dashboard/chapter/new` redirects there); `?section=decks` opens Decks (see Data Architecture).
- `/dashboard/decks/:slug` (`deck-editor`, `DeckEditorView`) — creator. The deck editor, a full page outside `DashboardShell` like the chapter editor.
- `/dashboard/decks/:slug/present` (`deck-present`) — creator. `DeckView` with `source: 'draft'`: the unpublished working copy, speaker notes included.
- `/editor` — creator.
- `/professor` — professor.
- `/student` — student.

**Auth-only routes** (`meta.requiresAuth`)

- `/quiz/:quizId`, `/flashcards/:moduleId`, `/enroll/:courseId`, `/lab/:labId`, `/settings`.

**Unlinked prototype and widget routes** (no nav link; open the URL directly)

- `/case-cabinet` (History chapter prototype, mock data in `src/mocks/caseFiles.js`)
- `/phrenology`, `/phrenology-3d` (History chapter, 2D SVG and model-viewer GLB)
- Attention chapter widgets: `/sdt`, `/biased-competition`, `/contrast-response`, `/posner-cueing`, `/feature-attention`, `/corbetta-pet`, `/hillyard-erp`, `/normalization-model`, `/psychometric-function`
- Retina/V1 chapter widgets: `/color-vision`, `/visual-pathway`, `/direction-selectivity` (Pyodide), `/v1-camera` (WebGL2), `/retinabox`
- `/brain` — 3D brain atlas (OPENBRAIN-127), now also the home cover: the book's contents as a brain, each chapter a part of it. `BrainAtlas.vue` wires `src/helper/brain/`: `brainStage.js` (three.js stage), `areas.js` (the nine areas, and `CHAPTER_PARTS`: which part each chapter owns, merged with the catalog by slug), `dopeframe.js` (Tyler's keyframe-table format for camera, book opening and highlights), `poster.js` (OPENBRAIN-158: the poster and the stage gate, no three.js). The stage opens on a poster, `public/publicAssets/images/brain/brain-poster{,@2x}.webp`, the brain exactly as the stage first draws it (tour t = 0, book closed), captured from the stage itself by `npm run brain-poster` (`scripts/brain/capture-brain-poster.mjs`, against a preview build; re-run when the model, pose or chapters' parts change); the canvas crossfades in over it on `ready` (no crossfade under reduced motion). `stageBlocker` decides before any download: no WebGL2 context (probed with the stage's own attributes on the same canvas, so the stage receives that context) or reduced motion with `stillUnderReducedMotion` (the home cover sets it; `/brain` keeps loading the stage, draggable with no easing) leaves the poster, `status = "error"` with `errorKind` `webgl` | `motion`, and the contents' plain "Read →" router links are the way in. `fitScaleFor` in poster.js is the camera's narrow-stage curve, shared so the poster shrinks with it. The model, `public/publicAssets/models/brain/brain-v1.glb` (~0.7 MB, meshopt), is built by `scripts/brain/build-brain-asset.mjs` from github.com/antonmogul/open-brain-explorer (FreeSurfer fsaverage pial + Destrieux areas). FreeSurfer's licence must travel with every copy: it lives in `NOTICE.txt` beside the model, the build embeds it in the GLB, and the page's credit line links to it, so keep all three if the model moves. Storybook serves that one folder through a `staticDirs` entry. Unlike the other prototypes it is smoke-checked at every width, phones included.

Every widget is registered in `src/widgets/catalog.js`; the library renders the Vue port next to the author's original HTML from `src/widgets/source/` (kept byte-for-byte, excluded from Prettier). **To put a widget inside a chapter**, add a placement to `src/widgets/placements.js` (chapter slug + section slug + text anchors, `kind: "breakout"` card or `"inline"` stage) and a lazy loader to `src/widgets/embeds.js`; a DB-authored `{ type: "widget" }` paragraph block wins over a code placement for the same widget. At desktop widths an inline stage is Teleported out of the prose column (which clips horizontal overflow) into TextComp's `#reader-stage-layer` (`src/helper/stageLayer.js`) so it can paint full-bleed; the card keeps a same-height slot in the flow (OPENBRAIN-37). `fullScreen: true` makes an inline widget one screen of the chapter with the breakout-box pause (45svh from 1024px, 25svh below, OPENBRAIN-195) (OPENBRAIN-147: the History skull and the Penfield binder). A DB block carries it itself (`fullScreen` on the block, OPENBRAIN-168); a block without it inherits its code placement's by `placementId` through `fullScreenOf`, and a block that keeps a placement's `placementId` replaces that placement whatever widget it shows, and the band sets `--widget-body-min-h: 0` so the view sizes by flex.

**Uploaded widgets (OPENBRAIN-105).** Authors build widgets in Claude with the Open Brain widget skill (`public/widget-kit/open-brain-widget/`: `SKILL.md`, `design.md`, `template.html`; `npm run widget-kit` rebuilds the `.zip` the dashboard offers). A creator uploads the single `.html` in the creator dashboard (Widgets → Upload, `src/widgets/uploaded/WidgetStudio.vue`), which runs it at 390/768/1280 px and checks it, then saves it to `widget_uploads` (draft or published; RLS: readers see published, creators everything). A chapter places it like any widget, as widgetId `upload:<slug>` (the chapter editor's picker lists uploads); `embeds.js` `embedLoader()` resolves that to `UploadedWidgetEmbed`. Uploads always run in `WidgetFrame`: a `sandbox="allow-scripts"` iframe (no same-origin) whose srcdoc `widgetHost.buildWidgetDoc` builds with a CSP (scripts only from cdnjs/jsDelivr, Google Fonts, no network), the `--ob-*` tokens in the chapter's colour, and the `window.OB` bridge that reports size, overflow, errors and blocked requests. New interactives should come in this way rather than as Vue ports. Opened full screen (the band's expand button, `DemoModal` wide) an upload is a fresh copy told so through the bridge: `OB.fullScreen`, `html[data-ob-fullscreen]`, `--ob-close-clear` (60px, the corner the Close button covers). The widget decides what to hide; the host restyles nothing. Escape inside the frame comes back as an `escape` message unless the widget used it (OPENBRAIN-178). A widget that picks a layout by width must decide from a width that is the same in both layouts, and a widget whose size follows its width needs `scrollbar-gutter: stable` on its own scrollers. A frame cannot see the book's chrome: the Penfield binder (v4, OPENBRAIN-196) keeps its large view on screen with an `IntersectionObserver` on its own rows and an assumed 64px top bar (`CHROME` in the file). Open things on `click`, not `pointerup`: on touch the following click lands on whatever just opened. An author's file exported from Claude (Loewi v3, OPENBRAIN-180) goes in as it is plus one marked "Open Brain book" block: the `--ob-*` tokens with the author's values as fallbacks, `html[data-ob-fit]` sizing for the pane, and content height when inline on a phone (an exported page sizes itself from the viewport, which a growing frame cannot satisfy). A changed upload ships as its own migration that must equal the file (a `*.sql.test.js` holds them together), the fixture's `uploads` entry (bytes, sha256) follows the committed file, and the push waits for any host code it needs.

Loewi v6 (OPENBRAIN-75): labels an author draws into a canvas in artwork units cannot be read when the pane draws the artwork at under half size, and they cannot simply be enlarged where there is no room. The book block patches `CanvasRenderingContext2D.prototype.fillText` (the prototype, because the author also draws into off-screen layer canvases): the four tubes' names become an HTML key under the scene (`.ob-key`, built from her `TUBE`/`TCOL` tables, hidden outside the book), the record's five names are held and redrawn as one row at 13px, and `html[data-ob-fit] canvas{width:auto}` makes the canvas box the drawing's box so her own px-to-unit conversions are right. Top-level `const`/`let` of the author's classic script are readable from the block's script, but only after `DOMContentLoaded`, and her images load later still. The frame is scaled about 0.95 in the pane, so 13px in the frame is about 12.3px on screen.

**`router.beforeEach`** (in order):

1. `/` with a session in localStorage → `/chapters`.
2. Leaving `chapter` stores `{ route, position }` in `useGeneral.savedPosition`; `scrollBehavior` applies it once and only when returning to the same `fullPath`. `?resume=1` scrolls to top and lets `ChapterView` restore the saved reading position after fonts/images settle.
3. Legacy `about` transition metadata.
4. If `to.meta.requiresAuth`: read the session from localStorage (`sb-<ref>-auth-token`, expired sessions are dropped); no session → `/`. In DEV only, `useAuth().devRoleOverride` short-circuits the role check. Otherwise, for `requiredRole` routes and `/dashboard`, fetch `profiles?id=eq.<uid>&select=role` over REST with the session token and redirect to the user's own dashboard on mismatch. A failed profile fetch is logged and the navigation proceeds.

**`router.afterEach`** clears `data-chapter` on `<html>` and, on chapter routes, sets it from the module's **subject ramp** (`applyChapterRamp` in `src/helper/chapterTheme.js`: `modules.ramp` → slug map → neutral). `ChapterView` re-applies it from the loaded module row (drafts are not in the public catalog). Ramps are subjects (`fund`, `perc`, `move`, `lear`, `deve`), never the route number.

#### Data Architecture

**All chapters load from Supabase.** `src/composables/useChapter.js` fetches, over REST, `modules?slug=eq.<slug>` → `sections?module_id=eq.<id>` → `paragraphs?section_id=in.(...)` (with `is_subsection_header`, `subsection_level`, `animation_id`, `animation_trigger`) → `animations?id=in.(...)` for the linked animation keys. `transformModuleToChapterFormat` then converts that flat result into the legacy `text.json` shape the reader components expect:

```
sections → paragraphs → subSection → paragraphs → subSubSection
```

`reconstructNesting` rebuilds `subSection` / `subSubSection` from `subsection_level` / `is_subsection_header`, and `mergeConsecutiveSubSections` folds consecutive subsection headers into one wrapper. `ChapterView` pushes the result into `useText`. Unpublished modules (`status !== "published"`) throw the same not-found as a missing slug unless the reader is a creator; since `20260923000000_rls_lockdown_content_and_profiles.sql` the database enforces it too (OPENBRAIN-38/46): anon reads published chapters only, creators read drafts and are the only writers of modules/sections/paragraphs/content_versions, profiles are readable by signed-in users only, and a trigger lets only a creator (or the SQL editor) change `profiles.role`. Role checks in policies go through the SECURITY DEFINER helpers `public.is_creator()` / `public.has_any_role(text[])` — a policy on `profiles` that queries `profiles` directly recurses. Every chapter opens with `ChapterOpener` (cover + dark title/TOC block, built from `useChapterOutline`), which publishes its height as `--opener-h`; reading progress is measured over the body below it.

**Reader chrome.** The fixed top bar (`ReaderTopBar`, 63px, covered by `--reader-topbar-h: 4rem`) and the **chapter timeline** docked at the bottom (OPENBRAIN-128, see `docs/chapter-timeline.md`). On a draft the top bar shows a creator-only Draft badge beside the chapter number (OPENBRAIN-51; an amber dot below 400px, its word kept for screen readers), which replaced the fixed bottom-left ribbon. The timeline is the chapter as bars, SoundCloud-waveform style: one per paragraph, widget or break in reading order, as tall as the paragraph is long, the part read filled in the chapter colour (`--color-chapter`; `--color-chapter-deep` for `perc` and `deve` in the light theme, whose main step is as light as the unread grey; magenta only when no ramp is set), with lanes for figures/widgets/videos, the reader's highlights and notes, and the community's trending passages. It rests as a 20px strip, peeks to 104px on hover over the dock, keyboard focus or a tap, with a preview card and section labels, and opens a full-screen chapter map (its own chunk, loaded on first open). Below 768px there is no peek or map: a tap opens `TimelineScrubber` (OPENBRAIN-137), a SoundCloud-style sheet whose bars run far wider than the screen under a fixed centre playhead; drag to move, hold to preview, let go to jump. `helper/chapterTimeline.js` builds the model (pure), `useChapterTimeline` measures it against the page and gathers the layers, and `components/chapter/timeline/` draws it; `ChapterView` wires them (it replaced the top bar's 2px progress line). The dock publishes `--reader-timeline-h` (20px) on `<html>` while mounted: the figure pane and the opener's tool buttons stop above it (`var(--reader-timeline-h, 0px)`); the floating reader sidebar keeps clear of the dock's peek height instead (`PEEK_H`, 104px, through `useDraggablePanel`'s `bottomInset`) and of the top bar, shrinking to fit; the phone bottom sheet covers it. Widgets and breaks carry `data-timeline-id="<paragraph id>"` so it can find them. The top bar (OPENBRAIN-197) is the eye menu button (`components/brand/MenuEye.vue`, the 2023 open/closed eye; the drawer's close button is the closed eye in the same spot), the book's logo as the home link (`components/brand/BookLogo.vue` inlines `public/publicAssets/images/logo.svg`; the book alone below 640px; `useHomeRoute`: `/chapters` signed in, `/` otherwise), `ReaderSearch` (the loaded chapter, client-side: `helper/chapterSearch.js`, results jump through `readerJump`; `/` focuses; an icon below 640px; a box hit is named by its title, never its letter), the "?" and the account. The chapter number, section menu and Info/Notebook/Chat buttons are gone: signed-in readers get those tools in `ReaderHelp`. The nav drawer (`NavDrawer`: the chapter list, the current chapter's outline from `useChapterOutline`) marks the section being read (`aria-current="location"`). The drawer must not move the page: the page gets no `filter` while it is open (a filter on the zero-height route root under the drawer's overflow lock collapsed the document and sent the reader to the top), the backdrop blurs with `backdrop-filter`, and `lockReaderScroll` scrolls back to where it locked if the page went to 0 meanwhile. Every jump in the reader (timeline, top-bar section menu, nav drawer outline, sidebar Info/Notebook/Trending, opener TOC) goes through `helper/readerJump.js`: the anchor by id (then `[data-timeline-id]`, `[data-paragraph-id]`, `[data-section-slug]` for a section or breakout box by slug), landed `--reader-topbar-h` + 16px below the top, smooth unless `reducedMotionPreferred()` (`scrollToY` still lands a smooth jump that a ScrollTrigger refresh cut short), optionally flashed with `.ob-flash` and focused (`focus: true`, which timeline and map jumps use: a target that can't take focus gets `tabindex="-1"` and `data-jump-target` until blur, and `[data-jump-target]:focus` in `index.css` paints no ring). `readingStartOf(el)` lands past a section's 200vh transition spacer; the timeline uses it for section headings, and the opener TOC, top-bar menu and InfoTab can adopt it. Don't add another `scrollIntoView` or hard-coded top-bar offset. Every reader `ScrollTrigger.refresh()` scrolls to the top and back; `keepRefreshInstant` (`helper/refreshScroll.js`, installed from IllustrationsComp) forces `scroll-behavior: auto` during it, because `html:focus-within { scroll-behavior: smooth }` made those scrolls smooth whenever a control had focus and iOS Safari ran on to the top of the chapter (OPENBRAIN-188, the papyrus tabs). Figure widgets stay flat at rest and go 3D only while moving (the papyrus `is-3d`): a permanent 3D layer resamples SVG and text and looks soft.

**Timeline on phones (OPENBRAIN-72).** Below 768px the resting strip is 28px (`REST_H_PHONE`; `--reader-timeline-h` follows the width) and neighbouring paragraphs of a section share a dash, 4px tall, with 7px dots (OPENBRAIN-72: one mark per paragraph in a phone's width left each about a pixel tall). `layoutBars(…, { minBar })` does the grouping, through TimelineBars' `minBar` prop; widgets, breaks and boxes keep their own dots, and the scrubber and map still show every paragraph. On touch screens `.ctl::after` carries the dock's ground 160px below its bottom edge, so the strip of page iOS Safari shows under a `bottom: 0` element while its toolbar moves is the dock's colour. Don't add a transform or `will-change` to the dock, and keep its heights whole pixels. Unverified on a real iPhone as of 24 Nov 2026.

**Section spacing** (OPENBRAIN-131): `--reader-section-gap` (6rem, 20rem from 1024px), `--reader-title-gap` (0.75em) and `--reader-subsection-gap` (1.25em) in brand.css, applied in index.css to `.chapter-reader section.reader-section` (the intro and SectionComp's `<section>`, never a box body), `h2.subChapter` and `h3.subT`. The gap is bottom padding, so held figures stay up through it and jumps land on the title; the global `.chapter-reader section` rule still sizes the opener's contents, the end-of-chapter callout and Further Reading, so `--opener-h` doesn't move. From 1024px an anchored breakout box has 5rem above and below it (`.anchored-box`), and the scroll pauses on arriving in one (OPENBRAIN-140): the whole box sticks below the top bar while a 45vh spacer in its colour scrolls past (`BreakoutBox.vue`, off with reduced motion). In Figma the section gap is the Layout variables `section-gap/one-column` and `section-gap/two-column`; the two em gaps are in `tokens.json` only (`LAYOUT_NOT_IN_FIGMA` in `scripts/tokens/figma-expected.mjs`).

**Section art** (OPENBRAIN-174). A chapter can have one picture per section, in `helper/sectionArt.js` (`SECTION_ART_BY_SLUG`, chapter slug then section slug; the intro's is `introduction`; a section's own `art` wins once sections carry one). Today only History has them, in `public/publicAssets/images/foundations/sections/`, exported from the Figma TOC frames with the violet baked in. A chapter with art opens with `OpenerTocArt` instead of `OpenerToc`: picture left, list of section titles right (no parts or chevrons since OPENBRAIN-193; the outline's subsections are for the drawer and timeline), hover or focus switches the picture, a tap goes to the section. The list is anchored at its top and fitted to one screen from 1024px (`--otoc-fit`, `helper/tocFit.js`); pointing is by `pointermove` with changed coordinates only; the smoke test's `expectContents` holds this. Art entries may carry `position` (object-position); History's References picture is Brenda Milner (`references-milner.webp`, `scripts/figures/make-references-art.py`). The same art drives `SectionCards` (`components/chapter/section-cards/`), a layer over the figure pane that shows a section's card between the previous section's text and the section's first figure, only while `store.animationActive` is false; `helper/sectionCard.js` holds the timing (`MIN_RUN` skips sections whose first figure follows the heading at once). It also marks headings `data-section-enter` for a one-off entrance. Nothing inside `[data-reader-end]` gets either. Don't introduce a font weight in the pane that the page has not already loaded: every font load triggers a ScrollTrigger refresh, which cuts smooth jumps short (the card's light numeral is requested up front for this reason).

**Reading rail** (OPENBRAIN-175). From 1024px the divider between the figure pane and the text carries `ReadingRail.vue` (rules in `helper/readingRail.js`), mounted in TextComp before `.reading-line`. It draws a mark per paragraph that brings something into the pane: a left-pointing arrow with no words (OPENBRAIN-195), round in the chapter colour for a static figure and square in `--color-accent` for an interactive one (widgets, figure widgets, films; galleries count as static), named in `aria-label` and a hover tooltip ("Figure 6: …, a gallery of 10 images"), a ribbon in the chapter colour for the span `figureEnd` gives the figure that is on (cut at `FIGURE_BANDS`, ending at `#text`'s bottom), and a one-off pulse at the reading point when the pane changes. It only reads state: the last `.animationTrigger.active` in reading order is the showing figure. Marks are buttons (one tab stop, arrow keys) that jump through `readerJump`; the button is the gutter strip, not the pill, so presses on the pane's edge stay the pane's. Tests that mount TextComp may stub `ReadingRail`.

**Rail marks and figure waits (OPENBRAIN-73).** A mark is drawn on the line where its figure comes on, not always at its paragraph's top: a figure under a breakout box, band or the opener waits for it to leave the pane (figureWait), and its mark and ribbon start that far down, so a mark fills as it meets the reading point (OPENBRAIN-73). mark.top is that line and mark.wait the distance below the paragraph's top.

**Chapter end** (OPENBRAIN-179). The two-column reader ends at `#chapter-back` (`[data-reader-end]`, TextComp, after `main#text`): the close, then the back matter, full width over the figure pane. The close is `EndOfChapterCallout` (dark; no takeaways since OPENBRAIN-193, though `modules.key_takeaways` is kept for a future infographic; "Test your knowledge" from `useChapterStudyTools`, which offers the chapter's published quiz, else its flashcards, else nothing; signed-out buttons open the sign-in panel and carry on; reader stats only when signed in and true; "Up next" in the next chapter's ramp). Back matter on paper: `FurtherReading` (a chapter's `further-reading` section; History's was removed in OPENBRAIN-200), then `ChapterAcknowledgements`, then `ChapterReferences` + `ReferenceList` (rows, 1–3 columns by container width; `referenceParts` in `helper/chapterReferences.js` marks authors/title and turns bare URLs/DOIs into labels), then ChapterView's `chapter-foot` slot. `chapterBackReferences` picks the list: a `references` section (it keeps id, slug and number; stays in the text column while a creator edits) or the Retina's footnotes under the table's rows. Jumps to an entry go through `useReferenceJump` (`jumpToReference` / "Back to the text"); don't add anything to an entry that changes the page height at jump time, since `ScrollTrigger.refresh` then stops the smooth scroll before it starts. `figureEnd`'s `BACK_MATTER` hold now only applies in edit mode.

**Figure timing** (OPENBRAIN-131): from 1024px a pane figure appears when its trigger's top reaches mid-screen, or later, once a band, box or the opener above it (`PANE_COVERS`) has left the pane, keeping a quarter of a screen of its stay (`figureStart`, OPENBRAIN-195: figures had appeared cropped behind a box); `figureEnd` in `src/helper/historyFigureTiming.js` (called by IllustrationsComp's ScrollTrigger `end`, so refreshes re-measure it) decides when it leaves. Still images with artwork (images, `imageUrl`, or animations.json's `illuImage`) hold until the next trigger, a full-width band (`FIGURE_BANDS`: a FullBleed `.fb-slot` that isn't `--column`, i.e. not an in-column image, or a `.wb`) or the section end; bands and triggers inside the held trigger don't count, and a hold never ends before the trigger's bottom. The last section's figure holds on through the back matter after it (`BACK_MATTER`: References, Further reading, matched by `data-section-slug`) when that has no figures, so History's closing image stays beside the references. Lotties, widgets, videos and placeholders without artwork keep their paragraph's window, and scroll/fullscreen/transition figures never hold. Authors override per placement with the chapter editor's "Stays" select (`setFigureHold`; one save per choice, not per arrow key; not offered in breakout boxes, whose figures never reach the pane), stored as `paragraphs.content.animationFlags.hold` (`0 | 0.5 | 1 | 2 | "next"` screens, absent or malformed = Automatic, no migration), normalised by `figureFor` and bound as `data-figure-hold` on every trigger element; a hold is always capped by those boundaries, and below 1024px every figure keeps its paragraph's window. `figureRecordFor` matches a trigger to its record with or without the `animation` prefix, so editor-made keys (`image-…`, `widget-…`, `youtube-…`) reach the pane too. A hold never outlasts the next figure's trigger, so a short paragraph followed straight by another figure stays short however it is held; `animationFlags.room` (`0.5 | 1` screens, OPENBRAIN-143, `normalizeFigureRoom` in `figureHold.mjs`, bound as `data-figure-room`) adds that much reading room below the paragraph at 1024px+ (bottom padding on the trigger, `index.css`), which lengthens the figure's window and moves the next trigger down. History's records keyed Fig10 and Fig17 use it; there is no editor control for it yet. History's figures are numbered in reading order (text 1–26, box figures A–M, migration `20261117193100`); `animationFoundationsFigN` keys are identifiers, not labels, so browser lanes read a label from the record.

**Shared figures (OPENBRAIN-76).** One figure on several paragraphs in a row is one stay (OPENBRAIN-76). `sameFigureNeighbour` in `historyFigureTiming.js` finds the trigger read just before or after one, when it names the same figure in the same section and neither wraps the other. `figureEnd` then runs a paragraph's window on to the next one's top plus a pixel, across the margin or a band between them, and `figureWait` never waits for a cover when the paragraph before shows the same figure, so the pane does not empty and bring the same figure back (the Retina's cell-types widget around the Lateral organization band). `figureStart` and `figureWait` take the reader's triggers and records as their fourth and fifth arguments for this; IllustrationsComp and ReadingRail pass them. History has no such runs, so its timing is unchanged.

**Figure pane ground** (OPENBRAIN-152, the History redesign in Figma `Yv7WvZSoabK2t5fNtsChvf`): from 1024px the figure pane is the chapter's dark surface (`--color-dark-surface`, the opener's and the widget bands'), the artwork on it and the shell's toolbar below the artwork as one row: the expand icon, then "FIG 05" in `--color-warn`, then the title with its legend under it, all IBM Plex Mono (`IllustrationPlaceholder`, `FigureImages` and `IllustrationWidget` key their on-dark rules on `.figure-pane--dark`, mixing from `--figure-pane-ink`). It applies to every chapter, with one exception decided by the art, not the slug: the 2023 Retina figures are black Lottie line art drawn for the paper page (and `SwitchFigure`/`TransitionFigure` sit on the reader's ground with black ink, `ground: "paper"` in the figure-widget registry), which vanishes on `#1c1c1c`, so a chapter whose prose triggers any of it keeps the paper pane it had (`figurePaneGround` in `src/helper/figurePane.js`, measured by IllustrationsComp from the reader's triggers; one ground per chapter, so the pane never flickers between figures). The day that art is redrawn for dark, the pane goes dark on its own. In the dark theme (pinned off since 2026-06-30) the pane keeps the theme's own ground, since `#1c1c1c` would float lighter than the page. Inline figures below 1024px and the fullscreen dialog never carry the class and stay on paper.

**Figure shell** (OPENBRAIN-177, 190, 195). Figure widgets use `widgets/figures/shared/FigureBar.vue` and every figure shares the fold/peek/pin legend behaviour in `composables/useFigureLegend.js`. Below 1024px inline figures are centred and full width, their rows on the text gutter. In the pane the legend is folded behind a "Legend" control on the toolbar (`IllustrationPlaceholder`): hover or focus floats it over the foot of the artwork, a click keeps it under the title. Below 1024px and in breakout boxes it folds behind the same control under the artwork; an open gallery legend reserves its longest legend's height, so stepping through a gallery moves nothing. A widget band's kicker comes from its placement (`kicker` on a widget block, or a figure record's `config.kicker` through IllustrationInline); "Breakout box" shows only on cards and on bands inside a breakout box (`inject("breakoutBox")`). A gallery (`FigureImages`) has two views, grid and single, shared with its fullscreen dialog through `v-model:view`; a gallery opens on its first image and turns on its own, with the grid one press away on "view all" (`galleryStartView` in `helper/figureCycle.js`, OPENBRAIN-183), and a row can ask to open in the grid with `config.galleryStart: "grid"` (it then does not play until the reader presses play). The fullscreen dialog takes the chapter pane's ground: `DemoModal` has `ground="dark"`, which puts `.figure-pane--dark` on the panel so the on-dark rules apply; the shell reads the ground from the reader's `.figure-pane[data-ground]`, so the Retina's dialog stays paper. An absolutely placed child of the dark toolbar grid needs `grid-area: auto`, or it measures from its grid cell and lands on top of the toolbar. Figure widgets (`src/widgets/figures/`) draw their own toolbar row and have no host dialog: the papyrus (OPENBRAIN-176: pill tabs, a card that flips to the translation, signs that draw in) expands itself with the Fullscreen API. Its art is prepared from Figma exports by `scripts/figures/prepare-papyrus-art.mjs`; re-run it when the designers update the signs and keep the layer groups, since the draw-in staggers one group per sign.

**Images in the text (OPENBRAIN-70).** Below 1024px a paragraph image (`InlineImages`, not `imgWide`) is the figure shell in `bare` mode (`IllustrationPlaceholder inline bare`, marked `[data-inline-image]`, still inside its `.fb-slot--column`): no toolbar row, because it has no number or title, and the Legend control and the expand button share the row under the artwork. From 1024px it keeps the old `w-text` block, which is the two-column text column's width and must never be used below it. `IllustrationFlip` takes `inline` (the column's width; in the pane it is a third of the window). On a narrow container `SplitFigure` keeps its caption in a fixed band under the two pictures (`--sp-caption-h`), never over them.

**Interactive figures on phones (OPENBRAIN-71).** Inline (below 1024px) a figure's states are chips: `StateElement` with `inline` draws bordered buttons that fill in `--color-chapter-soft` while shown, under an optional `hint` line; the pane's list is unchanged. Words in the text that light a figure's part (`.animationMarker`, matched by id to a `<id>Highlight` Lottie layer) are styled and wired from 1024px only (index.css, TextComp's `beside()`); below that they are plain text, and `IllustrationComp` gives an inline figure with no states of its own a chip per marker word (`findMarkerChips`: Accommodation and Vergence on Fig 03). An uploaded widget's phone-only CSS goes under `@media (max-width: 470px) and (max-device-width: 767px)`: the frame is the same width inline and full screen, and the figure pane is also under 470px wide on a 1024px laptop, so width alone is not a phone test. The three Retina uploads changed this way carry a marked "Open Brain book (OPENBRAIN-71)" block; `atPhoneFit` in `src/__tests__/helpers/retinaWidgetsDb.mjs` strips it for the older replay tests.

Live modules today (`/chapter/<number>/<slug>`):

- `foundations-of-neuroscience` — chapter 1, the "History" chapter, seeded by the `20260605*_seed_chapter_foundations*` migrations (generated with `scripts/import_foundations_chapter.py`).
- `the-retina` — chapter 2, imported from `text.json` by `scripts/import-chapter-1-to-supabase.mjs`; figures/animation states seeded by the `2026*_seed_chapter1_*` migrations. Files, scripts and docs named "chapter1" refer to this chapter: it was chapter 1 until the book was reordered on 2026-09-17.
- `attention-and-working-memory` — chapter 3, `status = 'draft'` (creator-only in the reader). Re-seeded from the authors' September manuscript by `20260925020000_attention_chapter_manuscript.sql`, which parks the 3 Sep draft (`20260903000100`) as the archived module `attention-and-working-memory-2026-09-03`. Its nine widgets are database blocks.
- `stress` — chapter 4, `status = 'draft'`, seeded by `20260925030000_seed_chapter_stress_draft.sql` (Sandi & Schmidt). Figures are placeholders until artwork arrives.

**Breakout boxes** are sections slugged `box-*` with `parent_section_id` and `anchor_paragraph_id`; `placeBoxes` (chapterTransform) puts each after its anchor paragraph and `sectionLabelMap` (useChapterOutline) letters them A, B, C… in that reading order (OPENBRAIN-142; figure letters are the manuscript's and don't follow). A box paragraph with `content.explore = { title, prompt?, image?: { src, alt }, legend? }` (beside `blocks`, kept by both editors) renders folded behind an "Explore more" card (`ExploreCard.vue`: image left, a real `aria-expanded` button; its figure opens with the text). A `blockquote` block is set as an extract (`.chapter-reader blockquote` in index.css: narrower, tighter, justified from 768px). **Side-scrolling boxes (OPENBRAIN-163, 187).** `RAIL_BOXES_BY_SLUG` in `helper/exploreRail.js` lists History's seven boxes; `railLayoutOf` cuts a box into parts (an Explore paragraph is a named part; ordinary paragraphs run together and a paragraph with a figure starts a new part; widgets that end the box, the Penfield binder, are its tail, rendered after the track through BreakoutBox's `after` slot). Each part is a `RailPart`, which draws its figures first and never again in the columns (`useFigureSources` drops an Explore picture a figure already shows; ExploreCard applies the same rule through its `figure` slot). BreakoutBox provides `exploreRail` as "track" (floating on a screen at least 560px tall: pinned, page scroll drives `scrollLeft`), "swipe" (below 1024px: native scroll-snap, one `.bx-snap` per page, never pinned, `svh` height, "Explore more" / "Keep going" cues) or null. The DOM contract is `[data-rail-part]`, `data-rail-mode` and `[data-rail-figure]`. On a track a picture is just the picture (OPENBRAIN-194): an image figure of one to three stills is a `RailFigure` (`helper/railFigure.js`), images as plates with an expand button each, the legend only in the full-screen view; `fitRailColumns` keeps paragraphs of seven lines or fewer whole and centres balanced columns; a swipe page of four lines or fewer merges back. On iOS only (`@supports (-webkit-touch-callout: none)`) the page is a `y proximity` snap container and a swipe box's top a `scroll-snap-stop: always` position, so a flick stops at the box (not in Chromium, where proximity misbehaves). `contentBlocksToHTML` sets citations that follow a `blockquote` inside it. Boxes have no "Breakout box X" kicker (OPENBRAIN-193): the letter is sr-only (`[data-box-label]`); a widget band shows a kicker only when its block or `config.kicker` names one. The original description, for the track mode: a box listed is read sideways from 1024px on screens at least 560px tall: no fold-out, the parts side by side on one track (`.bx-body` becomes a horizontal scroll container), each part its image and then its title and text in columns as tall as the track (`fitRailColumns` widens the text block to the columns it fills). The box pins as in the pause and the pause spacer is as long as the track's travel, so the page's scroll is the track's scrollLeft, a pixel across per pixel down (`useExploreRail`); a sideways swipe, the arrow keys on the focused track or focus landing in a later part move the track natively and the page follows. The nav under the track names the parts and has Previous / Next. Under reduced motion there is no pin: a plain horizontal scroller with the same nav. Phones get the swipe mode above. `readerJump` and the timeline place an element on a track through `railLandingY`, so never compute a landing for one from its `getBoundingClientRect().top`. `BreakoutRail.vue` is the older Storybook-only Descartes trial and is not this. A box's **treatment** (OPENBRAIN-153, the History redesign; the picker in OPENBRAIN-157) is one of four names in `helper/breakoutTreatment.js`: `pale` (today's card, the default wherever nothing says otherwise, so other chapters are untouched), `dark` (`--color-dark-surface` ground, white text, kicker in the chapter colour, figure labels amber; duotoned images come baked into the asset, never a CSS blend), `plate` (the lighter dark, `--color-dark-surface-2` #2A2A2A, the rest as dark) or `chapter` (the chapter's own colour as ground: `--color-chapter-ground`, which is the ramp's main step, or deep for `move` whose main misses AA with white, and `--color-chapter-on` as ink, white on fund/move and the dark surface on perc/lear/deve). The older name `violet` resolves to `chapter`. Magenta is deliberately not offered: it is the interaction accent, so a magenta panel reads as a control and swallows its own citations. Resolution: the section's own `treatment` (`sections.box_treatment`, migration `20261028000000`, set per box with the Colour select in the chapter editor beside the box's placement controls, saved once per choice like the figure "Stays" select through `useDraftSelect`; chapterTransform passes it through) → `BOX_TREATMENT_BY_SLUG[chapter slug][box slug]` (History's boxes are all dark; flipping one is a one-line edit) → pale. `BreakoutBox.vue` paints every colour through `--bx-*` properties set per `data-treatment` (`bx--dark` on the two plates for the Explore card rules); TextComp provides `chapterSlug` for the lookup. The ramp values live once, as `RAMP_HEX` in `helper/chapterTheme.js` with each ramp's `on` ink: brand.css, the widget kit (`widgetHost.js`) and the breakout panels all read it, and `src/helper/__tests__/chapterRamps.test.js` holds them equal.

**Phone scroll stability (OPENBRAIN-74).** `helper/keepPlace.js` (`keepReadingPlace`, installed by `ChapterView`) keeps the reader's place when the screen changes shape. While the page is steady it notes the block at the reading line (40% down: a `.P[id]` paragraph, heading or figure; a breakout box with its pause counts as one block), how far through it the line is and how far down the screen; on a change of width (or of height with a fine pointer: a phone's address bar is ignored) it puts that spot back and holds it for 1.5 s through `holdLanding`'s `place` option, instantly, letting go on reader input. It never notes a place at a width the page has not settled at. A swipe-mode breakout box is one screen from 560px of height: `100svh` less the top bar, the 1rem landing gap and `--reader-timeline-h`, capped at 56rem, the track taking what the heading and the nav leave; `fitRailColumns` evens a part's stray last page out with the pages before it (`railWidowTrim`, a negative `--rp-extra`) and the track never grows (`--rail-extra` is gone). Below 1024px `OpenerTocArt` mounts only the picture on show (seven 1440 × 1920 pictures stacked made iOS re-decode the visible one on scroll). Every reader `<video>` carries `playsinline` and `webkit-playsinline`, and an autoplaying one uses `primeInlineLoop` (`helper/inlineVideo.js`) as its ref so `muted` is an attribute; `inlineVideo.test.js` fails on a `<video>` without them and on any `requestFullscreen` outside the figure shell's expand buttons (the toolbar's and, since OPENBRAIN-70, the bare in-text image's).

Chapter seeds come from `scripts/seed/gen-chapter-from-markdown.mjs` (chapter-template markdown; `### BREAK OUT BOX:` headings and `[[widget: id | inline]]` lines become widget blocks).

Chapter authors (OPENBRAIN-197) are `modules.authors` entries `{ name, affiliation, url?, photo? }`, resolved by `authorCardsForModule` (the entry, then `AUTHOR_PROFILES` by name in `helper/chapterAuthors.js`) and drawn by `ChapterAuthors.vue`: a round photo (initials in the chapter colour until photos arrive in `/publicAssets/images/authors/`) and the row linking to the lab site. They sit above the intro's "Introduction" heading, under the contents (OPENBRAIN-200), with `ChapterFunding` under them. A chapter's credits, the funding line with the funder's logo and link and the acknowledgements shown above the references, resolve like the authors: `module.funding` / `module.acknowledgements` if a column ever exists, else `CREDITS_BY_SLUG` in `helper/chapterCredits.js` (History only today; logos in `/publicAssets/images/funders/`).

The chapter number is `modules.order_index` and is display-only: the reader resolves by slug, so never hard-code `/chapter/<n>/<slug>` in app code (link to `/chapters`, or build the path from the module row). `modules` has `UNIQUE(content_version_id, order_index)`, so renumbering needs the park-then-assign pattern in `20260917000000_reorder_chapters_history_first.sql`.

Schema and seeds live in `supabase/migrations/` (initial schema, RLS fixes, references, highlight tags, user preferences, profiles, animation tables, reading-progress hardening). `supabase/seeds/professor_test_data.sql` and `supabase/seed_dashboard_data.sql` are dev fixtures.

**Legacy JSON under `src/assets/json_backend/`**

- `text.json` — Chapter 1 source of truth for `scripts/import-chapter-1-to-supabase.mjs` only; it is no longer bundled into the app.
- `animations.json` — per-record fallback for figures. `src/helper/animationResolve.js` resolves an animation key DB-first, then from this JSON, and warns loudly when neither has it; `lottieAssetOk` HEAD-checks `/publicAssets/animations/<id>.json` because `serve -s` rewrites missing files to `index.html`. The `Illus/*` components import it directly.
- `breakVideos.json`, `infosImages.json` — still imported by `BreakImages`, `BreakView`, `HoverImg`.
- `menu.json`, `footnoets.json` — deleted (OPENBRAIN-33).

**Reactive cover (OPENBRAIN-146).** A chapter's opener can lay a pointer-scrubbed Lottie over its still cover: `ReactiveCover.vue` (in `components/chapter/opener/`) parks the animation on the frame pointer x maps to across the window (no easing, as the 2023 Retina eyes did), scrubs from a horizontal touch drag on phones, sweeps gently on its own when left alone, and sits on the middle frame under reduced motion; `lottieAssetOk` HEAD-checks the file first, so a missing one leaves the still cover and logs nothing (`data-reactive-cover="loading|ready|unavailable"` on `.opener-hero`). Which chapter gets which graphic is data in `helper/chapterCover.js`: `REACTIVE_COVER_BY_SLUG` (`{ lottie, axis, reverse, fit, idle }`), read through `reactiveCoverForModule`, which prefers a `modules.reactive_cover` JSON column of the same shape once one is migrated. Today the Retina points at `public/publicAssets/animations/covers/matisse-eyes.json`, the 2023 intro animation rebuilt at half size with WebP images by `scripts/covers/build-matisse-eyes.mjs`. History has the second kind, `kind: "head"` (OPENBRAIN-171, the designers' delivered opener): a girl writes in a 12 fps loop, a hand with a tool rests on her crown while the pointer is over the cover (OPENBRAIN-198: the pointer's place on the whole hero is mapped into the small ellipse `HISTORY_HEAD.work` and the tool glides there, `MOTION.follow` / `maxSpeed`, so it never swings across her head), and six small strokes ease the top off over about five seconds (`openSpeed`, `lidEase`, `lidAccel`, no stroke bump) so the brain rises. Layers wait for `img.decode()`, not `load`: in WebKit the hand's faded copy otherwise came out empty. `HeadCover.vue` draws it on a canvas with `helper/headCover.js` (their logic and numbers, pure and tested); the record `HISTORY_HEAD` in `chapterCover.js` holds the artwork's boxes, zones and keyframes in artwork pixels, and the layers are in `public/publicAssets/images/covers/foundations-hero/head/`. It shows one still (`poster.webp`) first and under reduced motion, fetches the layers (about 0.8 MB) only when it will move, redraws only on change and not at all once scrolled away, and paints its own paper ground, so the hero shows no chapter cover behind it and inks its arrow. A canvas has no z-index, so stacking is draw order: the hand is drawn before the lid and once more after it only while the lid is still on (`MOTION.lidOver`, OPENBRAIN-184), so the tool works on top of a closed head and reaches in under a lifted one. To swap a chapter's graphic, drop a Lottie (and its `images/`) into that `covers/` folder and change its entry; Storybook serves the folder through a `staticDirs` entry. The Lottie must not use expressions: the CSP has no `unsafe-eval`, so lottie-web can't evaluate them.

**Adding a chapter**: use the Chapter Wizard at `/dashboard?section=chapter-wizard` (creator role). It takes metadata, then markdown or DOCX content plus an optional `.bib`/`.ris` bibliography (`useContentParser`, `useBibParser`), lets you fix the section structure, and writes modules/sections/paragraphs/references through the REST client. The expected heading structure is documented in `public/templates/chapter-template.md` (H2 = section, H3 = subsection, H4 = sub-subsection).

**Slide decks (OPENBRAIN-129).** `20261007010000_decks.sql` adds `decks` (one row per deck: `slides` is the working copy, a JSON array of `{ id, label, notes?, layout, props, hidden?, source? }` where `layout` is a key of `SLIDE_LAYOUTS` in `components/deck/slides/layouts.js`; `published_slides` the frozen snapshot the public sees; `share_token`; `pinned`, at most one row, what `/deck` shows; `version` for compare-and-swap saves) and `deck_revisions` (a row per publish, nothing reads them yet). Both were creators only (since OPENBRAIN-65 a professor also manages the decks they made, see Lectures below), with no anon policy or grant, so the publishable key can't list decks. The public reads through two SECURITY DEFINER RPCs, `get_pinned_deck()` and `get_shared_deck(p_token)`, which drop hidden slides and, unless `is_creator()`, speaker notes; they are `stable`, so call them with GET (the smoke test aborts non-GET data requests). The editor writes with `PATCH decks?id=eq.<id>&version=eq.<n>` (0 rows back is a conflict or a refusal) and the SECURITY INVOKER RPCs `publish_deck(p_id, p_version)` (snapshot + revision in one transaction, `deck_conflict` when the version moved) and `set_pinned_deck(p_id | null)`. The SQL checks only array / 100 slides / 1 MB; layouts are validated in JS, so a new layout needs no migration:

- `src/data/decks/fields.js` — `LAYOUT_SCHEMAS`, one field schema per layout, from which the editor form is generated. A test holds its keys and `required` flags equal to the component's props.
- `src/data/decks/validate.js` — `normalizeSlide`, `validateDeck` (errors block Publish, warnings don't), `defaultsFor`, `cloneEntry`, `carryOver` (layout switch), `cspAllowed`, `renumberEyebrows`.
- `src/data/decks/text.js` — `slugify`, `smartPunctuation`, `SLUG_RE` and the reserved slugs (`new`, `present`, `s`, `templates`).
- `src/data/decks/index.js` — `BUNDLED_DECKS` (`/deck/templates` and the `/deck` fallback), `STARTERS` (New deck: Blank / funding copy / every template), `GALLERY` (Add slide).
- `funding.js` is the frozen October copy: the `/deck` fallback, the fixture stories and tests use, and the source of the generated seed `20261007010100_seed_funding_deck.sql` (`npm run deck:seed-sql`; published, pinned unless another deck is, `on conflict (slug) do nothing`). `templates.js` is unchanged.
- `safeSlides` (layouts.js) turns entries into slides and never throws: public mode skips hidden and broken entries, draft mode shows a placeholder slide for a broken one.

The creator dashboard's **Decks** section (`DecksSection`, loaded with `defineAsyncComponent` so the layouts stay out of the dashboard chunk; last in the nav) lists decks and creates, duplicates, archives and deletes them (`useDecks`). The editor (`useDeckEditor`) is a slide rail, a live `SlidePreview` (never `DeckStage`, which binds `window` keys) and a form generated from the layout schema; it autosaves 1 s after the last edit, has 50-step undo, a Problems list, Publish and a Share dialog (copy / rotate the link, unpublish, show at `/deck`); below 1024px it only offers Present draft and Share. Images upload with `uploadDeckImage` (`services/api/storage.js`) to the public `chapter-media` bucket under `decks/<slug>/`, with no `animations` row; video is a URL field. Until the migration is pushed `/deck` falls back and Decks shows "Decks need a database update" (`docs/production-sql.md`).

**Lectures (OPENBRAIN-65).** A lecture is a dated session of a published deck (`lecture_sessions`, made by `create_lecture_session`), opened at `/lecture/:token` (`LectureView`, unlisted, `noindex`; `rpc/get_lecture`, stable, GET). Slides made with the editor's "From a chapter" picker (`AddFromChapterDialog`, `data/decks/lecture.js`) carry `source: { moduleSlug, sectionSlug, paragraphId }`. A signed-in reader keeps one autosaved note per slide per session (`lecture_notes`, owner-only, written only by `save_lecture_note`, which copies the anchor from the slide); `useLectureNotes` + `helper/lectureNotes.js` place them in the reader as `LectureNoteMarks` (a fixed layer, nothing added to the text's flow), the Notebook's `NotebookLectureNotes` layer and the timeline's notes lane. Decks are no longer creators-only: a professor reads and writes the decks they made (`manages_deck()`), from **Lectures** in `ProfessorDashboardView` (`DecksSection` with `audience="professor"`); `/deck` pinning and image upload stay creators-only (`DECK_CAN_UPLOAD`, `canPin`). A deck is **locked** from the day of its first lecture (`held_on <= lecture_today()`, Montreal's date): trigger `decks_guard` and `publish_deck` / `discard_deck_changes` refuse with `deck_locked`; archive, unpublish, a new link and more sessions still work. A held session is permanent: trigger `lecture_sessions_guard` refuses its deletion, a new `held_on` or a new deck with `lecture_held` (the title can still change; a session not yet held is free), so a taught deck stays locked and students' notes are never cascaded away; `lectureHeld()` in `useLectureSessions` is what `DeckLecturesDialog` hides Delete by. `useDeckEditor` asks `rpc/deck_taught_on` on load (`lockedOn`), refuses every edit while locked, and `DeckEditorView` shows "Taught on <date>. Duplicate to make changes." Migrations `20261203650000_lecture_sessions.sql` then `20261203650100_decks_professors_and_lock.sql`; tested in `src/__tests__/lectureSessions.sql.test.js`. `scripts/lecture-demo-browser.mjs` runs the whole flow in a browser with the deck and lecture tables mocked.

**Chapter editor saves (OPENBRAIN-67).** A block save in `useChapterEditor` is a conditional update: `PATCH paragraphs?id=eq.<id>&updated_at=eq.<as loaded>` with `Prefer: return=representation` (`patchParagraphIfUnchanged`). The trigger `update_paragraphs_updated_at` moves `updated_at` on every write, so no row back means the block is gone, was refused by RLS, or someone else saved it since; the editor re-reads it and throws `SaveConflict`, and for a changed block offers "Keep editing", "Use their version" and "Save mine anyway" (`{ overwrite: true }`). Never write a paragraph without that condition.

**Chapter editor (OPENBRAIN-71).** A move is one request: `rpc/move_paragraph` / `rpc/move_section` (`20261204200000_atomic_chapter_moves.sql`) swap two neighbours in one transaction and raise `move_stale` when either row's `updated_at` is not the page's; `useChapterEditor` then re-reads the section (`MoveStale`) and falls back to the three-request move only while the function answers 404. A block is `role="group"` with an explicit Edit button, never a button; block and section toolbars use `v-roving-toolbar` (`helper/rovingToolbar.js`: one Tab stop, arrow keys), and anything that closes an editor or moves a block puts focus back with `focusBlockTool`. Links are added in ParagraphEditor's inline field (`editor/linkHref.mjs` normalises and refuses unsafe addresses); no `window.prompt` / `alert` in the editor. `MediaPicker` narrows the library by chapter (`chapterMediaIds`, provided by `useChapterEditor`), kind and a search over title, key and caption. A form with typed text closes through `submitForm`, only after its save succeeds, and every failure message goes through `editor/plainError.mjs` (never `err.message` straight to the page). In the creator's quiz editor every write asks for its rows back (`Prefer: return=representation`) and an empty answer is a failure that is said.

**Confirms and notices (OPENBRAIN-72).** Nothing in `src/` calls `window.confirm`, `alert` or `prompt`: ask with `askToConfirm({ title, message, confirmLabel, cancelLabel, variant })` (`useConfirm`, resolves true or false; `variant` is `danger` by default) and report with `notify(message, { error, action: { label, run } })` (`useNotice`); `ConfirmHost` and `NoticeHost` are mounted once in `App.vue`. An error notice stays until dismissed or the route changes. `src/__tests__/noBrowserDialogs.test.js` fails on a new browser dialog; its `STILL_USES_BROWSER_DIALOGS` list only shrinks. Deleting a quiz is `rpc/delete_quiz` (`20261204210000`), with a single `DELETE` of the row while the function answers 404. The sign-in panel (`MenuAuth`) is a dialog: Close button, Escape, `useDialogFocus`. A form bound with `v-model` to an object emits once per input: two emits built from `props.modelValue` in one handler lose the first (the Chapter Wizard's title). Small controls get `min-height: 32px` under `@media (pointer: coarse)`, so desktop is unchanged. Small accent text on paper is `color-mix(in srgb, rgb(var(--color-accent)) 55%, rgb(var(--color-ink)))`. Measure sideways scroll at 390 against the configured width, not `innerWidth`: phone emulation widens the layout viewport to fit the overflow.

**Courses and enrolment (OPENBRAIN-73).** `20261204220100_course_enrolment_policies.sql` gives `course_enrollments` and `course_modules` their policies: a signed-in student inserts only their own enrolment, and only in a published course, and reads and deletes only their own (no UPDATE policy, so status and progress can't be changed by the student); the professor who owns the course (`owns_course()`) reads and removes its enrolments and manages its chapter list; creators read and remove enrolments and manage chapter lists. Deleting a course is `rpc/delete_course` (`20261204220000`, the owning professor only), which returns what went with it; analytics rows keep their history with `course_id` set to null. A quiz with `allow_multiple_attempts = false` is taken once: `submit_quiz` (`20261204220200`) refuses a second completed attempt with `quiz_already_taken`, under an advisory lock per reader and quiz. A new lecture's date starts on the next weekday by the later of the teacher's date and Montreal's (`lecture_today()`), and a date of today or earlier asks before it locks the deck. The professor dashboard keeps its section in the address (`?section=`), like the creator dashboard.

**Quizzes (OPENBRAIN-70).** Readers never read `quiz_questions`: since `20261203700000_quiz_answers_server_side.sql` the table is closed to `anon` (no privilege) and to students (policies: creators, and the professor who owns the quiz through `owns_quiz()`). A reader's quiz comes from `rpc/get_quiz?p_quiz_id=` (GET; a quiz with `is_published` in a published chapter or course, questions without `correct_answer` or `answer_keywords`), card counts from `rpc/quiz_question_counts?p_quiz_ids={…}` (GET), and the grade from `rpc/submit_quiz` (POST `{ p_quiz_id, p_answers: { questionId: text }, p_started_at }`), which stores the attempt and answers for the signed-in reader and returns `{ score, passed, correct_count, total, feedback: [{ question_id, is_correct, correct_answer? }] }`, the answers only when `show_correct_answers` is not false. `quiz_attempts` and `quiz_answers` are read-only for readers: `submit_quiz` is the only writer. All of this goes through `src/services/api/quizzes.js` (used by `useQuizzes` and `useChapterStudyTools`); `QuizQuestion` shows a result from the question's `is_correct` and tolerates a missing `correct_answer`. Storybook serves the three functions with `quizFunctions(quiz)` from `src/stories/quizFunctions.js`. The creator and professor dashboards still read and write the tables directly, under those policies.

**User data**: highlights (`highlights` table), notes, reading progress, quiz/flashcard results, preferences and enrolments are all per-user Supabase rows. The `useText` localStorage `sections` mirror is a legacy Chapter 1 behaviour that still exists (the chapter-switch stale-clear check reads it); the JSON import/export UI was removed.

#### Vite Configuration

- Path alias: `@` → `src/`
- `vite-plugin-html` injects `NODE_ENV` and `VITE_PAGE_TITLE` into `index.html`
- Version number exposed via the `__VERSION__` global (from `package.json`)
- `<model-viewer>` is registered as a custom element for the Vue compiler
- Manual vendor chunks: `vendor-lottie`, `vendor-gsap`, `vendor-supabase`, `vendor-vue`
- Development mode keeps commented-out module aliases for local module checkouts

#### Styling

- **Tailwind Configuration** (`tailwind.config.js`):
  - Breakpoints: `xs` 480px, `sm` 640px, `md` 768px, `lg` 1024px, `xl` 1300px, `2xl` 1500px. The reader has its own screen, `reader` (1024px, from `src/helper/readerLayout.js`): from there up it is the pinned two-column layout (text + figure pane); below it, one column with the figures inline. `--reader-prose-w` gives the text column a 35rem floor and `--reader-gutter-*` tighten its padding below 1280px, so lines stay around 50–55 characters on laptops (OPENBRAIN-89). JS media queries import the constant; CSS queries repeat the number, and `src/__tests__/readerLayout.test.js` keeps them in step.
  - `width: text` / `width: illus` derive from `--reader-prose-w` in `brand.css` (50vw prose, capped at the legacy 890px measure; figure pane fills the rest) so the two panes cannot drift. Everything that used to hardcode the old 50vw maths (trigger markers, full-bleed blocks) derives from that token.
  - Colours and fonts come from the tokens below, not from literal values.

#### Design System (Tokens & Typography)

CSS custom properties in `src/styles/brand.css` are the single source of truth for color, font roles, and reading-prefs CSS vars. Tailwind's `tailwind.config.js` consumes the same tokens via `rgb(var(--color-x) / <alpha-value>)`.

Conventions:

- **UI sizes** — `--ui-size-10` … `--ui-size-32` in brand.css are the fixed sizes interface components use (controls, labels, badges, panels); components set `font-size: var(--ui-size-11)`, never a literal. They are separate from the responsive reading scale (`--type-*` / `.t-*`) and map one to one onto the Figma `UI/*` text styles (OPENBRAIN-118).
- **Chapter ramp** — `[data-chapter="fund|perc|move|lear|deve"]` on `<html>` switches `--color-chapter{,-deep,-soft,-pale}`. Keys and values mirror the Figma Assets Library variables `book/<key>/{main,dark,medium,light}` (`WNnPvBkixODGsiYmIZKSWw`, node 3:37); the router sets the key from the module's subject ramp, never from the chapter number. Inside a chapter the ramp is the chapter's identity colour (opener title, TOC numbers, section badges); widget breakout cards and the widgets inside them use it too (OPENBRAIN-98); the global `--color-accent` (magenta) stays the interaction accent for highlight tools, links and dashboards.
- **Theme** — `[data-theme="light|dark"]` on `<html>`. System mode resolved live via `matchMedia`.
- **Accent** — `[data-accent="magenta|teal|amber|mono"]` on `<html>` overrides `--color-accent`.
- **Font pair** — `[data-fontpair="ibm-plex-legacy|newsreader|literata|georgia|sans"]` on `<html>` overrides `--font-body`, `--font-ui`, `--font-mono`. Default `:root` binds these to IBM Plex (today's behavior); `data-fontpair="newsreader"` etc. swap them.
- **Reduce motion** — `[data-reduce-motion="1"]` on `<html>` zeroes animation durations globally; `"0"` is the reader's explicit "animations on", which must win over the device (Stuart's office PC had Windows' animation effects off). Every `@media (prefers-reduced-motion: reduce)` rule in a component scopes its selectors with `:root:not([data-reduce-motion="0"])` (`src/__tests__/motionChoiceScope.test.js` fails on a bare one); JS reads `reducedMotionPreferred()` / `prefersReducedMotion()`, never `matchMedia` alone. Uploaded widgets only hear the device inside their sandbox, so `WidgetFrame` passes the reader's choice (`motionChoiceOf`, followed live) and `buildWidgetDoc` answers the author's own `prefers-reduced-motion` queries for it (`answerMotionQueries`: rewritten to a query that always or never matches, in styles and scripts alike; untouched while the book follows the device) and sets `window.__obMotion` for the bridge (OPENBRAIN-192). The "?" in the top bar (`ReaderTopBar`, before `AccountMenu`) opens `ReaderHelp` with `MotionSwitch` (on / off / follow my device, through `useMotionPreference`); `MotionNotice` on the cover shows once per browser (`ob.motionNotice`) while the device asks for less motion and the reader has not chosen (OPENBRAIN-189). Never use `<section>` for chrome rendered inside `.chapter-reader`: a global rule gives it a screen of height.
- **Pre-paint** — Inline `<script>` in `index.html` reads localStorage and sets the `data-*` attributes + reading-size/measure CSS vars before CSS loads, preventing flash. Maps in that script must stay in sync with `usePreferences.js`.

**Tokens contract (OPENBRAIN-117).** `npm run tokens:export` writes `tokens/tokens.json` from brand.css and the `.t-*` classes; `src/__tests__/tokens.test.js` fails when they disagree, so regenerate and commit it with any token change. The Figma design system file ("Open Brain — Design System", `NAjmvySrMHLtWYqn2zi4h4`) mirrors these as variables; after a token change update Figma and run the drift check (`npm run tokens:figma-expected` + `scripts/tokens/figma-check.js` through the Figma MCP) — see `docs/design-system/figma-sync.md`.

Variable web fonts (Newsreader, Inter Tight, JetBrains Mono, Literata) self-hosted under `public/publicAssets/fonts/`. Latin subset only (~260KB total). Declared in `src/styles/fonts.css`.

Tailwind exposes semantic color names (`bg`, `paper`, `ink`, `mute`, `line`, `accent`, `complete`, `warn`) plus legacy aliases (`lightest`, `lighter`, `magenta`, `violet`, `green`, etc.) that resolve to the same tokens — both work during the migration. Drop legacy aliases only as you migrate the consuming components.

#### Key Features

1. **Text Highlighting**: select text in the reader to create highlights, saved per user to Supabase (`useHighlights`), with tags, notes and a trending-highlights view. A highlight is private until its owner turns on "Share with readers" in the highlight toolbar. `20261007000000_trending_highlights_sync.sql` keeps highlight rows to their owner (creators can also read shared ones) and counts each passage in `trending_highlights` as distinct readers whose text is in the paragraph, readable for published chapters (and by creators). The switch shows only once that migration is pushed (`useTrendingSharing`).
2. **Study tools**: quizzes, flashcards, Python labs (Pyodide) and an AI tutor (`VITE_AI_API_*`, mock responses when unset).
3. **Roles**: creator (dashboard, editor, Chapter Wizard, slide decks), professor (courses, students, analytics), student (courses, progress).
4. **Reading progress and scroll memory**: progress is tracked per user; leaving and returning to a chapter restores the position. The chapter timeline at the bottom of the reader shows it (see Reader chrome), and is how a reader jumps around the chapter.
5. **Interactive figures**: Lottie/GSAP illustrations driven by scroll and click triggers stored on paragraphs.
6. **Widget library**: research widgets ported to Vue and rendered beside the authors' originals for verification.

## Important Notes

- Use `--legacy-peer-deps` when installing dependencies (`npm ci --legacy-peer-deps`; `npm run clean` does the same).
- The router is injected into Pinia stores using `markRaw()` to prevent reactivity issues.
- Window scroll position for the reader is tracked in the store, not in browser history.
- Text highlighting injects `<mark>` tags into the rendered paragraph DOM.
- Never size an in-flow block in `dvh` (OPENBRAIN-185). On a phone `dvh` changes each time the address bar slides in or out, which happens whenever the reader reverses the scroll; iOS Safari has no scroll anchoring, so everything below the block jumps. Use `svh` in the flow (the full-screen widget band and floating breakout boxes do); `dvh` is for overlays only (dialogs, the sidebar sheet, the timeline preview). Desktop Chromium's phone emulation resizes every viewport unit together and cannot show the difference: this needs a real phone or an iOS Simulator (none is installed on the Mac mini as of 11 Nov 2026).
- The reader's two-column layout starts at 1024px. Public routes (`/`, `/chapters`, chapter pages) must still render without horizontal scroll at 390px — the smoke test checks them at 390/1024/1280/1440/1920. Internal and widget routes (`/case-cabinet`, `/sdt`, ...) are checked at desktop widths only and are allowed to overflow on phones by design.
- Do not reformat `src/widgets/source/` — those files are the authors' originals and are excluded from Prettier on purpose.
- Widget thumbnails (`public/publicAssets/images/widgets/thumbs/`, mapped by the generated `src/widgets/thumbnails.js`) are stills the timeline's preview and map show. Re-capture them with `npm run widget-thumbs` against a `vite preview` of a fresh build when a widget changes or a new one is uploaded (header of `scripts/timeline/capture-widget-thumbs.mjs`); Storybook serves that folder through a `staticDirs` entry.

## Environment Variables

Copy `.env.example` to `.env`. Vite modes (development, staging, production) select `.env.<mode>` files as usual.

- `VITE_SUPABASE_URL` — Supabase project URL (required for any chapter content)
- `VITE_SUPABASE_PUBLISHABLE_KEY` — Supabase publishable key (legacy `VITE_SUPABASE_ANON_KEY` is still accepted)
- `VITE_AI_API_URL`, `VITE_AI_API_KEY` — optional; the AI tutor returns mock responses without them
- `VITE_PAGE_TITLE` — injected into `index.html`
- `NODE_ENV` — set by the npm scripts

## Version Management

Version is defined in `package.json` and:

- Exposed globally as `window.__VERSION__` via Vite config
- Accessible in components via `app.config.globalProperties.$version`
- `npm version <patch|minor|major>` bumps it and the `postversion` hook runs `deploy.sh` (`git push --follow-tags`); Railway then builds `main`

## Conventions

- **Branches**: `feat|fix|chore|docs/openbrain-<ticket>-<slug>` (e.g. `docs/openbrain-24-claude-md-readme-refresh`). Ticket ids are `OPENBRAIN-N`.
- **Pull requests**: into `main` on `github.com/antonmogul/theopenbrain.org` (`origin`). The `upstream` remote (`jonasvonarb/theopenbrain.org`) is the 2023 original and is read-only for us.
- **Deploys**: Railway builds `main` (`railway.json`). Pushing to `main` deploys.
- **Installs**: always `--legacy-peer-deps`. Node 20.20.0 via `.nvmrc` (Storybook 10 needs 20.19+).
- **Before pushing**: `npm run format:check && npm run lint:ci && npm test && npm run build` mirrors the cheap half of CI.

## Project Context & Documentation

In-repo docs are indexed in `docs/README.md` (current reference docs vs. archived session reports).

Detailed project documentation, PRDs, tickets and roadmap are maintained in the Artificial Brain vault:
`/Users/antonmacmini/Documents/Github/Artificial-Brain/vault/02-projects/11eight/open-brain`

- `tickets/` — `OPENBRAIN-N-<slug>.md` ticket files
- `open-brain-complete-roadmap.md`, `plans/`, `status/`, `session-logs/`
- Phase specs (`ralph-phase*.md`), meeting notes, chapter source material
