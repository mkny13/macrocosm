import { useMemo } from 'react';
import {
  type Character,
  type GameState,
  RIVAL_NAME,
  SEASONS,
  seasonOf,
  yearOf,
} from '../../engine/index.ts';
import type { IconName } from '../icons.generated.ts';
import { Icon, SceneIcon } from './Icon.tsx';
import { portraitUri } from './Portrait.tsx';

// The scene seen from above. Everything drawn comes from what the leader BELIEVES
// (state.believed, state.world.believed), never truth: a lying Hunt Master shows you full stores.

const W = 1000;
const H = 620;
const CX = 500;
const CY = 370;

const SEASON_CLASS = ['spring', 'summer', 'autumn', 'winter'] as const;
const SEASON_ICON: IconName[] = ['sprout', 'sun', 'falling-leaf', 'snowflake-1'];

/** Tiny deterministic hash for stable scenery placement (UI only, not game logic). */
function scatter(seed: number, n: number): number[] {
  const out: number[] = [];
  let x = (seed ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < n; i++) {
    x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d) >>> 0;
    x = Math.imul(x ^ (x >>> 12), 0x297a2d39) >>> 0;
    out.push(((x ^ (x >>> 15)) >>> 0) / 4294967296);
  }
  return out;
}

const ring = (i: number, n: number, r: number, offset = 0) => {
  const a = offset + (i / Math.max(1, n)) * Math.PI * 2;
  return { x: CX + Math.cos(a) * r, y: CY + Math.sin(a) * r * 0.62 };
};

function rivalRumor(state: GameState): { label: string; size: number; recent: boolean } {
  const s = state.rivalStrength;
  const label = s < 12 ? 'few' : s < 22 ? 'growing' : s < 35 ? 'strong' : 'a horde';
  const recent = state.log.some((l) => l.kind === 'threat' && l.turn >= state.turn - 1);
  return { label, size: s < 12 ? 44 : s < 22 ? 58 : s < 35 ? 74 : 92, recent };
}

export function Scene({
  state,
  onSelect,
  selectedId,
}: {
  state: GameState;
  onSelect: (id: string) => void;
  selectedId: string | null;
}) {
  const b = state.believed;
  const season = seasonOf(state.turn);
  const council = state.characters.filter((c) => c.alive);
  const rnd = useMemo(() => scatter(state.seed, 80), [state.seed]);
  const tents = Math.min(24, Math.max(1, Math.ceil(b.population / 8)));
  const spears = Math.min(18, Math.ceil(b.warriors / 2));
  const stores = Math.min(12, Math.ceil(b.food / 30));
  const lore = Math.min(6, Math.ceil(b.knowledge / 20));
  const rival = rivalRumor(state);
  const palisade = state.flags.includes('palisade');

  const isTravelling = state.world.travel !== undefined;
  const travel = state.world.travel;

  const hereBelief = state.world.believed[state.world.here];
  const hereName = hereBelief?.name ?? 'our camp';

  const destBelief = travel ? state.world.believed[travel.to] : undefined;
  const destName = destBelief?.name ?? travel?.to ?? 'unknown lands';
  const seasonsLeft = travel?.seasonsLeft ?? 0;
  const seasonsLabel = seasonsLeft === 1 ? '1 season left' : `${seasonsLeft} seasons left`;

  return (
    <div
      className={`scene season-${SEASON_CLASS[season]}${isTravelling ? ' on-road' : ' in-camp'}`}
    >
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={isTravelling ? `On the road to ${destName}, ${seasonsLabel}` : 'Your camp'}
      >
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="sky-top" />
            <stop offset="1" className="sky-bottom" />
          </linearGradient>
          <radialGradient id="glow">
            <stop offset="0" className="glow-in" />
            <stop offset="1" className="glow-out" />
          </radialGradient>
          {council.map((c) => (
            <clipPath key={c.id} id={`clip-${c.id}`}>
              <circle r="30" />
            </clipPath>
          ))}
        </defs>

        {/* Oversized so the land and sky continue past the frame on any screen shape */}
        <rect x={-W} y={-H} width={W * 3} height={H * 3} className="ground" />
        <rect x={-W} y={-H} width={W * 3} height={H + 120} className="sky-fill" />
        <rect x={-W} y="0" width={W * 3} height="120" fill="url(#sky)" />
        {/* The northern ridge */}
        <path
          d={`M ${-W} 120 L -10 120 ${Array.from({ length: 11 }, (_, i) => {
            const x = i * 100 + 40;
            const peak = 30 + (rnd[i] ?? 0) * 55;
            return `L ${x - 50} ${118 - peak * 0.35} L ${x} ${118 - peak} `;
          }).join('')} L ${W * 2} 120 L ${W * 2} 121 L ${-W} 121 Z`}
          className="ridge"
        />
        {/* The river */}
        <path
          d={`M ${W + 20} 160 C 760 ${200 + (rnd[10] ?? 0) * 60}, 820 420, 560 ${560 + (rnd[11] ?? 0) * 30} S 180 520, -20 ${600}`}
          className="river"
        />
        {/* Forests */}
        {Array.from({ length: 26 }, (_, i) => {
          const x = (rnd[20 + i] ?? 0) * W;
          const y = 160 + (rnd[50 - i] ?? 0) * 420;
          const near = Math.hypot(x - CX, (y - CY) / 0.62) < 260;
          return near ? null : (
            <SceneIcon
              key={`t${i}`}
              name="pine-tree"
              x={x}
              y={y}
              size={34 + (i % 3) * 8}
              className="tree"
            />
          );
        })}
        {season !== 3 && (
          <SceneIcon
            name="deer"
            x={150 + (rnd[30] ?? 0) * 120}
            y={250}
            size={36}
            className="animal"
          />
        )}

        {/* The rival clan, as rumor has it */}
        <g className={rival.recent ? 'rival recent' : 'rival'}>
          <SceneIcon name="fog" x={110} y={170} size={rival.size + 60} className="rival-fog" />
          <SceneIcon name="barbarian" x={110} y={170} size={rival.size} />
          <text x={110} y={170 + rival.size / 2 + 20} className="scene-label" textAnchor="middle">
            {RIVAL_NAME}: {rival.label}
          </text>
        </g>

        {!isTravelling ? (
          /* Camp look */
          <g className="camp-view">
            <ellipse cx={CX} cy={CY} rx="285" ry="178" className="clearing" />
            {palisade && <ellipse cx={CX} cy={CY} rx="270" ry="168" className="palisade" />}
            <circle cx={CX} cy={CY} r="120" fill="url(#glow)" className="fireglow" />
            {Array.from({ length: tents }, (_, i) => {
              const p = ring(i, tents, i % 2 ? 228 : 200, 0.3);
              return (
                <SceneIcon
                  key={`tent${i}`}
                  name="tipi"
                  x={p.x}
                  y={p.y}
                  size={42}
                  className="tent"
                />
              );
            })}
            {Array.from({ length: stores }, (_, i) => (
              <SceneIcon
                key={`f${i}`}
                name={i % 3 === 2 ? 'meat' : 'grain-bundle'}
                x={300 + (i % 4) * 26}
                y={300 + Math.floor(i / 4) * 28}
                size={26}
                className="store"
              />
            ))}
            {Array.from({ length: lore }, (_, i) => (
              <SceneIcon
                key={`l${i}`}
                name={i === 0 ? 'totem-head' : 'tied-scroll'}
                x={680 + (i % 3) * 28}
                y={300 + Math.floor(i / 3) * 30}
                size={i === 0 ? 40 : 24}
                className="lore"
              />
            ))}
            {Array.from({ length: spears }, (_, i) => (
              <SceneIcon
                key={`w${i}`}
                name="stone-spear"
                x={CX - Math.min(spears, 9) * 11 + (i % 9) * 22 + 11}
                y={CY + 215 + Math.floor(i / 9) * 24}
                size={30}
                className="warrior"
              />
            ))}
            <SceneIcon name="campfire" x={CX} y={CY} size={58} className="fire" />

            {/* The council around the fire */}
            {council.map((c, i) => {
              const offset =
                council.length === 2 ? -Math.PI / 4 : -Math.PI / 2 + Math.PI / council.length;
              const p = ring(i, council.length, 112, offset);
              return (
                <AdvisorMedallion
                  key={c.id}
                  c={c}
                  x={p.x}
                  y={p.y}
                  selected={selectedId === c.id}
                  onSelect={onSelect}
                />
              );
            })}

            {/* Believed current camp place name */}
            <text x={CX} y={CY + 185} className="scene-label camp-name" textAnchor="middle">
              {hereName}
            </text>
          </g>
        ) : (
          /* On the road look */
          <g className="road-view">
            {/* The winding trail */}
            <path d="M -60 520 C 220 480, 360 410, 520 370 S 800 290, 1060 230" className="trail" />
            <path
              d="M -60 520 C 220 480, 360 410, 520 370 S 800 290, 1060 230"
              className="trail-inner"
            />

            {/* Destination marker ahead */}
            <SceneIcon
              name="mountains"
              x={920}
              y={190}
              size={64}
              className="destination-mountains"
            />
            <text x={920} y={245} className="scene-label destination-label" textAnchor="middle">
              {destName}
            </text>

            {/* Scouts ahead */}
            <SceneIcon name="stone-spear" x={750} y={285} size={32} className="warrior" />
            <SceneIcon name="meeple" x={710} y={300} size={30} className="walking-band" />

            {/* Pack bearers behind */}
            <SceneIcon name="stone-spear" x={250} y={465} size={30} className="warrior" />
            <SceneIcon name="meeple" x={290} y={445} size={28} className="walking-band" />
            <SceneIcon name="grain-bundle" x={330} y={425} size={26} className="store" />
            <SceneIcon name="meat" x={355} y={415} size={26} className="store" />

            {/* The council walking in line along the road */}
            {council.map((c, i) => {
              const n = council.length;
              const startX = CX - ((n - 1) * 90) / 2;
              const x = startX + i * 90;
              const t = (x + 60) / 1120;
              const y = 520 - t * 290 + Math.sin(t * Math.PI) * -20;
              return (
                <AdvisorMedallion
                  key={c.id}
                  c={c}
                  x={x}
                  y={y}
                  selected={selectedId === c.id}
                  onSelect={onSelect}
                />
              );
            })}

            {/* Road destination and seasons left */}
            <text x={CX} y={CY + 185} className="scene-label road-label" textAnchor="middle">
              On the road to {destName} · {seasonsLabel}
            </text>
          </g>
        )}
      </svg>

      <div className="hud">
        {!isTravelling ? (
          <span className="chip location" title="Current camp">
            <Icon name="campfire" size={16} /> {hereName}
          </span>
        ) : (
          <span className="chip location on-road" title="On the road">
            <Icon name="meeple" size={16} /> On the road: {destName} ({seasonsLabel})
          </span>
        )}
        <span className="chip season">
          <Icon name={SEASON_ICON[season] ?? 'sun'} size={16} /> {SEASONS[season]}, year{' '}
          {yearOf(state.turn)}
        </span>
        <span className="chip" title="People, as reported">
          <Icon name="meeple" size={16} /> {b.population}
        </span>
        <span className="chip" title="Warriors, as reported">
          <Icon name="stone-spear" size={16} /> {b.warriors}
        </span>
        <span className={b.food < b.population ? 'chip warn' : 'chip'} title="Food, as reported">
          <Icon name="grain-bundle" size={16} /> {b.food}
        </span>
        <span className={b.cohesion < 25 ? 'chip warn' : 'chip'} title="Cohesion, as reported">
          <Icon name="totem-head" size={16} /> {b.cohesion}
        </span>
        <span className="chip" title="Lore">
          <Icon name="tied-scroll" size={16} /> {b.knowledge}
        </span>
      </div>
      <div className="hud-note">All numbers are what you've been told.</div>
    </div>
  );
}

function AdvisorMedallion({
  c,
  x,
  y,
  selected,
  onSelect,
}: {
  c: Character;
  x: number;
  y: number;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const mood = c.favor > 20 ? 'warm' : c.favor < -20 ? 'cold' : c.fear > 40 ? 'afraid' : 'neutral';
  return (
    // biome-ignore lint/a11y/useSemanticElements: SVG group acting as a button inside the scene
    <g
      className={`advisor mood-${mood}${selected ? ' selected' : ''}`}
      transform={`translate(${x} ${y})`}
      role="button"
      tabIndex={0}
      aria-label={`${c.name}, open dossier`}
      onClick={() => onSelect(c.id)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSelect(c.id)}
    >
      <circle r="34" className="medallion" />
      <image
        href={portraitUri(`${c.id}:${c.name}`)}
        x="-30"
        y="-30"
        width="60"
        height="60"
        clipPath={`url(#clip-${c.id})`}
        className="face"
      />
      <text y="52" className="scene-name" textAnchor="middle">
        {c.name}
      </text>
    </g>
  );
}
