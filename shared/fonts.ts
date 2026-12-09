// Catálogo de fuentes incluidas (solo datos: lo usan la interfaz, el render y el servidor MCP).
export type FontCategory = 'Sans' | 'Display' | 'Condensada' | 'Serif' | 'Manuscrita';

export interface FontDef {
  /** nombre CSS (font-family) */
  family: string;
  label: string;
  category: FontCategory;
  /** pesos disponibles [min, max]; si min = max solo hay uno */
  weights: [number, number];
  italic: boolean;
}

export const DEFAULT_FONT = 'Bricolage Grotesque Variable';

export const FONTS: FontDef[] = [
  { family: 'Bricolage Grotesque Variable', label: 'Bricolage Grotesque', category: 'Sans', weights: [200, 800], italic: false },
  { family: 'Inter Variable', label: 'Inter', category: 'Sans', weights: [100, 900], italic: true },
  { family: 'Montserrat Variable', label: 'Montserrat', category: 'Sans', weights: [100, 900], italic: true },
  { family: 'Poppins', label: 'Poppins', category: 'Sans', weights: [300, 900], italic: true },
  { family: 'Outfit Variable', label: 'Outfit', category: 'Sans', weights: [100, 900], italic: false },
  { family: 'Sora Variable', label: 'Sora', category: 'Sans', weights: [100, 800], italic: false },
  { family: 'Rubik Variable', label: 'Rubik', category: 'Sans', weights: [300, 900], italic: true },
  { family: 'Space Grotesk Variable', label: 'Space Grotesk', category: 'Sans', weights: [300, 700], italic: false },
  { family: 'Archivo Variable', label: 'Archivo', category: 'Sans', weights: [100, 900], italic: true },
  { family: 'League Spartan Variable', label: 'League Spartan', category: 'Sans', weights: [100, 900], italic: false },
  { family: 'Unbounded Variable', label: 'Unbounded', category: 'Display', weights: [200, 900], italic: false },
  { family: 'Syne Variable', label: 'Syne', category: 'Display', weights: [400, 800], italic: false },
  { family: 'Archivo Black', label: 'Archivo Black', category: 'Display', weights: [400, 400], italic: false },
  { family: 'Bangers', label: 'Bangers', category: 'Display', weights: [400, 400], italic: false },
  { family: 'Bebas Neue', label: 'Bebas Neue', category: 'Condensada', weights: [400, 400], italic: false },
  { family: 'Anton', label: 'Anton', category: 'Condensada', weights: [400, 400], italic: false },
  { family: 'Oswald Variable', label: 'Oswald', category: 'Condensada', weights: [200, 700], italic: false },
  { family: 'Roboto Condensed Variable', label: 'Roboto Condensed', category: 'Condensada', weights: [100, 900], italic: true },
  { family: 'Big Shoulders Display Variable', label: 'Big Shoulders', category: 'Condensada', weights: [100, 900], italic: false },
  { family: 'Playfair Display Variable', label: 'Playfair Display', category: 'Serif', weights: [400, 900], italic: true },
  { family: 'Fraunces Variable', label: 'Fraunces', category: 'Serif', weights: [100, 900], italic: true },
  { family: 'DM Serif Display', label: 'DM Serif Display', category: 'Serif', weights: [400, 400], italic: true },
  { family: 'Instrument Serif', label: 'Instrument Serif', category: 'Serif', weights: [400, 400], italic: true },
  { family: 'Caveat Variable', label: 'Caveat', category: 'Manuscrita', weights: [400, 700], italic: false },
  { family: 'Dancing Script Variable', label: 'Dancing Script', category: 'Manuscrita', weights: [400, 700], italic: false },
  { family: 'Permanent Marker', label: 'Permanent Marker', category: 'Manuscrita', weights: [400, 400], italic: false },
  { family: 'Lobster', label: 'Lobster', category: 'Manuscrita', weights: [400, 400], italic: false },
];

export const fontDef = (family?: string) => FONTS.find((f) => f.family === (family ?? DEFAULT_FONT));

/** Pila CSS con respaldo. */
export const fontStack = (family?: string) => `'${(family ?? DEFAULT_FONT).replace(/'/g, '')}', 'Bricolage Grotesque Variable', sans-serif`;
