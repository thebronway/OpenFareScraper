# FlightSentry Design System & Brand Guide

*Last updated: 2026-12-16*  
*Version: 1.11*

## 1. Purpose & Brand Philosophy

This guide defines the visual language, layout architecture, component standards, and responsive behavior for **FlightSentry** and any sister self-hosted applications (such as **OpenFareScraper**).

### Core Aesthetic: "Dark Cockpit / Precision Terminal"
- **Dark-First Graphite Surfaces:** Low-glare obsidian and charcoal surfaces (`#0f0f11` and `#1c1c1e`) paired with crisp `1px` borders (`#2d2d31`) instead of heavy drop shadows or bright gradients.
- **Monospace Precision:** Terminal-inspired `ui-monospace` typography across the entire interface so numeric readouts, timestamps, airport/carrier codes, and status labels align cleanly.
- **Monochrome Chrome, Semantic Data:** Interactive chrome (navigation, toolbars, primary buttons, cards, inputs) stays strictly monochrome (`gunmetal` and `slate`). Color is reserved for **data, status, and alerts** (`emerald`, `amber`, `rose`, `sky`) so critical states stand out immediately.
- **Responsive Density:** High-density, scannable layouts on desktop that adapt cleanly to full-screen sheets and `44px` touch targets on mobile viewports.

---

## 2. Design Tokens & Tailwind Configuration

Every application in this product family uses the exact same Tailwind color and font configuration in `tailwind.config.js`:

```js
/** @type {import('tailwindcss').Config} */
const colors = require('tailwindcss/colors');

module.exports = {
  darkMode: 'class',
  content: [
    "./src/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Remaps any indigo utility references to neutral Slate
        indigo: colors.slate,
        // Official graphite surface palette
        gunmetal: {
          nav: '#0f0f11',
          canvas: '#1c1c1e',
          card: '#0f0f11',
          border: '#2d2d31',
          muted: '#9aa0a6',
        },
      },
      fontFamily: {
        sans: [
          'ui-monospace',
          'SFMono-Regular',
          'Menlo',
          'Monaco',
          'Consolas',
          'Liberation Mono',
          'Courier New',
          'monospace',
        ],
      },
    },
  },
  plugins: [],
};
```

Base document styles in `src/app/globals.css`:

```css
@tailwind base;
@tailwind components;
@tailwind utilities;

body {
  @apply bg-gunmetal-canvas text-gunmetal-muted;
}
```

### 2.1 Surface Elevation Hierarchy

Because `gunmetal-nav` and `gunmetal-card` share `#0f0f11` while `gunmetal-canvas` is `#1c1c1e`, surfaces alternate between `#1c1c1e` and `#0f0f11` to create contrast without shadows:

| Layer | Token | Hex | Usage |
| :--- | :--- | :--- | :--- |
| **Page Canvas** | `bg-gunmetal-canvas` | `#1c1c1e` | Main viewport background behind top-level cards and tables. |
| **Top Navbar & Footer** | `bg-gunmetal-nav` | `#0f0f11` | Persistent `h-16` header and bottom footer, separated by `border-gunmetal-border`. |
| **Primary Card / Modal Shell** | `bg-gunmetal-card` | `#0f0f11` | Dashboard entity cards, settings container, login box, and modal outer shells. |
| **Inset Section / Input / Well** | `bg-gunmetal-canvas` or `bg-gunmetal-canvas/60` | `#1c1c1e` | Sub-cards inside Settings or Modals, form `<input>`/`<select>` fields, table headers, and empty states. |
| **Elevated Interactive Chrome** | `bg-gunmetal-border` / `bg-slate-800/75` | `#2d2d31` / `#1e293b` | Active nav links, active filter pills, and primary CTA buttons. |
| **Hairline Divider / Border** | `border-gunmetal-border` | `#2d2d31` | All card outlines, section dividers, input borders, and modal headers/footers. |

### 2.2 Text Hierarchy

| Role | Class | Usage |
| :--- | :--- | :--- |
| **Primary Heading / Value** | `text-slate-100` | Page titles (`h1`), modal titles, card headlines, primary metrics, active tab text. |
| **Secondary Label / Body** | `text-slate-200` / `text-slate-300` | Form labels, table values, button labels, inactive tab hover text. |
| **Muted Metadata / Helper** | `text-gunmetal-muted` (`#9aa0a6`) | Subtitles, timestamps, field descriptions, inactive nav items. |
| **Placeholder Text** | `placeholder-slate-500` | Input placeholder hints. |

### 2.3 Canonical Semantic Color System

Do **not** mix `green-*` with `emerald-*`, `red-*` with `rose-*`, `yellow-*` with `amber-*`, or `blue-*` with `sky-*`. Use one canonical Tailwind family per semantic meaning:

| Semantic Role | Canonical Family | Standard Classes | Usage |
| :--- | :--- | :--- | :--- |
| **Active / Watch / Info** | `sky` | Text: `text-sky-400` / `text-sky-300`<br>Badge: `bg-sky-950/60 text-sky-300 border-sky-800/60`<br>Card Accent: `border-l-4 border-l-sky-500/70` | Watched items, backup source tags, active step progress bar, informational banners. |
| **Success / Positive / Booked** | `emerald` | Text: `text-emerald-400` / `text-emerald-300`<br>Badge: `bg-emerald-950/60 text-emerald-300 border-emerald-800/60`<br>Card Accent: `border-l-4 border-l-emerald-500` | Price drops, savings deltas, booked status, connection verified, update available banners. |
| **Warning / Pause / Points** | `amber` | Text: `text-amber-400` / `text-amber-300`<br>Badge: `bg-amber-950/60 text-amber-300 border-amber-800/60`<br>Banner: `bg-amber-950/30 border-amber-800/60 text-amber-200` | Paused state, cooldown/rate-limit warnings, points/miles currencies, unconfigured notices. |
| **Destructive / Surge / Error** | `rose` | Text: `text-rose-400` / `text-rose-300`<br>Badge: `bg-rose-950/60 text-rose-300 border-rose-800/60`<br>Alert: `bg-rose-950/45 border-rose-700/70 text-rose-200` | Price surges, validation errors, failed tests, delete/revoke actions. |
| **Auxiliary Category Accent** | `purple` | Text: `text-purple-400` | Secondary icon accents (e.g., GitHub links, timing badges) where four states need distinction. |
| **External Brand Links** | Third-party brand hex | Google Flights: `hover:text-[#4285F4] hover:bg-[#4285F4]/15`<br>KAYAK: `hover:text-[#FF690F] hover:bg-[#FF690F]/15` | External third-party verification links (Google Flights, KAYAK) retain their brand hover accents instead of `blue-*` or `orange-*` utilities. |

---

## 3. Typography & Data Formatting Scale

All text renders in the configured `font-sans` (`ui-monospace`) stack. Maintain consistent scale and casing across pages:

| Element | Classes | Example |
| :--- | :--- | :--- |
| **Page Title (`h1`)** | `text-2xl font-bold text-slate-100` | `Dashboard`, `Settings` |
| **Modal Title (`h2`)** | `text-base sm:text-lg font-bold text-slate-100` (or `text-lg sm:text-xl` on Tier 3 workspaces) | `Track Booked Flight`, `Welcome to FlightSentry` |
| **Card / Section Title (`h3`)** | `text-sm font-bold text-slate-100` | `Public API Keys`, `Main Source` |
| **Eyebrow / Form Section Header** | `text-xs font-bold uppercase tracking-wider text-slate-300` | `DISPLAY & SEARCH CURRENCY`, `ALERT THRESHOLDS` |
| **Table Column Header (`th`)** | `text-[11px] font-bold uppercase tracking-wider text-slate-400` | `FLIGHT / ROUTE`, `CURRENT PRICE`, `STATUS` |
| **Standard Input / Select Text** | `text-sm text-slate-200` | Form inputs and dropdowns (`14px` prevents mobile zoom issues when paired with `44px` height). |
| **Body / Helper Copy** | `text-xs text-gunmetal-muted leading-relaxed` | Card descriptions, field explanations, modal body copy. |
| **Micro Pill / Status Badge** | `text-[10px]` or `text-[11px] font-semibold` | `px-2 py-0.5 rounded border` status tags. |
| **Hero Numeric Metric** | `text-3xl font-black text-slate-100 whitespace-nowrap` | Primary card price (`$342`, `45,000 pts`). |

---

## 4. Application Shell & Page Blueprints

### 4.1 Global Shell (`src/app/layout.tsx`)
Every page inherits this exact outer frame (except standalone auth screens like `/login`, which hide `Navbar`):

```tsx
<html lang="en" className="dark">
  <body className="antialiased min-h-screen flex flex-col">
    <Navbar/>
    <SystemBanners/>
    <main className="flex-grow w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {children}
    </main>
    <Footer/>
  </body>
</html>
```

- **Max Container Width:** `max-w-7xl` (`1280px`) with responsive horizontal gutters (`px-4 sm:px-6 lg:px-8`).
- **Top Navbar (`Navbar.tsx`):**
  - Surface: `bg-gunmetal-nav border-b border-gunmetal-border h-16`.
  - Left: App icon (`h-[42px] w-auto object-contain rounded`) + `font-bold text-xl tracking-tight text-white`.
  - Right: Optional live queue/status pill + route links (`px-3 py-2 rounded-md text-sm font-medium`). Active route uses `bg-gunmetal-border border border-slate-500 text-slate-100 shadow-sm`; inactive routes use `text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-border/60 border border-transparent hover:border-slate-600/70` (destructive actions like Sign Out mirror this pattern with `hover:text-rose-200 hover:bg-rose-950/40 hover:border-rose-800/60`). Labels collapse to icons on `< sm` (`hidden sm:inline`).
- **System Banners (`SystemBanners.tsx`):**
  - Rendered directly below `Navbar` inside `max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 space-y-3` for update notifications and global announcements.
  - Security notices (`security: true` with a `maxVersion` in `.github/announcements.json`) use the `rose` alert style, come before the update banner and have no dismiss button. They disappear after updating and never block the app.
- **Footer (`Footer.tsx`):**
  - Surface: `mt-auto py-6 border-t border-gunmetal-border bg-gunmetal-nav`.
  - Left: Plain app name followed by a rounded `VersionPill` (`vX.Y.Z`) linking to `/settings/general`.
  - Right: Compact external links (`Developer's Website`, `Report An Issue`, `Support`).

### 4.2 Primary Workspace / Dashboard Blueprint
1. **Header Row (`mb-6`):** Left-aligned `h1` (`text-2xl font-bold text-slate-100`); right-aligned `flex flex-wrap items-center gap-3` toolbar containing segmented filter toggles (`h-[38px]`), sort dropdown (`h-[38px]`), view mode toggle (`Cards` vs. `Condensed Table`), and the primary `+ Add <Entity>` CTA button.
2. **Collapsible Telemetry Ribbon (`mb-6`):** `bg-gunmetal-card p-3.5 sm:p-5 rounded-lg border border-gunmetal-border` showing system health, active providers, and quota progress bars.
3. **Entity Grid / Condensed Table:**
   - **Card Grid:** `grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6`. Cards use `bg-gunmetal-card rounded-lg border border-gunmetal-border p-4 sm:p-5` with a `4px` left semantic border (`border-l-4 border-l-sky-500/70` for active/watching, `border-l-4 border-l-emerald-500` for booked/completed).
   - **Condensed Table:** Wrapped in `bg-gunmetal-card border border-gunmetal-border rounded-lg` (avoid `overflow-hidden` on desktop table wrappers containing hover tooltips; round outer header and bottom-row cells instead) with `bg-gunmetal-canvas/60` `thead` cells.
4. **Collapsible Archive Section (`mt-10 pt-6 border-t border-gunmetal-border/80`):** Expandable disclosure button revealing past/archived items.

### 4.3 Settings Page Blueprint (`/settings/[tab]`)
1. **URL-Routed Tabs:** Each tab has a clean URL (`/settings/general`, `/settings/data-sources`, etc.) so refreshes and deep links preserve tab context.
2. **Outer Container:** `w-full bg-gunmetal-card p-4 sm:p-6 rounded-lg shadow-sm border border-gunmetal-border`.
3. **Tab Bar (`role="tablist"`):**
   - Mobile: `flex flex-wrap items-center gap-1.5 bg-gunmetal-canvas/70 border border-gunmetal-border p-1.5 rounded-lg` with `min-h-[44px]` buttons.
   - Desktop (`sm+`): Horizontal underline tabs (`sm:border-b sm:border-gunmetal-border`) where the active tab uses `sm:border-b-2 sm:border-slate-300 text-slate-100 font-semibold`.
4. **Tab Content Stack (`space-y-6 pt-2`):**
   - Starts with `SettingsIntroBanner` (`bg-gunmetal-canvas/60 border border-gunmetal-border p-3.5 rounded-lg text-xs text-slate-300`).
   - Followed by modular `SettingsCard` blocks (`bg-gunmetal-canvas/60 border border-gunmetal-border p-4 rounded-lg`).
5. **Auto-Save & Floating Toast:** Settings persist immediately on toggle/change/blur and confirm via a fixed bottom-right toast (`fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 z-50`).

### 4.4 Standalone Auth Screen Blueprint (`/login`)
- Hides `Navbar` and `SystemBanners`.
- Centered `w-full max-w-md bg-gunmetal-card border border-gunmetal-border rounded-xl shadow-2xl p-6 sm:p-8` card with app logo, title, subtitle, inline `rose` error alert, `44px`-tall inputs, full-width primary submit button, and optional WebAuthn passkey button.

---

## 5. Component Standards

### 5.1 Button System

Every button across the application must use one of **five standardized variants** and **two standardized size tiers**. Never invent ad-hoc button colors (`bg-sky-600`, `bg-slate-200`, etc.) for standard actions.

#### Button Variants

| Variant | Exact Tailwind Classes | When to Use |
| :--- | :--- | :--- |
| **Primary (`Translucent Slate Glass`)** | `bg-slate-800/75 hover:bg-slate-700/85 border border-slate-500/80 hover:border-slate-400 text-slate-100 hover:text-white font-semibold shadow-sm transition-colors` | Main CTA on a page or modal footer (`+ Add Flight`, `Create API Key`, `Continue`, `Track Flight`, `Save Credentials`). Maximum **1** per toolbar or modal footer. |
| **Secondary** | `bg-gunmetal-canvas hover:bg-gunmetal-border border border-gunmetal-border text-slate-300 hover:text-white font-semibold transition-colors` | `Cancel`, `Previous`, `Edit`, `Test`, `Logs`, `API Reference`, and non-primary actions. |
| **Toolbar / Segmented Active** | `bg-gunmetal-border border border-slate-500 text-slate-100 font-semibold shadow-sm` | Active tab, active filter pill (`All` / `Watching` / `Booked`), or active view toggle (`Cards` / `List`). |
| **Destructive** | `bg-rose-950/60 hover:bg-rose-900/80 border border-rose-700/80 text-rose-200 hover:text-white font-semibold shadow-sm transition-colors` | Confirmed destructive actions (`Delete Flight`, `Disable Authentication`, `Revoke`, `Purge`). |
| **Semantic Action (Success / Warning)** | **Success:** `bg-emerald-950/60 hover:bg-emerald-900/75 border border-emerald-700/80 text-emerald-200 font-semibold`<br>**Warning:** `bg-amber-950/60 hover:bg-amber-900/75 border border-amber-700/80 text-amber-200 font-semibold` | Explicit positive approval (`Apply Selected`, `Convert to Booked`) or override (`Unpause All`, `Switch Currency`). |

#### Button Sizes & Disabled States
- **Standard Form / Modal Button:** `min-h-[44px] sm:min-h-[38px] px-4 py-2 rounded-lg text-xs sm:text-sm inline-flex items-center justify-center gap-1.5`
- **Compact Toolbar / Card Action Button:** `min-h-[44px] sm:min-h-[36px] px-3 py-1.5 rounded-md text-xs inline-flex items-center justify-center gap-1.5`
- **Icon-Only Button (e.g., Modal Close `X`):** `min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-lg text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-canvas transition-colors`
- **Disabled Modifier:** `disabled:opacity-45 disabled:pointer-events-none cursor-pointer`

---

### 5.2 Modal System (3 Desktop Width Tiers + Mobile Standard)

All modals render via the shared `ModalShell` (`src/components/common/ModalShell.tsx`) with `document.body` portaling, `role="dialog"`, `aria-modal="true"`, `Escape` key dismissal, a detached solid sibling backdrop scrim (`fixed inset-0 bg-black/80 pointer-events-none [contain:strict]` on primary `z-50` modals; `bg-black/70` on nested `z-[60]` sub-modals, with no `backdrop-blur-*` layers to prevent Chromium compositor flashes), and `isolate [contain:paint]` on the modal panel.

#### Desktop Width Tiers (Content-Driven)

| Tier | Desktop Max-Width | Mobile Behavior (`< sm`) | Structure | Use Cases |
| :--- | :--- | :--- | :--- | :--- |
| **Tier 1: Confirmation / Alert** | `max-w-md w-full` | Centered floating card (`p-4` outer gutter, `rounded-xl`) | Compact header + short message + right-aligned `Cancel` & action buttons | Delete confirmation, disable auth, currency switch warning, unsaved changes prompt. |
| **Tier 2: Focused Form / Logs** | `max-w-2xl w-full` | **Full-screen (`p-0 w-full h-full rounded-none`)** -> `sm:h-auto sm:max-h-[90vh] sm:rounded-2xl` | Sticky header (`border-b`) + scrollable body (`flex-1 overflow-y-auto`) + sticky footer (`border-t`) | Create API key, add/edit IMAP account, edit queue item, data source logs viewer. |
| **Tier 3: Complex Workspace** | `max-w-4xl lg:max-w-5xl xl:max-w-6xl w-full` | **Full-screen (`p-0 w-full h-full rounded-none`)** -> `sm:h-auto sm:max-h-[90vh] sm:rounded-2xl` | Sticky header + independent scrollable body (`[overflow-anchor:none]`) + sticky footer | Add/Edit Flight, Price History & Charts, Convert to Booked, Inbox, Onboarding Wizard. |

#### Modal Anatomy Rules
- **Header (`px-4 sm:px-6 py-4 border-b border-gunmetal-border bg-gunmetal-card`):** Title on the left (`text-base sm:text-lg font-bold text-slate-100`) with optional 1-line subtitle (`text-xs text-gunmetal-muted`); `44px` close `X` button on the right.
- **Scrollable Body (`flex-1 overflow-y-auto [overflow-anchor:none] p-4 sm:p-6 space-y-5 min-h-0`):** Never make the outer dialog container scroll when a sticky header/footer is present—always scroll only the inner body container.
- **Sticky Footer (`px-4 sm:px-6 py-3.5 border-t border-gunmetal-border bg-gunmetal-card flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 flex-shrink-0`):** Secondary/cancel actions on the left or before primary; single Primary CTA on the bottom-right.

---

### 5.3 Form Controls, Inputs & Badges

- **Text, Number, URL & Password Inputs:**
  - `w-full min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md bg-gunmetal-canvas border border-gunmetal-border text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-slate-500 disabled:opacity-50`
- **Select Dropdowns (`SettingsSelect`):**
  - Custom `appearance-none` `<select>` with right-aligned `ChevronDown` (`pointer-events-none right-3`) and matching `min-h-[44px] sm:min-h-[38px]` height.
- **Checkboxes & Radio Controls:**
  - `w-4 h-4 accent-slate-500 rounded cursor-pointer` wrapped inside a `min-h-[44px] sm:min-h-0` clickable `<label>` row.
- **Field Labels:**
  - Section/card field labels: `block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5`
  - Modal inline labels: `block text-xs font-semibold text-slate-300 mb-1.5`
- **Status Pills & Inline Badges:**
  - Inline status pills placed beside `text-xs` or `text-sm` labels (such as scraper health states and auto-save confirmation pills) match adjacent text scale: `inline-flex items-center gap-1 px-2.5 py-0.5 rounded border text-xs font-semibold` using the canonical `sky`, `emerald`, `amber`, or `rose` classes in Section 2.3. Compact metadata tags inside dense rows use `px-2 py-0.5 rounded border text-[10px] sm:text-[11px] font-semibold`.
- **Segmented Controls & Toggle Tracks:**
  - Outer track: `inline-flex items-center p-0.5 rounded-lg bg-gunmetal-canvas border border-gunmetal-border`.
  - Active option uses Toolbar Active (`bg-gunmetal-border border border-slate-500 text-slate-100 shadow-sm`); inactive options use `border border-transparent text-gunmetal-muted hover:text-slate-100 hover:bg-gunmetal-canvas/70`.
- **Version Pills (`VersionPill.tsx`):**
  - Layout: Plain app name text paired with a uniform `rounded-full border font-mono px-2.5 py-0.5 text-xs font-semibold` version badge (`vX.Y.Z`) in the Footer, Settings → General, and the `Current: vX.Y.Z` pill inside the `emerald` Update Available banner.
  - Up to date: `bg-gunmetal-canvas border-gunmetal-border text-slate-200` (hover: `hover:border-slate-500 hover:text-white hover:bg-gunmetal-border/60`).
  - Minor or Patch out of date: `bg-amber-950/60 border-amber-800/60 text-amber-300` (hover: `hover:bg-amber-900/70 hover:border-amber-700/80 hover:text-amber-100`).
  - Major out of date: `bg-rose-950/60 border-rose-800/60 text-rose-300` (hover: `hover:bg-rose-900/75 hover:border-rose-700/80 hover:text-rose-100`).
- **Floating Toasts & Search Progress Popups (Universal Feedback Standard):**
  - Usage: Floating toasts are the standard feedback mechanism across Settings, Onboarding, and Dashboard actions—do not use native browser `alert()`/`confirm()` dialogs or ad-hoc inline save/test status banners.
  - Container: Portaled to `document.body` at `fixed bottom-4 left-4 right-4 sm:left-auto sm:bottom-5 sm:right-5 z-[70] max-w-full sm:max-w-md` so toasts and search progress popups always appear above all open modals.
  - Card surface: `bg-gunmetal-card/95 backdrop-blur-md border rounded-xl shadow-2xl shadow-black/80 px-4 py-3 text-sm font-semibold text-slate-100` with `w-5 h-5` semantic status icons (`emerald-400`, `amber-400`, `rose-400`, `sky-400`) and a manual `X` dismiss button.
  - Timing: Auto-dismiss after `5,000ms` for success confirmations and `8,000ms` for error alerts, pausing the timer on pointer hover or focus.
- **Tooltips & Quota Progress Bars:**
  - Tooltips (`Tooltip.tsx`): Portaled to `document.body` at `z-[80]` with `position: fixed` viewport clamping (`bg-gunmetal-card text-slate-100 text-[11px] font-sans font-semibold px-2.5 py-1 rounded shadow-2xl border border-slate-600`, no `backdrop-blur-*`) so tooltips never clip inside scrolling modal containers or tables.
  - Quota bars: `w-full bg-gunmetal-card border border-gunmetal-border rounded-full h-1.5` (or `h-2`) with `bg-sky-500` (normal), `bg-amber-400` (warning), `bg-amber-600` (paused), and `bg-rose-500` (critical).
- **Empty States:**
  - `py-12 px-4 text-center border-2 border-dashed border-gunmetal-border rounded-xl bg-gunmetal-canvas/30 space-y-2` with a centered muted icon (`w-7 h-7 text-gunmetal-muted mx-auto`), `text-sm font-semibold text-slate-300` title, and `text-xs text-gunmetal-muted` guidance.

### 5.4 Z-Index Layering Hierarchy

| Layer | Class | Usage |
| :--- | :--- | :--- |
| **Sticky Modal Header** | `z-10` | Modal top bars above scrolling body content. |
| **Sticky Modal Footer / Chart Tooltip** | `z-20` | Modal action footers and interactive SVG chart scrubbers. |
| **Sticky App Chrome** | `z-30` | Persistent navigation or page headers. |
| **Dropdown Menus** | `z-40` | Custom select menus and popovers. |
| **Primary Modals** | `z-50` | Primary dialog backdrops and modal shells. |
| **Nested Sub-Modals & Primary Prompts** | `z-[60]` | Secondary modals opened over `z-50` modals (e.g., `EmailQueueEditModal`, history-originated `FlightModal`) and `UnsavedChangesPrompt` over `z-50` modals. |
| **Nested Confirmation Prompts** | `z-[65]` | `UnsavedChangesPrompt` opened over `z-[60]` sub-modals. |
| **Universal Floating Toasts & Search Progress** | `z-[70]` | Portaled `FloatingToast` and `SearchProgressPopup` overlays above all modals. |
| **Portaled Tooltips** | `z-[80]` | `document.body`-portaled `Tooltip` overlays above all modals and toasts. |

---

## 6. Mobile-First Responsive Rules

1. **44px Touch Target Floor:** Every interactive button, tab, link pill, icon button, and form control must maintain `min-h-[44px]` (and `min-w-[44px]` for icon buttons) below the `sm` (`640px`) breakpoint.
2. **Breakpoint Progression:**
   - Default (`< 640px`): Single-column stacked forms (`grid-cols-1`), full-width stacked modal footer buttons (`flex-col-reverse`), full-screen Tier 2 & Tier 3 modals.
   - `sm` (`640px+`): 2-column form grids (`sm:grid-cols-2`), horizontal inline modal footers, centered rounded modals (`sm:rounded-2xl`).
   - `md` (`768px+`): 2-column dashboard card grids (`md:grid-cols-2`), multi-column card telemetry grids.
   - `lg` / `xl` (`1024px+` / `1280px+`): 3-column dashboard card grids (`xl:grid-cols-3`), single-row desktop stepper grids, and `xl:max-w-6xl` Tier 3 modal workspaces.
3. **Overflow Prevention:** Always apply `min-w-0` and `truncate` (or `break-words`) inside flex rows containing dynamic text, URLs, or hostnames so mobile viewports never horizontally scroll.

---

## 7. Code, Folder & Naming Conventions

Both **FlightSentry** and **OpenFareScraper** share identical folder organization, file naming, layering, and tooling conventions so working across either codebase feels uniform.

### 7.1 Canonical Repository Directory Structure

| Path | Responsibility |
| :--- | :--- |
| `.github/workflows/` | Automated CI/CD (`docker-publish.yml`, `export-openapi.yml`, and `sync-design-guide.yml`). |
| `.github/announcements.json` | Schema-validated remote advisory banners fetched every 24 hours. |
| `data/` | Persistent volume mount for SQLite `.db` / `-wal` / `-shm`, `.encryption_key`, `.auth_secret`, and browser profiles. |
| `docs/openapi.json` | Generated OpenAPI 3.1.0 JSON specification (exported via `scripts/export-openapi.ts`; do not hand-edit). |
| `public/` | `<AppName>-icon.png`, `<AppName>-icon-sm.png`, and `public/favicon/*` (`site.webmanifest`). |
| `scripts/` | Docker-only maintenance scripts (`test.sh`, `build.sh`, `sync-lockfile.sh`, `export-openapi.ts`). |
| `src/app/` | Next.js App Router pages, server-preloaded `layout.tsx` shells, and thin `api/` route controllers. |
| `src/components/` | Feature-grouped React components (no loose `.tsx` files in the `src/components/` root). |
| `src/db/` | Lazy-proxied `better-sqlite3` connection (`index.ts`), `init.ts`, greenfield `schema.ts`, and `*Db` modules. |
| `src/hooks/` | Reusable client hooks (`useToast.ts`, `useWizardUrlState.ts`, feature state hooks). |
| `src/services/` | Server-side domain logic (`auth/`, `backup/`, `publicApi/`, `crypto.ts`, `githubSync.ts`, and domain engines). |
| `src/types/` | Domain-split TypeScript interfaces (`auth.ts`, `settings.ts`, `updates.ts`, domain types) + barrel `index.ts`. |
| `src/utils/` | Pure isomorphic utilities (`semver.ts`, `ssrfValidation.ts`, `httpHeaders.ts`, `dataDir.ts`) and `validation/` schemas. |
| `src/instrumentation.ts` | Node runtime initialization (`initDb()`, env auth bootstrap, and `SIGTERM`/`SIGINT` shutdown hooks). |
| `tests/` | Domain-grouped Vitest unit and regression test suites (`tests/<domain>/*.test.ts`). |

### 7.2 Component Folder Organization (`src/components/`)

- **Zero Loose Root Files:** Place every component inside a dedicated domain subfolder:
  - `layout/` — `Navbar.tsx`, `Footer.tsx`, `SystemBanners.tsx`
  - `common/` — `ModalShell.tsx`, `modalState.ts`, `FloatingToast.tsx`, `Tooltip.tsx`, `VersionPill.tsx`, `SafeRichText.tsx`, `DocsSectionTabs.tsx`
  - `auth/` — `LoginForm.tsx`, `PasskeyLoginButton.tsx`
  - `dashboard/` — `DashboardClient.tsx` and all dashboard cards, toolbars, modals, and dashboard-specific hooks
  - `settings/` — `SettingsForm.tsx`, `settingsTabs.ts`, `<Domain>Tab.tsx`, `shared/` (`SettingsCard.tsx`, `SettingsIntroBanner.tsx`, `SettingsSelect.tsx`, `MaskedSecretInput.tsx`), and per-tab subfolders (`general/`, `security/`, `data/`, etc.)
  - `onboarding/` — `OnboardingModal.tsx`, `OnboardingStepperHeader.tsx`, `useOnboardingAutoSave.ts`, `types.ts`, and `steps/*Step.tsx`
  - `apiDocs/` — `ApiReferenceViewer.tsx`, `ApiAuthBar.tsx`, `EndpointCard.tsx`, `EndpointTryConsole.tsx`, `specToEndpoints.ts`, `types.ts`
  - `guide/` & `help/` — `GuideView.tsx`, `WorkflowStepCard.tsx`, `guideData.ts`, `HelpCenterView.tsx`, `FaqAccordionItem.tsx`, `faqData.ts`
- **File Size & Decomposition:** Keep individual component and service files single-responsibility (generally under ~250 lines). Extract complex form/modal state into `use<Feature>State.ts` hooks and UI sub-blocks into `*Header.tsx`, `*Card.tsx`, `*Section.tsx`, or `*Modal.tsx`.

### 7.3 File, Symbol & Event Naming Standards

| Layer | File Name | Exported Symbol / Format | Examples |
| :--- | :--- | :--- | :--- |
| **React Components** | `PascalCase.tsx` | `export default function ComponentName` | `ModalShell.tsx`, `EngineStatusCard.tsx`, `GeneralTab.tsx` |
| **Client Hooks** | `useCamelCase.ts` | Named export `useFeatureName` | `useToast.ts`, `useWizardUrlState.ts`, `useOnboardingAutoSave.ts` |
| **Database Access (`src/db/`)** | `camelCase.ts` | Named object `<domain>Db` | `settingsDb`, `authDb`, `apiKeysDb`, `logsDb`, `releaseSyncDb` |
| **Domain Services (`src/services/`)** | `camelCase.ts` | Named verb functions + `*ServiceError` | `exportBackupJson`, `importBackupJson`, `requireApiAuth` |
| **Zod Validators (`src/utils/validation/`)** | `camelCase.ts` + `index.ts` | `<entity><Action>Schema` | `createApiKeySchema`, `settingsPatchSchema`, `bannerDismissSchema` |
| **Custom Window Events** | — | `'<appslug>:<kebab-event>'` | `'flightsentry:updates-changed'`, `'openfarescraper:updates-changed'` |
| **Public API Key Prefixes** | — | `<prefix>_<64-lowercase-hex>` | `fss_live_<64-hex>` (FlightSentry), `ofs_<64-hex>` (OpenFareScraper) |

### 7.4 Import & Theme Token Discipline

- **Single-Line Imports:** Keep all named `import` statements on a single line per module (`import { Foo, Bar, Baz } from '@/types';`) rather than vertically stacked multi-line blocks.
- **Alias Usage:** Use `@/*` for cross-directory imports inside `src/` and relative `./` paths only for sibling files within the same folder.
- **Theme Token Discipline:** Reference `bg-gunmetal-*`, `border-gunmetal-border`, `text-gunmetal-muted`, `slate-*`, and the four semantic palettes (`sky`, `emerald`, `amber`, `rose`)—do not use raw hex codes (except third-party brand accents like Google Flights `#4285F4` and KAYAK `#FF690F`) or `gray-*` / `indigo-*` / `blue-*` classes.

---

## 8. Backend, Database & Security Architecture

### 8.1 Thin Controllers, Services & `*Db` Separation

1. **API Route Handlers (`src/app/api/**/route.ts`):**
   - Declare `export const dynamic = 'force-dynamic';` on dynamic routes.
   - Enforce authentication first (`requireApiAuth` / `requireAdminAuth` on internal routes; `requirePublicApiAuth` / `authenticateApiKey` on `/api/v1/*` routes).
   - Parse integer path parameters strictly via `parsePositiveIntParam()` and validate request JSON via Zod `.safeParse()` from `@/utils/validation`.
   - Call `src/services/**` for business logic and attach `NO_STORE_HEADERS` (`Cache-Control: no-store`) to responses.
2. **Domain Services (`src/services/<domain>/**`):**
   - Encapsulate multi-step domain workflows, external I/O, secret encryption/redaction, and atomic `db.transaction(() => { ... })` writes.
   - House specialized runtime engines under `src/services/<engine>/` (e.g., `src/services/scraper/`, `src/services/providers/`, `src/services/emailScanner/`, `src/services/notifications/`, `src/services/backup/`, `src/services/publicApi/`).
3. **SQLite Data Layer (`src/db/**`):**
   - `src/db/index.ts` & `src/db/migration/`: Export a lazy `Proxy` wrapping `better-sqlite3` (`journal_mode = WAL`, `busy_timeout = 10000`, `foreign_keys = ON`) plus `closeDb()` executing `PRAGMA wal_checkpoint(TRUNCATE)`. Before opening the primary connection, run `ensureDatabaseMigrated(dbPath)` under an exclusive `/app/data/.db_migration.lock` guard to detect structural drift against an ephemeral `:memory:` reference database, capture a `0600` pre-migration `VACUUM INTO` snapshot under `/app/data/backups/` (bounded to the 5 most recent snapshots), rebuild `.migrating.db` via column-intersection copy without decrypting secrets, verify `PRAGMA foreign_key_check` / `integrity_check`, and atomically swap into place (or abort safely with a recovery notice in `SystemBanners`).
   - `src/db/schema.ts` & `src/db/init.ts`: Maintain a single greenfield `CREATE TABLE IF NOT EXISTS` schema with `CHECK` constraints (`IN (0, 1)`, enum lists, numeric bounds, `json_valid()`) and composite indexes. `initDb(targetDb?)` seeds singleton rows (`settings`, `auth_config`, `release_sync_state`) via `INSERT OR IGNORE` and accepts an optional `Database` argument so Vitest can run against `:memory:` databases.
   - Wrap log insertion and `OFFSET` threshold pruning in a single `db.transaction()`.

### 8.2 Authentication, Secrets & Network Hardening

- **Server Component Auth Guard:** Protected pages (`/dashboard`, `/settings`, `/api-docs`, `/guide`, `/help`) call a shared `requireServerAuth('/path')` helper in `src/services/auth/serverSession.ts`.
- **Internal vs. Public API Isolation:**
  - Internal `/api/*` (or `/api/admin/*`) routes authenticate exclusively via `HttpOnly`, `SameSite=Lax` session cookies backed by SQLite session rows and validate same-origin CSRF headers (`Origin` / `Referer` / `Sec-Fetch-Site` + `Content-Type: application/json`) on mutating methods.
  - Public `/api/v1/*` routes authenticate exclusively via `Authorization: Bearer <key>` or `X-API-Key` against SHA-256 hashes in `api_keys` using `crypto.timingSafeEqual`.
- **WebAuthn Parity:** Request `userVerification: 'required'` consistently during both passkey option generation and verification, cap stored challenges to 25 rows, and surface clear guidance on raw IP or non-HTTPS origins.
- **Encryption at Rest & Masking:** Encrypt stored secrets/webhooks/proxies via `src/services/crypto.ts` (AES-256-GCM `v1:...` using `ENCRYPTION_SECRET` >= 16 chars or `0600` `/app/data/.encryption_key`). Strip raw secrets before client/RSC serialization (`has*` booleans + `masked*` previews) and surface `hasEncryptionKeyMismatch()` in `SystemBanners.tsx`.
- **SSRF & Reverse Proxy Guards:** Validate user-supplied URLs, hosts, and proxies through `src/utils/ssrfValidation.ts` and gate `X-Forwarded-*` / `X-Real-IP` headers behind `TRUST_PROXY=true` in `src/services/auth/proxyHeaders.ts`.

### 8.3 Spec-Driven OpenAPI 3.1 & Zero-Flicker Client State

- **Single-Source OpenAPI:** Build OpenAPI 3.1 specs modularly under `src/services/publicApi/spec/` and derive `/api-docs` (`ApiReferenceViewer.tsx`) directly from `buildOpenApiSpec()` via `specToEndpoints.ts`. Export `docs/openapi.json` via `tsx scripts/export-openapi.ts` on `prebuild`, `pretest`, and `version`.
- **SSR Preloading & Zero-Flicker Overlay State:** Preload initial state in `layout.tsx` files (`initial*` props). Any URL-routed modal, drawer, wizard, or tab rendered over an existing workspace (such as `/settings/[tab]`, `?wizard=<step>`, or routable entity/queue modals) must transition client-side via `window.history.pushState` / `replaceState` + `popstate` rather than Next.js `router.push()` so opening, switching, or closing overlays never triggers `force-dynamic` server layout re-fetches behind the overlay. While `isAnyModalOpen()` is true, pause background polling and defer non-essential background component refreshes until the final modal closes, and memoize list/grid item cards with stable callbacks.

---

## 9. Docker, Testing & Multi-Arch CI/CD Standards

1. **Lockfile & Docker Maintenance Workflow (`MAINTENANCE.md` & `scripts/`):**
   - Commit `package-lock.json` and enforce `npm ci` across all `Dockerfile` stages and GitHub Actions workflows.
   - Standardize local developer scripts inside Docker: `./scripts/sync-lockfile.sh`, `./scripts/test.sh` (`npm ci --dry-run && npx tsc --noEmit --incremental false && npm test`), and `./scripts/build.sh`.
2. **Multi-Stage Non-Root `Dockerfile` & Liveness Probe:**
   - Use a 3-stage `Dockerfile` (`deps` -> `builder` -> `runner`) so compilers (`python3`, `make`, `g++`) never ship in the production image.
   - Expose an unauthenticated `GET /api/health` SQLite liveness endpoint (`{ status: 'ok', version }`) wired to a `Dockerfile` `HEALTHCHECK`, drop privileges to `node:node` in `docker-entrypoint.sh`, and handle `SIGTERM`/`SIGINT` graceful shutdowns.
3. **Vitest & Multi-Arch Publishing (`docker-publish.yml`):**
   - Maintain Vitest suites (`tests/**/*.test.ts`, excluded in `.dockerignore`) covering schema constraints, crypto/SSRF, backup export/import, auth/API keys, `docs/openapi.json` parity, and core domain parsers/engines.
   - Publish `linux/amd64` and `linux/arm64` images on `v*.*.*` tags via a 3-job GitHub Actions pipeline: `test` (`npm ci`, `npm test`, `npm run build`) -> `smoke-test` (boot container & verify `GET /api/health` returns `200`) -> `publish` (QEMU/Buildx multi-arch push).