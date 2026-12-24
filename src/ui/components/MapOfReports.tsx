import { useEffect, useMemo, useRef, useState } from 'react';
import { ROUTES } from '../../content/index.ts';
import { turnLabel } from '../../engine/index.ts';
import type {
  AwayParty,
  Character,
  GameState,
  ObservedSettlement,
  PlaceBelief,
  PlaceKind,
  Settlement,
} from '../../engine/types.ts';
import { type ClanMark, clanAge } from '../clanView.ts';
import type { IconName } from '../icons.generated.ts';
import { useElementSize } from '../useElementSize.ts';
import { Icon, SceneIcon } from './Icon.tsx';
import {
  computeMapLayout,
  DEFAULT_MAP_SIZE,
  PLACE_COORDS,
  settlementTerritoryRadii,
} from './mapLayout.ts';
import './MapOfReports.css';

export { PLACE_COORDS };

const KIND_DESCRIPTIONS: Record<PlaceKind, string> = {
  spring: 'Natural freshwater spring and reed thickets',
  'lake-shore': 'Inland lake shores and shallow waters',
  'river-ford': 'Shallow gravelled river crossing',
  'steppe-edge': 'Open flint plain and arid grasslands',
  'forest-ridge': 'Limestone hills of oak and terebinth',
  valley: 'Sunken rift valley and protected gorges',
  'coastal-plain': 'Rolling dunes and coastal marshes',
  'hill-country': 'Terraced slopes and rocky crags',
};

export function placeGlyph(kind: PlaceKind): IconName {
  switch (kind) {
    case 'forest-ridge':
      return 'pine-tree';
    case 'hill-country':
      return 'hills';
    case 'spring':
      return 'sprout';
    case 'steppe-edge':
    case 'coastal-plain':
      return 'deer';
    case 'lake-shore':
      return 'fishing';
    default:
      return 'fog';
  }
}

export function describeGame(score: number): string {
  if (score >= 65) return 'plenty of game';
  if (score >= 40) return 'moderate game';
  return 'scarce game';
}

export function describeWater(score: number): string {
  if (score >= 70) return 'fresh springs';
  if (score >= 40) return 'running water';
  return 'dry creek';
}

export function describeShelter(score: number): string {
  if (score >= 60) return 'caves and overhangs';
  if (score >= 40) return 'scattered cover';
  return 'exposed ground';
}

export function describeDanger(score: number): string {
  if (score >= 45) return 'tracks of hostile bands';
  if (score >= 25) return 'wary beasts';
  return 'quiet lands';
}

export function formatAttribution(
  belief: PlaceBelief,
  characters: Character[],
  era: GameState['era'] = 'tribal',
  settlement?: Pick<Settlement, 'sinceTurn'> & { placeId?: string },
): string {
  const turn = belief.reportedTurn ?? belief.turn ?? 0;
  const date = turnLabel({
    era,
    turn,
    settlement: settlement
      ? { sinceTurn: settlement.sinceTurn, placeId: settlement.placeId ?? '' }
      : undefined,
  });
  if (!belief.reportedBy) {
    if (turn === 0) {
      return 'Known from ancestral memory';
    }
    return `Observed upon arrival, ${date}`;
  }
  const reporter = characters.find((c) => c.id === belief.reportedBy)?.name ?? belief.reportedBy;
  return `Reported by ${reporter}, ${date}`;
}

export interface MapOfReportsProps {
  believed: Record<string, PlaceBelief | undefined>;
  here: string;
  characters: Character[];
  turn: number;
  era?: GameState['era'];
  /** Calendar-only settling turn (never exact resource/field truth). */
  settlement?: Pick<Settlement, 'sinceTurn'> & { placeId?: string };
  /** Rough sight of the settlement from observe(state) (#550). */
  observedSettlement?: ObservedSettlement;
  /** Steward-reported far fields (believed only, never truth) (#550). */
  reportedFields?: number;
  /** Met clans with a believed place (see `metClanMarks`). */
  clans?: ClanMark[];
  /** Place ids the band has visited, in visit order; drawn as the band's trail. */
  trail?: string[];
  /** A season replay: the band marker moves along the path from one fraction to another. */
  band?: BandMove | null;
  /** Parties the chief saw leave (observe().away); those with a target are drawn on the route. */
  away?: AwayParty[];
  /** Active personal journey, if the chief is away from home (#551). */
  journey?: GameState['journey'];
}

/** The band's move over a season turn: `from` to `to`, `f0` to `f1` of the way along. */
export interface BandMove {
  from: string;
  to: string;
  f0: number;
  f1: number;
}

const nodeRMarker = (r: number) => r * 0.6;

const lerpPlace = (m: BandMove, f: number) => {
  const a = PLACE_COORDS[m.from] ?? { x: 500, y: 310 };
  const b = PLACE_COORDS[m.to] ?? a;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
};

/** The marker glides along the path (CSS transition); under reduced motion it just stands at the end. */
function BandMarker({ move, r }: { move: BandMove; r: number }) {
  const reduce = useMemo(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false,
    [],
  );
  const [arrived, setArrived] = useState(reduce);
  useEffect(() => {
    if (reduce) return;
    const id = requestAnimationFrame(() => setArrived(true));
    return () => cancelAnimationFrame(id);
  }, [reduce]);
  const p = lerpPlace(move, arrived ? move.f1 : move.f0);
  return (
    <circle
      className="band-marker"
      data-arrived={arrived ? 'true' : 'false'}
      cx={0}
      cy={0}
      r={r}
      style={{ transform: `translate(${p.x}px, ${p.y}px)` }}
    />
  );
}

export function MapOfReports({
  believed,
  here,
  characters,
  turn,
  era,
  settlement,
  observedSettlement,
  reportedFields,
  clans,
  trail = [],
  band = null,
  away = [],
  journey,
}: MapOfReportsProps) {
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(wrapRef, DEFAULT_MAP_SIZE);

  const layout = useMemo(
    () => computeMapLayout(believed, here, size, clans ?? []),
    [believed, here, size, clans],
  );
  const { viewBox: vb, k } = layout;
  const territory = useMemo(
    () =>
      era === 'chiefdom'
        ? settlementTerritoryRadii(layout.nodeR, k, observedSettlement, reportedFields)
        : null,
    [era, layout.nodeR, k, observedSettlement, reportedFields],
  );
  const hereCoords = PLACE_COORDS[here];

  // Compute connecting routes and outgoing stubs
  const { routes, stubs } = useMemo(() => {
    const sortedRoutes = [...ROUTES].sort((a, b) => a.id.localeCompare(b.id));
    const fullRoutes: { id: string; x1: number; y1: number; x2: number; y2: number }[] = [];
    const dashedStubs: { id: string; x1: number; y1: number; x2: number; y2: number }[] = [];

    for (const r of sortedRoutes) {
      const p1 = PLACE_COORDS[r.from];
      const p2 = PLACE_COORDS[r.to];
      if (!p1 || !p2) continue;

      const isFromKnown = believed[r.from] !== undefined;
      const isToKnown = believed[r.to] !== undefined;

      if (isFromKnown && isToKnown) {
        if (r.from < r.to) {
          fullRoutes.push({
            id: `route-${r.from}-${r.to}`,
            x1: p1.x,
            y1: p1.y,
            x2: p2.x,
            y2: p2.y,
          });
        }
      } else if (isFromKnown && !isToKnown) {
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const dist = Math.hypot(dx, dy) || 1;
        const nodeR = layout.nodeR + 4 * k;
        const stubLen = 30 * k;
        dashedStubs.push({
          id: `stub-${r.from}-${r.to}`,
          x1: p1.x + (dx / dist) * nodeR,
          y1: p1.y + (dy / dist) * nodeR,
          x2: p1.x + (dx / dist) * (nodeR + stubLen),
          y2: p1.y + (dy / dist) * (nodeR + stubLen),
        });
      }
    }

    return { routes: fullRoutes, stubs: dashedStubs };
  }, [believed, layout.nodeR, k]);

  // The band's trail: a point per stay, in visit order, through PLACE_COORDS.
  const trailPoints = useMemo(
    () =>
      trail
        .map((id, i) => {
          const c = PLACE_COORDS[id];
          return c ? { key: `${id}-${i}`, x: c.x, y: c.y } : null;
        })
        .filter((p): p is { key: string; x: number; y: number } => p !== null),
    [trail],
  );
  const stayMarks = useMemo(() => {
    const seen = new Map<string, number>();
    return trailPoints.map((p) => {
      const id = p.key.slice(0, p.key.lastIndexOf('-'));
      const n = seen.get(id) ?? 0;
      seen.set(id, n + 1);
      // First stay at upper-right of the rim; later stays step clockwise.
      const a = -Math.PI / 4 + n * (Math.PI / 4);
      return {
        key: p.key,
        x: p.x + Math.cos(a) * layout.nodeR,
        y: p.y + Math.sin(a) * layout.nodeR,
      };
    });
  }, [trailPoints, layout.nodeR]);
  const trailPath = trailPoints.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

  const selectedBelief = selectedPlaceId ? believed[selectedPlaceId] : undefined;
  const selectedIsSeen =
    selectedPlaceId !== null &&
    (selectedPlaceId === here || believed[selectedPlaceId]?.seenTurn !== undefined);

  return (
    <div className="map-of-reports" ref={wrapRef}>
      <svg
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Map of reported places"
        className="map-svg"
      >
        <defs>
          <linearGradient id="parchment" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--paper)" />
            <stop offset="100%" stopColor="var(--bg)" />
          </linearGradient>
          <radialGradient id="faded-edge" cx="50%" cy="50%" r="50%">
            <stop offset="70%" stopColor="var(--paper)" stopOpacity="1" />
            <stop offset="100%" stopColor="var(--paper-edge)" stopOpacity="0.4" />
          </radialGradient>
        </defs>

        {/* Paper / Parchment chart backdrop */}
        <rect x={vb.x} y={vb.y} width={vb.w} height={vb.h} fill="url(#parchment)" />
        <rect
          x={vb.x + 8 * k}
          y={vb.y + 8 * k}
          width={vb.w - 16 * k}
          height={vb.h - 16 * k}
          fill="none"
          stroke="var(--paper-edge)"
          strokeWidth={1.5 * k}
          strokeDasharray={`${8 * k} ${4 * k}`}
        />

        {layout.decorations && (
          <>
            <g className="map-legend" opacity="0.6">
              <text
                x={vb.x + 20 * k}
                y={vb.y + 26 * k}
                className="map-title"
                style={{ fontSize: 16 * k }}
              >
                Chart of Reports & Rumours
              </text>
              <text
                x={vb.x + 20 * k}
                y={vb.y + 42 * k}
                className="map-subtitle"
                style={{ fontSize: 11 * k }}
              >
                The Levant as spoken in council
              </text>
              <text
                x={vb.x + 20 * k}
                y={vb.y + 58 * k}
                className="map-subtitle map-key"
                style={{ fontSize: 11 * k }}
              >
                ● Seen with your own eyes &#160;&#160; ◌ Reported
              </text>
              {territory && (
                <text
                  x={vb.x + 20 * k}
                  y={vb.y + 72 * k}
                  className="map-subtitle map-key"
                  style={{ fontSize: 10.5 * k }}
                >
                  ▬ Held land (seen) &#160;&#160; ┄ Far fields (reported)
                </text>
              )}
              {journey && (
                <text
                  x={vb.x + 20 * k}
                  y={vb.y + (territory ? 86 : 74) * k}
                  className="map-subtitle"
                  style={{ fontSize: 11 * k }}
                >
                  Away on journey · Regent:{' '}
                  {characters.find((c) => c.id === journey.regentId)?.name ?? 'Regent'} · Home via
                  scribe
                </text>
              )}
            </g>
            <g
              className="compass-rose"
              transform={`translate(${vb.x + vb.w - 40 * k}, ${vb.y + 34 * k}) scale(${k})`}
              opacity="0.65"
            >
              <circle r={14} fill="none" stroke="var(--paper-edge)" strokeWidth="1" />
              <line x1={0} y1={-12} x2={0} y2={12} stroke="var(--ink)" strokeWidth="1.5" />
              <line x1={-12} y1={0} x2={12} y2={0} stroke="var(--paper-edge)" strokeWidth="1" />
              <text x={0} y={-17} textAnchor="middle" className="compass-n">
                N
              </text>
            </g>
          </>
        )}

        {/* Stubs into unknown space */}
        <g className="route-stubs">
          {stubs.map((s) => (
            <line
              key={s.id}
              x1={s.x1}
              y1={s.y1}
              x2={s.x2}
              y2={s.y2}
              className="place-route stub"
              style={{ strokeWidth: 1.5 * k, strokeDasharray: `${3 * k} ${3 * k}` }}
            />
          ))}
        </g>

        {/* Routes between known places */}
        <g className="routes">
          {routes.map((r) => (
            <line
              key={r.id}
              x1={r.x1}
              y1={r.y1}
              x2={r.x2}
              y2={r.y2}
              className="place-route"
              style={{ strokeWidth: 2 * k, strokeDasharray: `${4 * k} ${4 * k}` }}
            />
          ))}
        </g>

        {/* The band's trail over the years */}
        {trailPoints.length > 0 && (
          <g className="trail">
            {trailPoints.length > 1 && (
              <path className="map-trail" d={trailPath} style={{ strokeWidth: 2.5 * k }} />
            )}
          </g>
        )}

        {away.map((p) => {
          const a = PLACE_COORDS[here];
          const b = p.toPlaceId ? PLACE_COORDS[p.toPlaceId] : undefined;
          if (!a || !b) return null;
          const who = characters.find((c) => c.id === p.leaderId)?.name ?? 'An advisor';
          return (
            <g
              key={`away-${p.kind}-${p.leaderId}-${p.toPlaceId}`}
              className="away-marker"
              transform={`translate(${a.x + (b.x - a.x) * 0.45}, ${a.y + (b.y - a.y) * 0.45})`}
            >
              <title>{`${who}'s scouts are on the way to ${believed[p.toPlaceId ?? '']?.name ?? 'a place'}`}</title>
              <circle r={nodeRMarker(layout.nodeR) * 0.7} className="away-dot" />
            </g>
          );
        })}
        {band && <BandMarker move={band} r={nodeRMarker(layout.nodeR)} />}
        {journey &&
          (() => {
            const jPlaceId =
              journey.target.kind === 'place'
                ? journey.target.placeId
                : journey.revealedClan?.placeId;
            const jp = jPlaceId ? PLACE_COORDS[jPlaceId] : undefined;
            if (!jp) return null;
            return (
              <g
                className="journey-marker"
                data-testid="map-journey-marker"
                transform={`translate(${jp.x}, ${jp.y})`}
              >
                <circle
                  r={layout.nodeR + 6 * k}
                  fill="none"
                  stroke="var(--ink)"
                  strokeWidth={2 * k}
                  strokeDasharray={`${4 * k} ${3 * k}`}
                />
              </g>
            );
          })()}

        {/* Held land and spreading borders around the settlement (#550) */}
        {territory && hereCoords && (
          <g className="settlement-borders" pointerEvents="none">
            {territory.reportedR !== null && (
              <circle
                cx={hereCoords.x}
                cy={hereCoords.y}
                r={territory.reportedR}
                className="settlement-territory is-reported"
                style={{ strokeWidth: 2 * k, strokeDasharray: `${5 * k} ${4 * k}` }}
              >
                <title>Far fields and outlying land (reported)</title>
              </circle>
            )}
            <circle
              cx={hereCoords.x}
              cy={hereCoords.y}
              r={territory.seenR}
              className="settlement-territory is-seen"
              style={{ strokeWidth: 2.2 * k }}
            >
              <title>
                {`Held land around the settlement (${observedSettlement?.nearFields.words ?? 'seen'})`}
              </title>
            </circle>
          </g>
        )}

        {/* Known places */}
        <g className="places">
          {layout.nodes.map((n) => {
            const id = n.id;
            const belief = believed[id]!;
            const isHere = id === here;
            const isSelected = id === selectedPlaceId;
            const isSeen = isHere || belief.seenTurn !== undefined;
            const cb = n.campBox;

            return (
              // biome-ignore lint/a11y/useSemanticElements: SVG group acting as a button inside the map
              <g
                key={id}
                className={`place-node ${isSeen ? 'is-seen' : 'is-reported'} ${isHere ? 'is-here' : ''} ${isSelected ? 'is-selected' : ''}`}
                role="button"
                tabIndex={0}
                aria-label={belief.name}
                onClick={() => setSelectedPlaceId(id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedPlaceId(id);
                  }
                }}
              >
                {/* Generous touch hit area */}
                <circle cx={n.x} cy={n.y} r={Math.max(70, 28 * k)} className="node-hit-area" />
                <circle
                  cx={n.x}
                  cy={n.y}
                  r={layout.nodeR}
                  className="node-circle"
                  style={{ strokeWidth: 2.5 * k }}
                />
                <SceneIcon
                  name={placeGlyph(belief.kind)}
                  x={n.x}
                  y={n.y}
                  size={layout.glyph}
                  className="node-glyph"
                />
                <text
                  x={n.labelX}
                  y={n.labelY}
                  textAnchor={n.anchor}
                  className="place-label"
                  style={{ fontSize: layout.fontPx * k, strokeWidth: 3 * k }}
                >
                  {n.label}
                  {n.label !== belief.name && <title>{belief.name}</title>}
                </text>

                {layout.clans
                  .filter((cl) => cl.placeId === id)
                  .map((cl) => {
                    const c = (clans ?? []).find((x) => x.id === cl.id);
                    if (!c) return null;
                    return (
                      <g
                        key={c.id}
                        className={`clan-mark clan-age-${clanAge(turn, c.lastHeard)}`}
                        data-testid={`clan-mark-${c.id}`}
                      >
                        <text
                          x={cl.x}
                          y={cl.y}
                          textAnchor={cl.anchor}
                          className="clan-mark-text"
                          style={{ fontSize: layout.clanFontPx * k, strokeWidth: 3 * k }}
                        >
                          {cl.label}
                        </text>
                      </g>
                    );
                  })}

                {isHere && cb && (
                  <g className="camp-marker" transform={`translate(${cb.x}, ${cb.y})`}>
                    <rect
                      x={0}
                      y={0}
                      width={cb.w}
                      height={cb.h}
                      rx={5 * k}
                      className="camp-badge"
                    />
                    <SceneIcon
                      name="campfire"
                      x={cb.h * 0.7}
                      y={cb.h / 2}
                      size={cb.h * 0.7}
                      className="camp-icon"
                    />
                    <text
                      x={cb.w * 0.62}
                      y={cb.h / 2 + layout.campFontPx * k * 0.35}
                      textAnchor="middle"
                      className="camp-text"
                      style={{ fontSize: layout.campFontPx * k }}
                    >
                      Camp
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </g>

        {/* Stay marks: painted over the opaque node circles, on each node's rim,
            one per stay (repeat stays step around the rim). */}
        {trailPoints.length > 0 && (
          <g className="trail-marks" pointerEvents="none">
            {stayMarks.map((m) => (
              <circle
                key={m.key}
                className="map-trail-mark"
                cx={m.x}
                cy={m.y}
                r={4 * k}
                style={{ strokeWidth: 1.2 * k }}
              />
            ))}
          </g>
        )}
      </svg>

      {/* Report card inspector */}
      {selectedBelief && (
        <aside className="report-card paper" data-testid="place-report-card">
          <div className="report-card-header">
            <div className="report-card-title">
              <h3>{selectedBelief.name}</h3>
              <span className="muted small">{KIND_DESCRIPTIONS[selectedBelief.kind]}</span>
            </div>
            <button
              type="button"
              className="ghost small close-button"
              onClick={() => setSelectedPlaceId(null)}
              aria-label="Close report"
            >
              ×
            </button>
          </div>
          <ul className="report-traits">
            <li>
              <Icon name="meat" size={16} />
              <span>{describeGame(selectedBelief.traits.game)}</span>
            </li>
            <li>
              <Icon name="sprout" size={16} />
              <span>{describeWater(selectedBelief.traits.water)}</span>
            </li>
            <li>
              <Icon name="palisade" size={16} />
              <span>{describeShelter(selectedBelief.traits.shelter)}</span>
            </li>
            <li>
              <Icon name="skull-crossed-bones" size={16} />
              <span>{describeDanger(selectedBelief.traits.danger)}</span>
            </li>
          </ul>
          <div className={`report-source ${selectedIsSeen ? 'is-seen' : 'is-reported'}`}>
            {selectedIsSeen ? 'Seen with your own eyes' : 'Reported, not seen'}
          </div>
          <div className="report-attribution muted small">
            {formatAttribution(selectedBelief, characters, era, settlement)}
          </div>
        </aside>
      )}
    </div>
  );
}
