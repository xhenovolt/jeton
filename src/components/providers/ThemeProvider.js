'use client';

/**
 * Jeton Theme Engine
 * Handles: color mode (system/light/dark), accent palette,
 *          background gradients, glassmorphism, typography
 */

import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { COLOURS, STYLES, lookVars, mix, readableOn, sideColours, styleOf } from '@/lib/look/looks';

// ─── Accent Palettes ──────────────────────────────────────────────────────────
// Each colour also gives the dark menu a background with a trace of itself.
export const ACCENT_PALETTES = Object.fromEntries(COLOURS.map((c) => {
  const dark = c.id === 'blue' ? '#0f172a' : mix('#0b0f17', c.primary, 0.14);
  return [c.id, { ...c, sidebar: dark, navbar: dark }];
}));

// ─── Background Gradient Presets ─────────────────────────────────────────────
export const GRADIENT_PRESETS = {
  none:          { name: 'Solid',         light: 'none',                                               dark: 'none' },
  'blue-purple': { name: 'Blue → Purple', light: 'linear-gradient(135deg,#eff6ff 0%,#f5f3ff 100%)',    dark: 'linear-gradient(135deg,#0f172a 0%,#1e1b4b 100%)' },
  'green-teal':  { name: 'Green → Teal',  light: 'linear-gradient(135deg,#f0fdf4 0%,#f0fdfa 100%)',    dark: 'linear-gradient(135deg,#022c22 0%,#00201e 100%)' },
  'red-orange':  { name: 'Red → Orange',  light: 'linear-gradient(135deg,#fef2f2 0%,#fff7ed 100%)',    dark: 'linear-gradient(135deg,#1c0a0a 0%,#1c0e00 100%)' },
  neutral:       { name: 'Neutral',       light: 'linear-gradient(135deg,#f8fafc 0%,#f1f5f9 100%)',    dark: 'linear-gradient(135deg,#0a0a0a 0%,#111827 100%)' },
};

// ─── Font Families ────────────────────────────────────────────────────────────
export const FONT_FAMILIES = {
  'geist':           { name: 'Geist (Default)',     css: 'var(--font-geist-sans), system-ui, sans-serif' },
  'system-ui':       { name: 'System UI',           css: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif' },
  'inter':           { name: 'Inter',               css: "'Inter', system-ui, sans-serif",               google: 'Inter:wght@300;400;500;600;700' },
  'segoe-ui':        { name: 'Segoe UI',            css: "'Segoe UI', Tahoma, Geneva, sans-serif" },
  'arial':           { name: 'Arial',               css: 'Arial, Helvetica, sans-serif' },
  'verdana':         { name: 'Verdana',             css: 'Verdana, Geneva, Tahoma, sans-serif' },
  'tahoma':          { name: 'Tahoma',              css: 'Tahoma, Verdana, sans-serif' },
  'trebuchet-ms':    { name: 'Trebuchet MS',        css: "'Trebuchet MS', Helvetica, sans-serif" },
  'georgia':         { name: 'Georgia',             css: "Georgia, 'Times New Roman', serif" },
  'garamond':        { name: 'Garamond',            css: "'EB Garamond', Garamond, serif",               google: 'EB+Garamond:wght@400;500;600;700' },
  'times-new-roman': { name: 'Times New Roman',     css: "'Times New Roman', Times, serif" },
  'cambria':         { name: 'Cambria',             css: "Cambria, Georgia, serif" },
  'roboto':          { name: 'Roboto',              css: "'Roboto', Arial, sans-serif",                  google: 'Roboto:wght@300;400;500;700' },
  'open-sans':       { name: 'Open Sans',           css: "'Open Sans', Arial, sans-serif",               google: 'Open+Sans:wght@300;400;500;600;700' },
  'lato':            { name: 'Lato',                css: "'Lato', Arial, sans-serif",                    google: 'Lato:wght@300;400;700' },
  'source-serif':    { name: 'Source Serif 4',      css: "'Source Serif 4', Georgia, serif",             google: 'Source+Serif+4:wght@400;600;700' },
  'playfair':        { name: 'Playfair Display',    css: "'Playfair Display', Georgia, serif",           google: 'Playfair+Display:wght@400;500;600;700' },
  'fira-code':       { name: 'Fira Code (mono)',    css: "'Fira Code', 'Courier New', monospace",        google: 'Fira+Code:wght@300;400;500;700' },
};

// ─── Font Sizes (pt → rem, base 12pt = 1rem) ─────────────────────────────────
export const FONT_SIZES = {
  '8pt':  { pt: 8,  rem: '0.667rem' },
  '9pt':  { pt: 9,  rem: '0.75rem'  },
  '10pt': { pt: 10, rem: '0.833rem' },
  '11pt': { pt: 11, rem: '0.917rem' },
  '12pt': { pt: 12, rem: '1rem'     },
  '14pt': { pt: 14, rem: '1.167rem' },
  '16pt': { pt: 16, rem: '1.333rem' },
  '18pt': { pt: 18, rem: '1.5rem'   },
  '20pt': { pt: 20, rem: '1.667rem' },
  '24pt': { pt: 24, rem: '2rem'     },
  '28pt': { pt: 28, rem: '2.333rem' },
  '32pt': { pt: 32, rem: '2.667rem' },
  '36pt': { pt: 36, rem: '3rem'     },
  '48pt': { pt: 48, rem: '4rem'     },
  '60pt': { pt: 60, rem: '5rem'     },
  '72pt': { pt: 72, rem: '6rem'     },
};

// ─── Defaults ─────────────────────────────────────────────────────────────────
const DEFAULTS = {
  colorMode:    'system',
  accent:       'blue',
  customAccent: null,
  style:        'classic',
  gradient:     'none',
  glassMode:    false,
  fontFamily:   'geist',
  fontSize:     '12pt',
  fontWeight:   '400',
  lineHeight:   '1.6',
};

// ─── Persistence ──────────────────────────────────────────────────────────────
/** This person's own choices on this device, or null when they never made any. */
function loadOwn() {
  try {
    const own = JSON.parse(localStorage.getItem('jeton-theme-v2') || 'null');
    // Two old colours had names that now belong to a deeper shade.
    return own ? { ...own, accent: own.accent === 'emerald' && !own.style ? 'emerald_bright' : own.accent } : null;
  } catch { return null; }
}

function savePrefs(prefs) {
  try { localStorage.setItem('jeton-theme-v2', JSON.stringify(prefs)); } catch {}
}

function getSystemDark() {
  return typeof window !== 'undefined'
    ? window.matchMedia('(prefers-color-scheme: dark)').matches
    : false;
}

// Load a Google Font link dynamically (safe to call multiple times)
function loadGoogleFont(spec) {
  if (typeof document === 'undefined') return;
  const id = `gf-${spec}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = `https://fonts.googleapis.com/css2?family=${spec}&display=swap`;
  document.head.appendChild(link);
}

// ─── Context ──────────────────────────────────────────────────────────────────
const ThemeContext = createContext(null);

/** The look chosen for everyone, as this device last heard it. Somebody's own choices come before it. */
function loadCompany() {
  try { return JSON.parse(localStorage.getItem('jeton-company-look') || 'null'); } catch { return null; }
}

export function ThemeProvider({ children }) {
  const base = useRef(DEFAULTS);
  const [prefs, setPrefsRaw] = useState(DEFAULTS);
  const inApp = (usePathname() ?? '').startsWith('/app');
  const [own, setOwn] = useState(false);
  const applied = useRef(null);
  const [systemDark, setSystemDark] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Initial hydration
  useEffect(() => {
    const saved = loadOwn(); base.current = { ...DEFAULTS, ...loadCompany() };
    if (saved) { setPrefsRaw({ ...DEFAULTS, ...saved }); setOwn(true); } else setPrefsRaw(base.current);
    setSystemDark(getSystemDark());
    setMounted(true);
  }, []);

  const setCompanyLook = useCallback((look) => {
    try { localStorage.setItem('jeton-company-look', JSON.stringify(look)); } catch {}
    base.current = { ...DEFAULTS, ...look };
    if (!loadOwn()) setPrefsRaw(base.current);
  }, []);
  useEffect(() => {
    if (!inApp) return;
    fetch('/api/settings/appearance').then((r) => (r.ok ? r.json() : null)).then((a) => { if (a) setCompanyLook(a.look); }).catch(() => {});
  }, [inApp, setCompanyLook]);

  // Track system preference changes
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const isDark = prefs.colorMode === 'dark'
    || (prefs.colorMode === 'system' && systemDark);

  // Apply all CSS variables & classes to <html>
  useEffect(() => {
    if (!mounted) return;
    const html = document.documentElement;

    if (!applied.current) html.removeAttribute('style'); // what the last visit left behind

    // ── 1. Dark mode class ──
    isDark ? html.classList.add('dark') : html.classList.remove('dark');

    // ── 2. Accent colors ──
    const pal = (prefs.customAccent && { ...prefs.customAccent, sidebar: mix('#0b0f17', prefs.customAccent.primary, 0.14), navbar: mix('#0b0f17', prefs.customAccent.primary, 0.14) }) || ACCENT_PALETTES[prefs.accent] || ACCENT_PALETTES.blue;
    html.style.setProperty('--theme-primary', pal.primary);
    html.style.setProperty('--theme-accent',  pal.accent);

    // Colour and style on every screen: buttons, links, cards, corners.
    const look = { colour: prefs.accent, custom: prefs.customAccent?.primary, style: prefs.style };
    const vars = lookVars(look, isDark); const side = sideColours(look, isDark);
    (applied.current ?? []).filter((k) => !(k in vars)).forEach((k) => html.style.removeProperty(k));
    Object.entries(vars).forEach(([k, v]) => html.style.setProperty(k, v));
    applied.current = Object.keys(vars);
    html.dataset.style = prefs.style ?? 'classic'; html.dataset.shadow = styleOf(prefs.style).shadow ?? '';

    // Sidebar & navbar background adapt to color mode
    const sidebarBg = isDark ? pal.sidebar : '#ffffff';
    const navbarBg  = isDark ? pal.navbar  : '#ffffff';
    html.style.setProperty('--theme-sidebar', sidebarBg);
    html.style.setProperty('--theme-navbar',  navbarBg);

    // Semantic sidebar tokens (used by Sidebar.js and Navbar.js)
    html.style.setProperty('--sidebar-text',       isDark ? '#f1f5f9'                   : '#111827');
    html.style.setProperty('--sidebar-muted',      isDark ? '#94a3b8'                   : '#6b7280');
    html.style.setProperty('--sidebar-hover',      isDark ? 'rgba(255,255,255,0.06)'    : 'rgba(0,0,0,0.05)');
    html.style.setProperty('--sidebar-active',     isDark ? 'rgba(255,255,255,0.10)'    : 'rgba(0,0,0,0.08)');
    html.style.setProperty('--sidebar-active-txt', isDark ? '#ffffff'                   : '#111827');
    html.style.setProperty('--sidebar-border',     isDark ? 'rgba(255,255,255,0.06)'    : 'rgba(0,0,0,0.08)');
    html.style.setProperty('--sidebar-icon-act',   pal.id === 'blue' ? pal.primary : readableOn(pal.primary, sidebarBg));
    if (side) {
      for (const [k, v] of Object.entries({ '--theme-sidebar': side.bg, '--sidebar-text': side.text, '--sidebar-muted': side.muted, '--sidebar-hover': side.hover, '--sidebar-active': side.active, '--sidebar-active-txt': side.activeText, '--sidebar-border': side.border, '--sidebar-icon-act': side.icon })) html.style.setProperty(k, v);
    }
    html.style.setProperty('--navbar-text',        isDark ? '#ffffff'                   : '#111827');
    html.style.setProperty('--navbar-muted',       isDark ? '#94a3b8'                   : '#6b7280');
    html.style.setProperty('--navbar-border',      isDark ? 'rgba(255,255,255,0.06)'    : 'rgba(0,0,0,0.08)');
    html.style.setProperty('--footer-bg',          isDark ? '#0f172a'                   : '#f8fafc');
    html.style.setProperty('--footer-text',        isDark ? '#94a3b8'                   : '#6b7280');

    // ── 3. Background gradient ──
    const grad = GRADIENT_PRESETS[prefs.gradient] || GRADIENT_PRESETS.none;
    const bg = isDark ? grad.dark : grad.light;
    html.style.setProperty('--theme-bg-gradient', bg !== 'none' ? bg : '');
    document.body.style.backgroundImage = bg !== 'none' ? bg : '';
    if (bg !== 'none') document.body.style.backgroundAttachment = 'fixed';

    // ── 4. Glass morphism ──
    html.style.setProperty('--glass-enabled', prefs.glassMode ? '1' : '0');
    prefs.glassMode ? html.classList.add('glass-mode') : html.classList.remove('glass-mode');

    // ── 5. Typography — font family ──
    const fontDef = FONT_FAMILIES[prefs.fontFamily] || FONT_FAMILIES.geist;
    if (fontDef.google) loadGoogleFont(fontDef.google);
    html.style.setProperty('--font-base', fontDef.css);
    document.body.style.fontFamily = fontDef.css;

    // ── 6. Typography — size ──
    const sizeDef = FONT_SIZES[prefs.fontSize] || FONT_SIZES['12pt'];
    html.style.setProperty('--base-font-size', sizeDef.rem);
    // Set root font-size so `rem` units scale globally
    html.style.fontSize = sizeDef.rem;

    // ── 7. Typography — weight & line-height ──
    html.style.setProperty('--base-font-weight', prefs.fontWeight);
    html.style.setProperty('--base-line-height',  prefs.lineHeight);
    document.body.style.fontWeight  = prefs.fontWeight;
    document.body.style.lineHeight  = prefs.lineHeight;

    // Kept for the next page load, which puts these on before anything is painted (see the root layout).
    try { localStorage.setItem('jeton-look-now', JSON.stringify({ dark: isDark, mode: prefs.colorMode, style: html.getAttribute('style') || '', data: [html.dataset.style, html.dataset.shadow] })); } catch {}

  }, [prefs, isDark, mounted]);

  const updatePrefs = useCallback((patch) => {
    setPrefsRaw(prev => {
      const next = { ...prev, ...patch };
      savePrefs(next);
      return next;
    });
    setOwn(true);
  }, []);

  const ctx = {
    ...prefs, isDark, systemDark, mounted,
    setColorMode:    (v) => updatePrefs({ colorMode: v }),
    setStyle:        (v) => updatePrefs({ style: v }),
    setAccent:       (v) => updatePrefs({ accent: v, customAccent: null }),
    setCustomAccent: (v) => updatePrefs({ customAccent: v }),
    setGradient:     (v) => updatePrefs({ gradient: v }),
    setGlassMode:    (v) => updatePrefs({ glassMode: v }),
    setFontFamily:   (v) => updatePrefs({ fontFamily: v }),
    setFontSize:     (v) => updatePrefs({ fontSize: v }),
    setFontWeight:   (v) => updatePrefs({ fontWeight: v }),
    setLineHeight:   (v) => updatePrefs({ lineHeight: v }),
    own, // false: following the company look
    resetAll: () => { try { localStorage.removeItem('jeton-theme-v2'); } catch {} setPrefsRaw(base.current); setOwn(false); },
    setCompanyLook,
    STYLES,
    ACCENT_PALETTES, GRADIENT_PRESETS, FONT_FAMILIES, FONT_SIZES,
  };

  return <ThemeContext.Provider value={ctx}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
