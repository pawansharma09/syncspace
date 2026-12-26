# SyncSpace

SyncSpace is a fast, zero-backend collaborative whiteboard and visual workspace built with **Vite + React + TypeScript + Tailwind CSS + HTML5 Canvas + Lucide icons**. Everything saves automatically in your browser, works offline as an installable web app, and supports real-time collaborative rooms with zero sign-up or external database.

## Features

- **Infinite canvas**: Smooth pan (`Space` + drag, middle-click, Hand tool, or two-finger drag) and cursor-centered zoom (`10%–400%`, plus pinch-to-zoom on touch screens) with Dots, Grid, and Blank backgrounds.
- **Full studio toolkit**: Select & marquee, Freehand Pen, Highlighter, Rectangle, Rounded Box, Diamond, Ellipse, smart Arrow / Line connectors (straight, elbow, curved) that stay attached to moved shapes, inline-editable Text boxes, 6 pastel Sticky Notes, and swipe Eraser.
- **Precision controls**: Immutable 250-step Undo/Redo, Pages & Layers drawer with drag reordering and visibility toggles, collapsible Inspector panel, alignment/distribution tools with live snap guides, locking, grouping, and keyboard shortcuts (`?` to view).
- **Templates, Dashboard & Presentation Mode**: Multi-board workspace with search/sort/duplicate/rename/delete, 6 starter templates, minimalist first-visit welcome screen, and full-screen Presentation Mode (`←` / `→` / `Esc`).
- **Themes & Accessibility**: Seamless **Light**, **Warm Paper**, and **Dark** themes with automatic contrast adjustment, modal focus traps, ARIA roles, responsive mobile bottom sheets, and reduced-motion support.
- **Exports & Offline Backups**: High-res PNG (`1×`/`2×`/`3×`, solid or transparent, selection or full board), crisp SVG, printable PDF (Letter/A4), single-board and full-workspace backup/restore files, plus installable offline app shell.
- **Live Collaboration Rooms**: One-click shareable room codes and `?room=CODE` invite links, throttled live cursors, presence avatars with follow mode, emoji reactions (`👍 🔥 ❤️ 👏`), and automatic reconnect handling.

## Local Development

```bash
npm install
npm run dev
```

## Tests & Production Build

```bash
npm test
npm run build
npm run preview
```

## GitHub-to-Vercel Deployment

1. Push the `syncspace` folder to a GitHub repository.
2. Open [Vercel](https://vercel.com/new) and import that repository.
3. Keep the detected **Vite** framework settings:
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
4. *(Optional)* If `syncspace` lives inside a monorepo subdirectory, set **Root Directory** to `syncspace`.
5. Click **Deploy**.
   - `vercel.json` is pre-configured with SPA rewrites, security headers, immutable asset caching, and safe `sw.js` cache headers.
   - `@vercel/analytics` and `@vercel/speed-insights` are wired into the app root — toggle them on in your Vercel project dashboard to start collecting metrics immediately.

## Project Structure

```text
public/              Favicon, PNG app icons, OG preview image, manifest, offline SW
src/
  collab/            Room protocol & peer-to-peer live room manager
  components/        Toolbars, drawers, bottom sheets, modals, dashboard, presenter
  constants/         Color palettes, shortcuts, welcome board, starter templates
  engine/            Camera, geometry, memoized routing, renderer, interaction, exporters
  hooks/             Focus trap helper
  storage/           Offline storage, local cache, cross-tab sync, backup/link codec
  store/             Immutable delta command history & reactive board store
  __tests__/         Vitest unit tests (geometry, connectors, history, templates, exporters, collab)
```
