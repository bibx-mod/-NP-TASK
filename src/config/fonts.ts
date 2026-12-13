export type FontPresetId =
  | 'plus_jakarta'
  | 'outfit'
  | 'manrope'
  | 'dm_sans'
  | 'bricolage'
  | 'poppins'
  | 'mukta'
  | 'hind';

export interface FontPreset {
  id: FontPresetId;
  name: string;
  tag: string;
  description: string;
  cssFamily: string;
  googleQuery: string;
}

export const DEFAULT_FONT_PRESET: FontPresetId = 'plus_jakarta';

export const FONT_PRESETS: FontPreset[] = [
  {
    id: 'plus_jakarta',
    name: 'Plus Jakarta Sans',
    tag: 'Recommended · Fintech UI',
    description: 'Sharp, trustworthy modern mobile app font paired with crisp Noto Sans Devanagari.',
    cssFamily: "'Plus Jakarta Sans', 'Noto Sans Devanagari', system-ui, -apple-system, sans-serif",
    googleQuery:
      'Plus+Jakarta+Sans:wght@400;500;600;700;800&family=Noto+Sans+Devanagari:wght@400;500;600;700;800',
  },
  {
    id: 'outfit',
    name: 'Outfit',
    tag: 'Geometric · Clean',
    description: 'Smooth rounded geometric proportions for modern task cards and bold headings.',
    cssFamily: "'Outfit', 'Noto Sans Devanagari', system-ui, -apple-system, sans-serif",
    googleQuery:
      'Outfit:wght@400;500;600;700;800&family=Noto+Sans+Devanagari:wght@400;500;600;700;800',
  },
  {
    id: 'manrope',
    name: 'Manrope',
    tag: 'Precision · Wallet UI',
    description: 'Ultra-legible numbers and clean contrast built for mobile finance dashboards.',
    cssFamily: "'Manrope', 'Noto Sans Devanagari', system-ui, -apple-system, sans-serif",
    googleQuery:
      'Manrope:wght@400;500;600;700;800&family=Noto+Sans+Devanagari:wght@400;500;600;700;800',
  },
  {
    id: 'dm_sans',
    name: 'DM Sans',
    tag: 'Minimal · Compact',
    description: 'Balanced high-clarity sans-serif that keeps dense instructions easy to scan.',
    cssFamily: "'DM Sans', 'Noto Sans Devanagari', system-ui, -apple-system, sans-serif",
    googleQuery:
      'DM+Sans:wght@400;500;600;700;800&family=Noto+Sans+Devanagari:wght@400;500;600;700;800',
  },
  {
    id: 'bricolage',
    name: 'Bricolage Grotesque',
    tag: 'Distinctive · Expressive',
    description: 'Characterful neo-grotesque display voice that stands out from generic apps.',
    cssFamily: "'Bricolage Grotesque', 'Noto Sans Devanagari', system-ui, -apple-system, sans-serif",
    googleQuery:
      'Bricolage+Grotesque:wght@400;500;600;700;800&family=Noto+Sans+Devanagari:wght@400;500;600;700;800',
  },
  {
    id: 'poppins',
    name: 'Poppins',
    tag: 'Popular · Dual Script',
    description: 'Crisp geometric letterforms with native Latin + Devanagari script harmony.',
    cssFamily: "'Poppins', 'Noto Sans Devanagari', system-ui, -apple-system, sans-serif",
    googleQuery:
      'Poppins:wght@400;500;600;700;800&family=Noto+Sans+Devanagari:wght@400;500;600;700;800',
  },
  {
    id: 'mukta',
    name: 'Mukta',
    tag: 'Nepali Native · Unified',
    description: 'Humanist font engineered specifically for Nepali Devanagari and English together.',
    cssFamily: "'Mukta', 'Plus Jakarta Sans', 'Noto Sans Devanagari', system-ui, -apple-system, sans-serif",
    googleQuery:
      'Mukta:wght@400;500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800',
  },
  {
    id: 'hind',
    name: 'Hind',
    tag: 'Nepali UI · High Clarity',
    description: 'Open-counter Nepali & English UI typeface designed for small mobile screens.',
    cssFamily: "'Hind', 'Plus Jakarta Sans', 'Noto Sans Devanagari', system-ui, -apple-system, sans-serif",
    googleQuery:
      'Hind:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@500;600;700;800',
  },
];

export function getFontPreset(id?: string | null): FontPreset {
  return FONT_PRESETS.find((p) => p.id === id) || FONT_PRESETS[0];
}

export function buildGoogleFontHref(id?: string | null): string {
  const preset = getFontPreset(id);
  return `https://fonts.googleapis.com/css2?family=${preset.googleQuery}&family=JetBrains+Mono:wght@500;600;700&display=swap`;
}

export function applyFontPreset(id?: string | null): FontPreset {
  const preset = getFontPreset(id);
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--app-font-family', preset.cssFamily);

    const linkId = 'nptask-dynamic-font';
    const targetHref = buildGoogleFontHref(preset.id);
    let link = document.getElementById(linkId) as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement('link');
      link.id = linkId;
      link.rel = 'stylesheet';
      document.head.appendChild(link);
    }
    if (link.href !== targetHref) {
      link.href = targetHref;
    }
  }
  return preset;
}

export function loadAllAdminPreviewFonts(): void {
  if (typeof document === 'undefined') return;
  const linkId = 'nptask-admin-font-previews';
  if (document.getElementById(linkId)) return;
  const link = document.createElement('link');
  link.id = linkId;
  link.rel = 'stylesheet';
  link.href =
    'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:wght@600;700;800&family=DM+Sans:wght@500;700&family=Hind:wght@500;600;700&family=Manrope:wght@500;700;800&family=Mukta:wght@500;700;800&family=Outfit:wght@500;700;800&family=Plus+Jakarta+Sans:wght@500;700;800&family=Poppins:wght@500;700&display=swap';
  document.head.appendChild(link);
}
