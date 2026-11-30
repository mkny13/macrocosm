import { useMemo, useState } from 'react';
import { ROUTES } from '../../content/index.ts';
import { SEASONS, seasonOf, yearOf } from '../../engine/index.ts';
import type { Character, PlaceBelief, PlaceKind } from '../../engine/types.ts';
import type { IconName } from '../icons.generated.ts';
import { Icon, SceneIcon } from './Icon.tsx';
import './MapOfReports.css';

const W = 1000;
const H = 620;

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

export function formatAttribution(belief: PlaceBelief, characters: Character[]): string {
  const turn = belief.reportedTurn ?? belief.turn ?? 0;
  if (!belief.reportedBy) {
    if (turn === 0) {
      return 'Known from ancestral memory';
    }
    const season = SEASONS[seasonOf(turn)] ?? 'spring';
    const seasonCap = season.charAt(0).toUpperCase() + season.slice(1);
    const year = yearOf(turn);
    return `Observed upon arrival, ${seasonCap} of year ${year}`;
  }
  const reporter = characters.find((c) => c.id === belief.reportedBy)?.name ?? belief.reportedBy;
  const season = SEASONS[seasonOf(turn)] ?? 'spring';
  const seasonCap = season.charAt(0).toUpperCase() + season.slice(1);
  const year = yearOf(turn);
  return `Reported by ${reporter}, ${seasonCap} of year ${year}`;
}

export interface MapOfReportsProps {
  believed: Record<string, PlaceBelief | undefined>;
  here: string;
  characters: Character[];
  turn: number;
}

export function MapOfReports({ believed, here, characters }: MapOfReportsProps) {
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);

  // Deterministically sort known places by id
  const knownPlaceIds = useMemo(() => {
    return Object.keys(believed)
      .filter((id) => believed[id] !== undefined)
      .sort((a, b) => a.localeCompare(b));
  }, [believed]);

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
        const nodeR = 40;
        const stubLen = 42;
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
  }, [believed]);

  const selectedBelief = selectedPlaceId ? believed[selectedPlaceId] : undefined;

  return (
    <div className="map-of-reports">
      <svg
        viewBox={`0 0 ${W} ${H}`}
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
        <rect width={W} height={H} fill="url(#parchment)" />
        <rect
          x={16}
          y={16}
          width={W - 32}
          height={H - 32}
          fill="none"
          stroke="var(--paper-edge)"
          strokeWidth="1.5"
          strokeDasharray="8 4"
        />

        {/* Subtle decorative title and compass rose */}
        <g className="map-legend" opacity="0.6">
          <text x={36} y={48} className="map-title">
            Chart of Reports & Rumours
          </text>
          <text x={36} y={64} className="map-subtitle">
            The Levant as spoken in council
          </text>
        </g>

        {/* Compass indicator */}
        <g className="compass-rose" transform="translate(930, 60)" opacity="0.65">
          <circle r={22} fill="none" stroke="var(--paper-edge)" strokeWidth="1" />
          <line x1={0} y1={-20} x2={0} y2={20} stroke="var(--ink)" strokeWidth="1.5" />
          <line x1={-20} y1={0} x2={20} y2={0} stroke="var(--paper-edge)" strokeWidth="1" />
          <text x={0} y={-24} textAnchor="middle" className="compass-n">
            N
          </text>
        </g>

        {/* Stubs into unknown space */}
        <g className="route-stubs">
          {stubs.map((s) => (
            <line key={s.id} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} className="place-route stub" />
          ))}
        </g>

        {/* Routes between known places */}
        <g className="routes">
          {routes.map((r) => (
            <line key={r.id} x1={r.x1} y1={r.y1} x2={r.x2} y2={r.y2} className="place-route" />
          ))}
        </g>

        {/* Known places */}
        <g className="places">
          {knownPlaceIds.map((id) => {
            const belief = believed[id]!;
            const coords = PLACE_COORDS[id] ?? { x: 500, y: 310 };
            const isHere = id === here;
            const isSelected = id === selectedPlaceId;

            return (
              // biome-ignore lint/a11y/useSemanticElements: SVG group acting as a button inside the map
              <g
                key={id}
                className={`place-node ${isHere ? 'is-here' : ''} ${isSelected ? 'is-selected' : ''}`}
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
                {/* Generous touch hit area (>=44px on mobile) */}
                <circle cx={coords.x} cy={coords.y} r={72} className="node-hit-area" />
                <circle cx={coords.x} cy={coords.y} r={38} className="node-circle" />
                <SceneIcon
                  name={placeGlyph(belief.kind)}
                  x={coords.x}
                  y={coords.y}
                  size={32}
                  className="node-glyph"
                />
                <text x={coords.x} y={coords.y + 64} textAnchor="middle" className="place-label">
                  {belief.name}
                </text>

                {isHere && (
                  <g
                    className="camp-marker"
                    transform={`translate(${coords.x - 42}, ${coords.y - 74})`}
                  >
                    <rect x={0} y={0} width={84} height={28} rx={6} className="camp-badge" />
                    <SceneIcon name="campfire" x={18} y={14} size={18} className="camp-icon" />
                    <text x={52} y={19} textAnchor="middle" className="camp-text">
                      Camp
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </g>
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
          <div className="report-attribution muted small">
            {formatAttribution(selectedBelief, characters)}
          </div>
        </aside>
      )}
    </div>
  );
}
