import type { PlaceBelief } from '../../engine/types.ts';

/** Deterministic Levant visual coordinates for all 12 geographic places. */
export const PLACE_COORDS: Record<string, { x: number; y: number }> = {
  'coastal-dunes': { x: 180, y: 260 },
  'flint-hills': { x: 270, y: 390 },
  'oak-ridge': { x: 310, y: 160 },
  'cedar-pass': { x: 480, y: 90 },
  'cane-spring': { x: 450, y: 260 },
  'fertile-terrace': { x: 370, y: 360 },
  'shaded-gorge': { x: 360, y: 490 },
  'freshwater-sea': { x: 620, y: 180 },
  'basalt-valley': { x: 740, y: 120 },
  'long-river-ford': { x: 580, y: 320 },
  'salt-flats': { x: 550, y: 490 },
  'gazelle-steppe': { x: 810, y: 330 },
};

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapNodeLayout {
  id: string;
  x: number;
  y: number;
  /** Collision box of the node circle. */
  box: Box;
  /** Label as drawn (possibly shortened). */
  label: string;
  fullName: string;
  labelBox: Box;
  /** Text anchor point and alignment. */
  labelX: number;
  labelY: number;
  anchor: 'start' | 'middle' | 'end';
  campBox: Box | null;
}

export interface MapLayout {
  viewBox: { x: number; y: number; w: number; h: number };
  /** SVG units per CSS pixel. */
  k: number;
  nodeR: number;
  glyph: number;
  fontPx: number;
  campFontPx: number;
  nodes: MapNodeLayout[];
  /** Whether there is room for the decorative title and compass. */
  decorations: boolean;
}

export interface MapSize {
  width: number;
  height: number;
}

export const DEFAULT_MAP_SIZE: MapSize = { width: 412, height: 400 };

const CHAR_W = 0.58;

export function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function shorten(name: string, maxChars: number): string {
  const bare = name.replace(/^the\s+/i, '');
  if (bare.length <= maxChars) return bare;
  return `${bare.slice(0, Math.max(3, maxChars - 1)).trimEnd()}…`;
}

function layoutOnce(
  ids: string[],
  believed: Record<string, PlaceBelief | undefined>,
  here: string,
  k: number,
  fontPx: number,
  vb: { x: number; y: number; w: number; h: number },
  topReserve: number,
) {
  const inner: Box = {
    x: vb.x + 6 * k,
    y: vb.y + 6 * k + topReserve,
    w: vb.w - 12 * k,
    h: vb.h - 12 * k - topReserve,
  };
  const within = (b: Box) =>
    b.x >= inner.x &&
    b.y >= inner.y &&
    b.x + b.w <= inner.x + inner.w &&
    b.y + b.h <= inner.y + inner.h;
  const nodeR = 20 * k;
  const gap = 4 * k;
  const fs = fontPx * k;
  const campW = 58 * k;
  const campH = 22 * k;

  const pts = ids.map((id) => ({ id, ...(PLACE_COORDS[id] ?? { x: 500, y: 310 }) }));
  const nodeBoxes: Box[] = pts.map((p) => ({
    x: p.x - nodeR - gap / 2,
    y: p.y - nodeR - gap / 2,
    w: 2 * nodeR + gap,
    h: 2 * nodeR + gap,
  }));
  const placed: Box[] = [];
  let conflicts = false;

  const free = (b: Box, selfIdx: number) =>
    within(b) &&
    !nodeBoxes.some((n, i) => i !== selfIdx && intersects(b, n)) &&
    !placed.some((p) => intersects(b, p));

  // Camp badges first, so labels route around them.
  const campBoxes = new Map<string, Box>();
  pts.forEach((p, i) => {
    if (p.id !== here) return;
    const cands: Box[] = [
      { x: p.x - campW / 2, y: p.y - nodeR - gap - campH, w: campW, h: campH },
      { x: p.x - campW / 2, y: p.y + nodeR + gap, w: campW, h: campH },
      { x: p.x + nodeR + gap, y: p.y - campH / 2, w: campW, h: campH },
      { x: p.x - nodeR - gap - campW, y: p.y - campH / 2, w: campW, h: campH },
    ];
    const pick = cands.find((c) => free(c, i)) ?? cands[0]!;
    campBoxes.set(p.id, pick);
    placed.push(pick);
  });

  const nodes: MapNodeLayout[] = pts.map((p, i) => {
    const fullName = believed[p.id]?.name ?? p.id;
    const h = fs * 1.2;
    const names = [
      fullName,
      shorten(fullName, 99),
      shorten(fullName, 12),
      shorten(fullName, 8),
      shorten(fullName, 5),
    ];
    const mk = (label: string) => {
      const w = label.length * fs * CHAR_W + 4 * k;
      const gapL = nodeR + gap;
      const c: { box: Box; x: number; y: number; anchor: 'start' | 'middle' | 'end' }[] = [
        {
          box: { x: p.x - w / 2, y: p.y + gapL, w, h },
          x: p.x,
          y: p.y + gapL + h * 0.8,
          anchor: 'middle',
        },
        {
          box: { x: p.x - w / 2, y: p.y - gapL - h, w, h },
          x: p.x,
          y: p.y - gapL - h * 0.2,
          anchor: 'middle',
        },
        {
          box: { x: p.x + gapL, y: p.y - h / 2, w, h },
          x: p.x + gapL + 2 * k,
          y: p.y + h * 0.3,
          anchor: 'start',
        },
        {
          box: { x: p.x - gapL - w, y: p.y - h / 2, w, h },
          x: p.x - gapL - 2 * k,
          y: p.y + h * 0.3,
          anchor: 'end',
        },
        {
          box: { x: p.x + gapL, y: p.y + gapL, w, h },
          x: p.x + gapL + 2 * k,
          y: p.y + gapL + h * 0.8,
          anchor: 'start',
        },
        {
          box: { x: p.x - gapL - w, y: p.y + gapL, w, h },
          x: p.x - gapL - 2 * k,
          y: p.y + gapL + h * 0.8,
          anchor: 'end',
        },
        {
          box: { x: p.x + gapL, y: p.y - gapL - h, w, h },
          x: p.x + gapL + 2 * k,
          y: p.y - gapL - h * 0.2,
          anchor: 'start',
        },
        {
          box: { x: p.x - gapL - w, y: p.y - gapL - h, w, h },
          x: p.x - gapL - 2 * k,
          y: p.y - gapL - h * 0.2,
          anchor: 'end',
        },
      ];
      return c;
    };
    let chosen: { label: string; c: ReturnType<typeof mk>[number] } | null = null;
    for (const label of names) {
      const c = mk(label).find((cand) => free(cand.box, i));
      if (c) {
        chosen = { label, c };
        break;
      }
    }
    if (!chosen) {
      conflicts = true;
      // Nothing fits: take the shortest name in the first spot.
      const label = names[names.length - 1]!;
      chosen = { label, c: mk(label)[0]! };
    }
    placed.push(chosen.c.box);
    return {
      id: p.id,
      x: p.x,
      y: p.y,
      box: nodeBoxes[i]!,
      label: chosen.label,
      fullName,
      labelBox: chosen.c.box,
      labelX: chosen.c.x,
      labelY: chosen.c.y,
      anchor: chosen.c.anchor,
      campBox: campBoxes.get(p.id) ?? null,
    };
  });

  return { nodes, nodeR, conflicts };
}

/**
 * Pure layout for the Map of reports: fits the viewBox to the known places, sizes
 * nodes/labels in CSS pixels (converted to SVG units), and places labels so none
 * overlap each other, other nodes, or the Camp tag.
 */
export function computeMapLayout(
  believed: Record<string, PlaceBelief | undefined>,
  here: string,
  size: MapSize = DEFAULT_MAP_SIZE,
): MapLayout {
  const ids = Object.keys(believed)
    .filter((id) => believed[id] !== undefined)
    .sort((a, b) => a.localeCompare(b));
  const W = Math.max(120, size.width);
  const H = Math.max(120, size.height);
  const decorations = W >= 600;
  const fontTiers = W >= 600 ? [16, 14, 13] : [14, 13, 12];
  const minUnits = 300; // never zoom in tighter than this many units across
  const margin = 56 * 1; // CSS px left around the outermost nodes for labels
  const top = decorations ? 34 : 0;

  const pts = ids.map((id) => PLACE_COORDS[id] ?? { x: 500, y: 310 });
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = xs.length ? Math.min(...xs) : 450;
  const maxX = xs.length ? Math.max(...xs) : 450;
  const minY = ys.length ? Math.min(...ys) : 260;
  const maxY = ys.length ? Math.max(...ys) : 260;
  const k = Math.max(
    (maxX - minX) / Math.max(1, W - 2 * margin),
    (maxY - minY) / Math.max(1, H - 2 * margin - top),
    minUnits / W,
  );
  const vw = k * W;
  const vh = k * H;
  const viewBox = {
    x: (minX + maxX) / 2 - vw / 2,
    y: (minY + maxY) / 2 - vh / 2 + (top * k) / 2,
    w: vw,
    h: vh,
  };
  // Dense maps: step the label size down a notch if no clean spot exists.
  let fontPx = fontTiers[0]!;
  let result = layoutOnce(ids, believed, here, k, fontPx, viewBox, top * k);
  for (const tier of fontTiers.slice(1)) {
    if (!result.conflicts) break;
    fontPx = tier;
    result = layoutOnce(ids, believed, here, k, fontPx, viewBox, top * k);
  }
  return {
    viewBox,
    k,
    nodeR: result.nodeR,
    glyph: 22 * k,
    fontPx,
    campFontPx: 12,
    nodes: result.nodes,
    decorations,
  };
}
