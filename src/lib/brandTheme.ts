import type { CSSProperties } from 'react';

export interface BrandThemeTokens {
  lightBg: string;
  lightHover: string;
  lightFg: string;
  darkBg: string;
  darkHover: string;
  darkFg: string;
  isBrandActive: boolean;
}

function parseHex(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  return null;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
  else if (max === gn) h = ((bn - rn) / d + 2) / 6;
  else h = ((rn - gn) / d + 4) / 6;
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) {
    const v = Math.round(l * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [
    Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, h) * 255),
    Math.round(hue2rgb(p, q, h - 1 / 3) * 255),
  ];
}

/** WCAG 2.1 relative luminance */
function relativeLuminance(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/** Picks #FFFFFF for all rich/saturated brand colors, switching to #09090B only on genuinely light/pastel colors */
function bestForeground(r: number, g: number, b: number): string {
  const lum = relativeLuminance(r, g, b);
  return lum > 0.48 ? '#09090B' : '#FFFFFF';
}

const NEUTRAL_THEME: BrandThemeTokens = {
  lightBg: '#18181B',
  lightHover: '#27272A',
  lightFg: '#FFFFFF',
  darkBg: '#F4F4F5',
  darkHover: '#E4E4E7',
  darkFg: '#18181B',
  isBrandActive: false,
};

/**
 * Computes WCAG-safe Light and Dark mode brand accent tokens from any HEX color.
 */
export function resolveBrandTheme(
  brandColor?: string | null,
  useBrandTheme = true
): BrandThemeTokens {
  if (!useBrandTheme || !brandColor) return NEUTRAL_THEME;
  const rgb = parseHex(brandColor);
  if (!rgb) return NEUTRAL_THEME;

  const [h, s, l] = rgbToHsl(rgb[0], rgb[1], rgb[2]);

  // Light mode: prevent ultra-pale colors from vanishing on white canvas
  const lightL = Math.min(l, 0.8);
  const lightRgb = hslToRgb(h, s, lightL);
  const lightHoverL = lightL < 0.16 ? Math.min(0.92, lightL + 0.08) : Math.max(0.08, lightL - 0.07);
  const lightHoverRgb = hslToRgb(h, s, lightHoverL);

  // Dark mode: lift very dark brand colors so they stay crisp on #0B0C0F / #12141A
  const darkL = l < 0.42 ? 0.54 : Math.min(l, 0.78);
  const darkS = s > 0.05 ? Math.min(0.92, Math.max(s, 0.45)) : s;
  const darkRgb = hslToRgb(h, darkS, darkL);
  const darkHoverL = darkL > 0.72 ? Math.max(0.2, darkL - 0.07) : Math.min(0.88, darkL + 0.07);
  const darkHoverRgb = hslToRgb(h, darkS, darkHoverL);

  return {
    lightBg: rgbToHex(...lightRgb),
    lightHover: rgbToHex(...lightHoverRgb),
    lightFg: bestForeground(...lightRgb),
    darkBg: rgbToHex(...darkRgb),
    darkHover: rgbToHex(...darkHoverRgb),
    darkFg: bestForeground(...darkRgb),
    isBrandActive: true,
  };
}

/**
 * Returns inline CSS custom properties to apply on a workspace container.
 * Pairs with `.brand-solid` utility in index.css for automatic Light/Dark switching.
 */
export function getBrandThemeStyle(
  brandColor?: string | null,
  useBrandTheme = true
): CSSProperties {
  const t = resolveBrandTheme(brandColor, useBrandTheme);
  return {
    '--brand-bg-light': t.lightBg,
    '--brand-hover-light': t.lightHover,
    '--brand-fg-light': t.lightFg,
    '--brand-bg-dark': t.darkBg,
    '--brand-hover-dark': t.darkHover,
    '--brand-fg-dark': t.darkFg,
  } as CSSProperties;
}

export const CURATED_BRAND_SWATCHES = [
  { name: 'Azul Servimec', hex: '#1D4ED8' },
  { name: 'Rojo Marca', hex: '#DC2626' },
  { name: 'Esmeralda', hex: '#059669' },
  { name: 'Café Espresso', hex: '#78350F' },
  { name: 'Índigo', hex: '#4F46E5' },
  { name: 'Ámbar', hex: '#D97706' },
  { name: 'Carbón Neutro', hex: '#18181B' },
] as const;
