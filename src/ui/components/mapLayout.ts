import type { ObservedSettlement, PlaceBelief } from '../../engine/types.ts';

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

export interface MapClanInput {
  id: string;
  name: string;
  placeId: string;
}

export interface MapClanLayout {
  id: string;
  placeId: string;
  label: string;
  box: Box;
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
}

export interface MapLayout {
  viewBox: { x: number; y: number; w: number; h: number };
  /** SVG units per CSS pixel. */
  k: number;
  nodeR: number;
  glyph: number;
  fontPx: number;
  clanFontPx: number;
  campFontPx: number;
  nodes: MapNodeLayout[];
  clans: MapClanLayout[];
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

type LabelCand = { box: Box; x: number; y: number; anchor: 'start' | 'middle' | 'end' };

function sideCandidates(
  p: { x: number; y: number },
  w: number,
  h: number,
  gapL: number,
  k: number,
): LabelCand[] {
  return [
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
}

function labelCandidates(
  p: { x: number; y: number },
  w: number,
  h: number,
  gapL: number,
  k: number,
): LabelCand[] {
  const step = h * 1.15;
  return [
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
    ...sideCandidates(p, w, h, gapL, k),
    {
      box: { x: p.x - w / 2, y: p.y + gapL + step, w, h },
      x: p.x,
      y: p.y + gapL + step + h * 0.8,
      anchor: 'middle',
    },
    {
      box: { x: p.x - w / 2, y: p.y - gapL - h - step, w, h },
      x: p.x,
      y: p.y - gapL - step - h * 0.2,
      anchor: 'middle',
    },
  ];
}

function clanCandidates(
  p: { x: number; y: number },
  w: number,
  h: number,
  gapL: number,
  k: number,
): LabelCand[] {
  const out: LabelCand[] = [];
  for (let row = 0; row < 4; row++) {
    const dy = row * h * 1.05;
    out.push(
      {
        box: { x: p.x - w / 2, y: p.y + gapL + dy, w, h },
        x: p.x,
        y: p.y + gapL + dy + h * 0.8,
        anchor: 'middle',
      },
      {
        box: { x: p.x - w / 2, y: p.y - gapL - h - dy, w, h },
        x: p.x,
        y: p.y - gapL - dy - h * 0.2,
        anchor: 'middle',
      },
    );
  }
  out.push(...sideCandidates(p, w, h, gapL, k));
  for (let row = 1; row < 4; row++) {
    const dy = row * h * 1.05;
    out.push(
      {
        box: { x: p.x, y: p.y + gapL + dy, w, h },
        x: p.x,
        y: p.y + gapL + dy + h * 0.8,
        anchor: 'start',
      },
      {
        box: { x: p.x - w, y: p.y + gapL + dy, w, h },
        x: p.x,
        y: p.y + gapL + dy + h * 0.8,
        anchor: 'end',
      },
      {
        box: { x: p.x, y: p.y - gapL - h - dy, w, h },
        x: p.x,
        y: p.y - gapL - dy - h * 0.2,
        anchor: 'start',
      },
      {
        box: { x: p.x - w, y: p.y - gapL - h - dy, w, h },
        x: p.x,
        y: p.y - gapL - dy - h * 0.2,
        anchor: 'end',
      },
    );
  }
  return out;
}

function layoutOnce(
  ids: string[],
  believed: Record<string, PlaceBelief | undefined>,
  here: string,
  clansInput: MapClanInput[],
  k: number,
  fontPx: number,
  clanFontPx: number,
  nodeBaseR: number,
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
  const nodeR = nodeBaseR * k;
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
      shorten(fullName, 14),
      shorten(fullName, 10),
      shorten(fullName, 7),
      shorten(fullName, 5),
    ];
    const mk = (label: string) =>
      labelCandidates(p, label.length * fs * CHAR_W + 6 * k, h, nodeR + gap, k);
    let chosen: { label: string; c: LabelCand } | null = null;
    for (const label of names) {
      const c = mk(label).find((cand) => free(cand.box, i));
      if (c) {
        chosen = { label, c };
        break;
      }
    }
    if (!chosen) {
      conflicts = true;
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

  // Clan labels share the same collision box pool so they never cover place labels or each other.
  const fsClan = clanFontPx * k;
  const clanH = fsClan * 1.25;
  const sortedClans = [...clansInput].sort(
    (a, b) => a.placeId.localeCompare(b.placeId) || a.id.localeCompare(b.id),
  );
  const clans: MapClanLayout[] = [];
  for (const c of sortedClans) {
    const idx = pts.findIndex((p) => p.id === c.placeId);
    if (idx < 0) continue;
    const p = pts[idx]!;
    const labels = [
      `⚑ ${c.name}`,
      `⚑ ${shorten(c.name, 99)}`,
      `⚑ ${shorten(c.name, 10)}`,
      `⚑ ${shorten(c.name, 6)}`,
    ];
    let chosen: { label: string; cand: LabelCand } | null = null;
    for (const label of labels) {
      const w = label.length * fsClan * 0.62 + 6 * k;
      const cand = clanCandidates(p, w, clanH, nodeR + gap, k).find((x) => free(x.box, idx));
      if (cand) {
        chosen = { label, cand };
        break;
      }
    }
    if (!chosen) {
      conflicts = true;
      const label = labels[labels.length - 1]!;
      const w = label.length * fsClan * 0.62 + 6 * k;
      chosen = { label, cand: clanCandidates(p, w, clanH, nodeR + gap, k)[0]! };
    }
    placed.push(chosen.cand.box);
    clans.push({
      id: c.id,
      placeId: c.placeId,
      label: chosen.label,
      box: chosen.cand.box,
      x: chosen.cand.x,
      y: chosen.cand.y,
      anchor: chosen.cand.anchor,
    });
  }

  return { nodes, clans, nodeR, conflicts };
}

/**
 * Pure layout for the Map of reports: fits the viewBox to the known places, sizes
 * nodes/labels in CSS pixels (converted to SVG units), and places labels and clan
 * marks so none overlap each other, other nodes, or the Camp tag.
 */
export function computeMapLayout(
  believed: Record<string, PlaceBelief | undefined>,
  here: string,
  size: MapSize = DEFAULT_MAP_SIZE,
  clansInput: MapClanInput[] = [],
): MapLayout {
  const ids = Object.keys(believed)
    .filter((id) => believed[id] !== undefined)
    .sort((a, b) => a.localeCompare(b));
  const W = Math.max(120, size.width);
  const H = Math.max(120, size.height);
  const decorations = W >= 600;
  const densePhone = W < 600 && ids.length > 6;
  const fontTiers = W >= 600 ? [16, 14, 13] : densePhone ? [13, 12, 11] : [14, 13, 12];
  const nodeBaseR = densePhone ? 15 : 20;
  const minUnits = 300; // never zoom in tighter than this many units across
  const margin = W < 600 ? 40 : 56; // CSS px left around the outermost nodes for labels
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
  let clanFontPx = Math.min(densePhone ? 11 : 12, fontPx);
  let result = layoutOnce(
    ids,
    believed,
    here,
    clansInput,
    k,
    fontPx,
    clanFontPx,
    nodeBaseR,
    viewBox,
    top * k,
  );
  for (const tier of fontTiers.slice(1)) {
    if (!result.conflicts) break;
    fontPx = tier;
    clanFontPx = Math.min(densePhone ? 10 : 12, fontPx);
    result = layoutOnce(
      ids,
      believed,
      here,
      clansInput,
      k,
      fontPx,
      clanFontPx,
      nodeBaseR,
      viewBox,
      top * k,
    );
  }
  return {
    viewBox,
    k,
    nodeR: result.nodeR,
    glyph: (densePhone ? 18 : 22) * k,
    fontPx,
    clanFontPx,
    campFontPx: 12,
    nodes: result.nodes,
    clans: result.clans,
    decorations,
  };
}

export interface SettlementTerritory {
  /** Radius of the directly seen settlement border (rough sight). */
  seenR: number;
  /** Radius of the outer reported far-fields border, when reported. */
  reportedR: number | null;
}

/** Radii for held land around the settlement: seen core vs. reported far fields (#550). */
export function settlementTerritoryRadii(
  nodeR: number,
  k: number,
  observedSettlement?: ObservedSettlement,
  reportedFields?: number,
): SettlementTerritory | null {
  if (!observedSettlement) return null;
  const seenGrowth =
    observedSettlement.nearFields.band * 4 + observedSettlement.completed.length * 5;
  const seenR = nodeR + (14 + seenGrowth) * k;
  const reportedR =
    reportedFields !== undefined
      ? Math.max(
          seenR + 8 * k,
          nodeR + (22 + Math.min(48, Math.round(Math.sqrt(Math.max(0, reportedFields)) * 4.5))) * k,
        )
      : null;
  return { seenR, reportedR };
}
