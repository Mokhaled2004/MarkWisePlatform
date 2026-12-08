# Design System & Architecture Guide

This document defines the official design system, typography standards, color tokens, and component guidelines for the platform. Follow these rules whenever creating or modifying UI components, pages, or features.

---

## 1. Core Design Philosophy: The 60-30-10 Rule (Light Mode)

The platform follows the classic **60-30-10 visual hierarchy**:
* **60% Dominant Canvas (Pebble Silk):** Light, warm, soothing canvas background that prevents eye strain.
* **30% Structure & Contrast (Eclipse Plum):** Deep, velvety dark plum for headers, text, cards, and navigation. Far more sophisticated than generic black or sterile gray.
* **10% High-Voltage Accent (Amber Flare):** Glowing radiant orange accent reserved strictly for primary calls-to-action (CTAs), key metrics, active states, and focus rings (*"now it glows"*).

---

## 2. Color Palette & CSS Variables

All colors are controlled by central CSS variables in `src/app/globals.css`. **Never hardcode arbitrary hex colors in components**; always use the semantic Tailwind utility classes or CSS variables.

### Color Tokens

| Semantic Role | CSS Variable | Hex Value | Tailwind Class | Description |
| :--- | :--- | :--- | :--- | :--- |
| **60% Canvas** | `--background` | `#fbf9f5` | `bg-background` | Warm Pebble Silk light canvas |
| **30% Structure** | `--secondary` | `#26192e` | `bg-secondary` / `text-secondary` | Deep Velvet Eclipse Plum |
| **10% Glow Pop** | `--primary` | `#ff8c12` | `bg-primary` / `text-primary` | Radiant Amber Flare Glowing CTA |
| **Primary Hover** | `--primary-hover` | `#ea7a05` | `hover:bg-primary-hover` | Darker warm orange on hover |
| **Primary Light** | `--primary-light` | `#fff7ed` | `bg-primary-light` | Subtle orange tint for badges |
| **Main Text** | `--foreground` | `#26192e` | `text-foreground` | High-contrast Eclipse Plum text |
| **Muted Text** | `--muted` | `#716578` | `text-muted` | Medium plum slate for descriptions |
| **Card Surface** | `--surface` | `#ffffff` | `bg-surface` | Crisp pure white card background |
| **Card Hover** | `--surface-hover` | `#faf8f4` | `hover:bg-surface-hover` | Subtle warm card hover state |
| **Borders** | `--border` | `#ebe3d7` | `border-border` | Soft warm border for cards/inputs |
| **Success** | `--success` | `#10b981` | `text-success` / `bg-success` | Emerald green for confirmations |
| **Warning** | `--warning` | `#ff8c12` | `text-warning` / `bg-warning` | Amber warning indicator |
| **Destructive** | `--destructive` | `#ef4444` | `text-destructive` / `bg-destructive` | Red for errors and deletions |

---

## 3. Typography: Anderson Grotesk

The platform runs universally on **Anderson Grotesk**, loaded locally via Next.js `next/font/local` in `src/app/layout.tsx`.

* **Font Variable:** `--font-anderson` mapped to `--font-sans` and `--font-title` in `globals.css`.
* **Classes:** `font-sans` (default on `<body>`), `font-title`.

### Weight Guidelines
* **Hero Titles & Big Numbers:** `font-extrabold` (800) or `font-black` (900)
* **Section Headers & Card Titles:** `font-bold` (700)
* **Badges, Buttons & Table Headers:** `font-bold` (700) or `font-semibold` (600)
* **Body Copy & Descriptions:** `font-normal` (400)
* **Subtle Hints / Footnotes:** `font-light` (300)

---

## 4. Component Styles & Patterns

### 1. Primary Action Button
Dominant, sophisticated deep plum button without borders.
```tsx
<button className="px-6 py-2.5 rounded-full bg-secondary hover:bg-[#1a1020] text-white text-xs font-bold transition-all shadow-md active:scale-95">
  Get Started
</button>
```

### 2. Secondary / Ghost Button
Clean text-based button with no borders, transitioning to primary or foreground.
```tsx
<button className="px-5 py-2.5 rounded-full text-xs font-bold text-foreground hover:text-primary transition-colors">
  Sign In
</button>
```

### 3. Usage of Amber Flare (#ff8c12)
Use orange with restraint: subtle status dots, active tags, or targeted notification badges. Do not flood primary button backgrounds with orange when a clean, mature dark plum button is preferred.

### 4. Brand Logo
* Placed transparently without an artificial container box or background borders.
* Brand name "MarkWise" typed in `font-title` beside the logo.

### 3. Cards & Panels
```tsx
<div className="bg-surface border border-border rounded-3xl p-6 sm:p-8 shadow-xs">
  <h3 className="text-xl font-bold text-foreground">Card Title</h3>
  <p className="text-sm text-muted mt-1">Descriptive secondary text.</p>
</div>
```

### 4. Status Badges & Pills
```tsx
{/* Primary Pill */}
<span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-[#fff7ed] text-primary border border-primary/20">
  <span className="w-1.5 h-1.5 rounded-full bg-primary" />
  Active Badge
</span>

{/* Success Pill */}
<span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#ecfdf5] text-success">
  Graded ✓
</span>
```

### 5. Brand Logo
* The official logo file is located at `public/logo.png`.
* Always use Next.js `<Image src="/logo.png" alt="Platform Logo" width={...} height={...} priority />` with appropriate dimensions.

---

## 5. Rules for Future Development
1. **Never introduce external font links (`@import url(...)`)**; Anderson Grotesk is already packaged locally.
2. **Respect the 60-30-10 light balance:** The background must remain light (`#fbf9f5`). Do not make the entire canvas dark unless a dedicated dark mode toggle is activated.
3. **Reserve Amber Flare (`#ff8c12`) for high-impact interactions:** If everything is orange, nothing glows. Use it purposefully on buttons, active indicators, and hero highlights.
