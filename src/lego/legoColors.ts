export interface LegoColor {
  id: number;
  name: string;
  r: number;
  g: number;
  b: number;
  hex: string;
}

// LDraw standard solid color palette (~40 colors)
export const LEGO_COLORS: LegoColor[] = [
  { id: 0,  name: 'Black',          r: 33,  g: 33,  b: 33,  hex: '#212121' },
  { id: 1,  name: 'Blue',           r: 0,   g: 85,  b: 191, hex: '#0055BF' },
  { id: 2,  name: 'Green',          r: 0,   g: 133, b: 43,  hex: '#00852B' },
  { id: 3,  name: 'Dark Turquoise', r: 0,   g: 163, b: 162, hex: '#00A3A2' },
  { id: 4,  name: 'Red',            r: 196, g: 0,   b: 38,  hex: '#C40026' },
  { id: 5,  name: 'Dark Pink',      r: 223, g: 102, b: 149, hex: '#DF6695' },
  { id: 6,  name: 'Brown',          r: 92,  g: 58,  b: 35,  hex: '#5C3A23' },
  { id: 7,  name: 'Light Grey',     r: 156, g: 146, b: 145, hex: '#9C9291' },
  { id: 8,  name: 'Dark Grey',      r: 99,  g: 95,  b: 82,  hex: '#636352' },
  { id: 9,  name: 'Light Blue',     r: 179, g: 215, b: 239, hex: '#B3D7EF' },
  { id: 10, name: 'Bright Green',   r: 88,  g: 171, b: 65,  hex: '#58AB41' },
  { id: 11, name: 'Light Turquoise',r: 117, g: 211, b: 220, hex: '#75D3DC' },
  { id: 12, name: 'Salmon',         r: 249, g: 167, b: 119, hex: '#F9A777' },
  { id: 13, name: 'Pink',           r: 252, g: 185, b: 192, hex: '#FCB9C0' },
  { id: 14, name: 'Yellow',         r: 255, g: 205, b: 28,  hex: '#FFCD1C' },
  { id: 15, name: 'White',          r: 255, g: 255, b: 255, hex: '#FFFFFF' },
  { id: 17, name: 'Light Green',    r: 196, g: 230, b: 163, hex: '#C4E6A3' },
  { id: 18, name: 'Light Yellow',   r: 252, g: 232, b: 162, hex: '#FCE8A2' },
  { id: 19, name: 'Tan',            r: 222, g: 198, b: 156, hex: '#DEC69C' },
  { id: 20, name: 'Light Violet',   r: 208, g: 196, b: 230, hex: '#D0C4E6' },
  { id: 22, name: 'Purple',         r: 129, g: 0,   b: 123, hex: '#81007B' },
  { id: 23, name: 'Dark Blue-Violet',r:32,  g: 50,  b: 176, hex: '#2032B0' },
  { id: 25, name: 'Orange',         r: 254, g: 138, b: 24, hex: '#FE8A18' },
  { id: 26, name: 'Magenta',        r: 195, g: 34,  b: 116, hex: '#C32274' },
  { id: 27, name: 'Lime',           r: 165, g: 202, b: 24, hex: '#A5CA18' },
  { id: 28, name: 'Dark Tan',       r: 137, g: 125, b: 98, hex: '#897D62' },
  { id: 29, name: 'Bright Pink',    r: 255, g: 175, b: 210, hex: '#FFAFD2' },
  { id: 36, name: 'Very Light Orange', r: 243, g: 207, b: 155, hex: '#F3CF9B' },
  { id: 37, name: 'Medium Lime',    r: 148, g: 192, b: 100, hex: '#94C064' },
  { id: 38, name: 'Dark Orange',    r: 167, g: 85,  b: 12, hex: '#A7550C' },
  { id: 40, name: 'Trans Clear',    r: 252, g: 252, b: 252, hex: '#FCFCFC' },
  { id: 41, name: 'Trans Red',      r: 205, g: 84,  b: 75, hex: '#CD544B' },
  { id: 42, name: 'Trans Neon Green',r: 192, g: 255, b: 0, hex: '#C0FF00' },
  { id: 43, name: 'Trans Light Blue',r: 174, g: 233, b: 239, hex: '#AEE9EF' },
  { id: 44, name: 'Trans Neon Orange',r:255, g: 118, b: 0, hex: '#FF7600' },
  { id: 45, name: 'Trans Pink',     r: 252, g: 151, b: 172, hex: '#FC97AC' },
  { id: 46, name: 'Trans Yellow',   r: 245, g: 205, b: 47, hex: '#F5CD2F' },
  { id: 47, name: 'Trans White',    r: 255, g: 255, b: 240, hex: '#FFFFF0' },
  { id: 70, name: 'Reddish Brown',  r: 105, g: 64,  b: 40, hex: '#694028' },
  { id: 71, name: 'Stone Grey',     r: 163, g: 162, b: 165, hex: '#A3A2A5' },
  { id: 72, name: 'Dark Stone Grey',r: 99,  g: 95,  b: 97, hex: '#636361' },
  { id: 73, name: 'Medium Blue',    r: 115, g: 150, b: 200, hex: '#7396C8' },
  { id: 74, name: 'Medium Green',   r: 122, g: 165, b: 126, hex: '#7AA57E' },
];

// Transparent colour IDs in the LDraw standard palette (Trans-* entries)
const TRANS_IDS: ReadonlySet<number> = new Set([40, 41, 42, 43, 44, 45, 46, 47]);

/** Set of IDs for the opaque-only subset of LEGO_COLORS (trans-* excluded). */
export const OPAQUE_COLOR_IDS: ReadonlySet<number> = new Set(
  LEGO_COLORS.filter(c => !TRANS_IDS.has(c.id)).map(c => c.id),
);

export function getColor(id: number): LegoColor {
  return LEGO_COLORS.find(c => c.id === id) ?? LEGO_COLORS[0];
}
