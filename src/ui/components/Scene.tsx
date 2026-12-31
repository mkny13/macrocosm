import { useEffect, useMemo, useRef, useState } from 'react';
import {
  type AwayParty,
  type BuildKind,
  type Character,
  capitalize,
  type GameState,
  hasRaider,
  type InspectTarget,
  inspectRefusal,
  type Observed,
  type ObservedBuild,
  type ObservedSettlement,
  observe,
  rivalName,
  seasonsOfState,
} from '../../engine/index.ts';
import {
  captionsFor,
  diffSeen,
  figuresLost,
  homecomings,
  PARTY_FIGURES,
  prefersReducedMotion,
  REPLAY_MS,
} from '../replay.ts';
import { useElementSize } from '../useElementSize.ts';
import { SceneIcon } from './Icon.tsx';
import { portraitUri } from './Portrait.tsx';
import { Tip } from './Tip.tsx';
import './Scene.css';

// The scene seen from above. What is in sight (tents, baskets, spears, people, mood) is drawn from
// observe(state): true but rough, the chief's own eyes. What is out of sight (lore, places, the
// rival) comes from what the leader BELIEVES, never truth.

const W = 1000;
const H = 620;
const CX = 500;
const CY = 370;

function sceneGeometry(width: number, height: number) {
  if (width <= 0 || height <= 0 || width / height >= W / H) {
    return { vbX: 0, vbY: 0, vbW: W, vbH: H, cy: CY, yMul: 1 };
  }
  const vbW = 820;
  const vbH = Math.max(H, Math.round(vbW * (height / width)));
  const vbX = (W - vbW) / 2;
  const yScale = vbH / H;
  const yMul = 1 + (yScale - 1) * 0.7;
  const cy = 120 + (CY - 120) * yScale;
  return { vbX, vbY: 0, vbW, vbH, cy, yMul };
}

const SEASON_CLASS = ['spring', 'summer', 'autumn', 'winter'] as const;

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

const ring = (i: number, n: number, r: number, offset = 0, cy = CY, yMul = 1) => {
  const a = offset + (i / Math.max(1, n)) * Math.PI * 2;
  return { x: CX + Math.cos(a) * r, y: cy + Math.sin(a) * r * 0.62 * yMul };
};

function rivalRumor(state: GameState): { label: string; size: number; recent: boolean } {
  const s = state.rivalStrength;
  const label = s < 12 ? 'few' : s < 22 ? 'growing' : s < 35 ? 'strong' : 'a horde';
  const recent = state.log.some((l) => l.kind === 'threat' && l.turn >= state.turn - 1);
  return { label, size: s < 12 ? 44 : s < 22 ? 58 : s < 35 ? 74 : 92, recent };
}

/** The raiding clan on the horizon, as rumor has it; nothing at all when no clan raids. */
function RivalFigure({ state }: { state: GameState }) {
  if (!hasRaider(state)) return null;
  const rival = rivalRumor(state);
  return (
    <g className={rival.recent ? 'rival recent' : 'rival'}>
      <SceneIcon name="fog" x={110} y={170} size={rival.size + 60} className="rival-fog" />
      <SceneIcon name="barbarian" x={110} y={170} size={rival.size} />
      <text x={110} y={170 + rival.size / 2 + 20} className="scene-label" textAnchor="middle">
        {capitalize(rivalName(state))}: {rival.label}
      </text>
    </g>
  );
}

function sceneClassName(season: number, isTravelling: boolean, settled: boolean): string {
  return [
    'scene',
    `season-${SEASON_CLASS[season]}`,
    isTravelling ? 'on-road' : 'in-camp',
    settled ? 'settled' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export function Scene({
  state,
  onSelect,
  selectedId,
  onLook,
  before,
  onReplayDone,
}: {
  state: GameState;
  /** The previous season's observe(); when given, the scene replays what changed. UI state only. */
  before?: Observed;
  onReplayDone?: () => void;
  onSelect: (id: string) => void;
  selectedId: string | null;
  /** Go and look at one thing (costs 1 attention). Without it the scene is not tappable. */
  onLook?: (target: InspectTarget) => void;
}) {
  const [looking, setLooking] = useState<InspectTarget | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const size = useElementSize(wrapRef, { width: W, height: H });
  const geo = useMemo(() => sceneGeometry(size.width, size.height), [size.width, size.height]);
  const pick = onLook ? setLooking : undefined;
  const b = state.believed;
  const season = seasonsOfState(state)[0]!;
  const council = state.characters.filter((c) => c.alive);
  const rnd = useMemo(() => scatter(state.seed, 80), [state.seed]);
  const seen = useMemo(() => observe(state), [state]);
  // Season replay: arriving items fade in, lost items fade out, a tap skips to the end.
  const [skippedFor, setSkippedFor] = useState<Observed | null>(null);
  const skipped = before !== undefined && skippedFor === before;
  const skip = () => setSkippedFor(before ?? null);
  const reduced = useMemo(() => prefersReducedMotion(), []);
  const diff = useMemo(() => (before ? diffSeen(before, seen) : null), [before, seen]);
  const captions = useMemo(() => (before ? captionsFor(before, seen) : []), [before, seen]);
  // `showing` holds the replay (returning parties included) for a while even under reduced
  // motion; `playing` is the animated part only.
  const showing = Boolean(diff) && !skipped;
  const playing = showing && !reduced;
  useEffect(() => {
    if (!showing) return;
    const t = setTimeout(() => setSkippedFor(before ?? null), REPLAY_MS);
    return () => clearTimeout(t);
  }, [showing, before]);
  useEffect(() => {
    // Not under reduced motion: there is nothing to finish or skip, and clearing `before`
    // early would drop the captions. App's own timer clears the replay.
    if (before && !showing && !reduced) onReplayDone?.();
  }, [before, showing, reduced, onReplayDone]);
  /** Class for item i of a category, and how many extra leaving items to draw. */
  const arrive = (cat: 'tents' | 'people' | 'spears' | 'stores', i: number) =>
    playing && diff && i >= diff[cat].from ? ' arriving' : '';
  const leaving = (cat: 'tents' | 'people' | 'spears' | 'stores', now: number) =>
    playing && diff && diff[cat].from > now ? diff[cat].from - now : 0;
  // Parties out of the camp (#295): leaving now, or coming home while the season replays.
  const home = useMemo(() => (before ? homecomings(before, seen) : []), [before, seen]);
  const comingHome = showing ? home : [];
  const partyFor = (p: AwayParty) => state.characters.find((c) => c.id === p.leaderId);
  const tents = Math.min(24, Math.max(1, Math.ceil(seen.population.draw * 0.6)));
  const people = Math.min(30, seen.population.draw);
  const spears = Math.min(18, Math.ceil(seen.warriors.draw / 2));
  const stores = Math.min(12, Math.ceil(seen.food.draw / 3));
  // Closeness round the fire, 0 (apart) to 1 (close), from the cohesion the chief can see.
  const closeness = Math.min(1, seen.cohesion.draw / 8);
  const mood = closeness >= 0.6 ? 'close' : closeness <= 0.25 ? 'apart' : 'mixed';
  const crowdR = 195 - closeness * 60;
  const lore = Math.min(6, Math.ceil(b.knowledge / 20));
  const palisade = state.flags.includes('palisade');

  const isTravelling = state.world.travel !== undefined;
  const travel = state.world.travel;

  const hereBelief = state.world.believed[state.world.here];
  const hereName = hereBelief?.name ?? 'our camp';

  const destBelief = travel ? state.world.believed[travel.to] : undefined;
  const destName = destBelief?.name ?? travel?.to ?? 'unknown lands';
  const seasonsLeft = travel?.seasonsLeft ?? 0;
  const seasonsLabel = seasonsLeft === 1 ? '1 season left' : `${seasonsLeft} seasons left`;

  const roadY = (y: number) => 120 + (y - 120) * geo.yMul;
  const sceneClass = sceneClassName(season, isTravelling, Boolean(seen.settlement));

  return (
    <div ref={wrapRef} className={sceneClass}>
      <svg
        viewBox={`${geo.vbX} ${geo.vbY} ${geo.vbW} ${geo.vbH}`}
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
        <rect x={-W} y={-H} width={W * 3} height={geo.vbH + H * 2} className="ground" />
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
          d={`M ${W + 20} ${roadY(160)} C 760 ${roadY(200 + (rnd[10] ?? 0) * 60)}, 820 ${roadY(420)}, 560 ${roadY(560 + (rnd[11] ?? 0) * 30)} S 180 ${roadY(520)}, -20 ${roadY(600)}`}
          className="river"
        />
        {/* Forests */}
        {Array.from({ length: 26 }, (_, i) => {
          const x = (rnd[20 + i] ?? 0) * W;
          const y = 160 + (rnd[50 - i] ?? 0) * (geo.vbH - 200);
          const near = Math.hypot(x - CX, (y - geo.cy) / (0.62 * geo.yMul)) < 260;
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
            y={roadY(250)}
            size={36}
            className="animal"
          />
        )}

        {/* The rival clan, as rumor has it */}
        <RivalFigure state={state} />

        {!isTravelling ? (
          /* Camp look */
          <g className={`camp-view ${mood}`}>
            <ellipse cx={CX} cy={geo.cy} rx="285" ry={178 * geo.yMul} className="clearing" />
            {palisade && !seen.settlement && (
              <ellipse cx={CX} cy={geo.cy} rx="270" ry={168 * geo.yMul} className="palisade" />
            )}
            {seen.settlement && (
              <SettlementLayer
                settlement={seen.settlement}
                cy={geo.cy}
                yMul={geo.yMul}
                season={season}
              />
            )}
            <circle cx={CX} cy={geo.cy} r="120" fill="url(#glow)" className="fireglow" />
            {Array.from({ length: tents + leaving('tents', tents) }, (_, i) => {
              const p = ring(
                i,
                Math.max(tents, diff?.tents.from ?? 0),
                i % 2 ? 228 : 200,
                0.3,
                geo.cy,
                geo.yMul,
              );
              return (
                <SceneIcon
                  key={`tent${i}`}
                  name="tipi"
                  x={p.x}
                  y={p.y}
                  size={42}
                  className={`tent${i >= tents ? ' leaving' : arrive('tents', i)}`}
                />
              );
            })}
            {/* The crowd: figures stand close round the fire when the camp holds together */}
            {Array.from({ length: people + leaving('people', people) }, (_, i) => {
              const a = (i / Math.max(1, people)) * Math.PI * 2 + (rnd[i % 80] ?? 0) * 0.4;
              const r = crowdR + ((rnd[(i * 7) % 80] ?? 0) - 0.5) * 24;
              return (
                <SceneIcon
                  key={`p${i}`}
                  name="meeple"
                  x={CX + Math.cos(a) * r}
                  y={geo.cy + Math.sin(a) * r * 0.62 * geo.yMul}
                  size={20}
                  className={`person${i >= people ? ' leaving' : arrive('people', i)}`}
                />
              );
            })}
            {Array.from({ length: stores + leaving('stores', stores) }, (_, i) => (
              <SceneIcon
                key={`f${i}`}
                name={i % 3 === 2 ? 'meat' : 'grain-bundle'}
                x={300 + (i % 4) * 26}
                y={geo.cy - 70 + Math.floor(i / 4) * 28}
                size={26}
                className={`store${i >= stores ? ' leaving' : arrive('stores', i)}`}
              />
            ))}
            {Array.from({ length: lore }, (_, i) => (
              <SceneIcon
                key={`l${i}`}
                name={i === 0 ? 'totem-head' : 'tied-scroll'}
                x={680 + (i % 3) * 28}
                y={geo.cy - 70 + Math.floor(i / 3) * 30}
                size={i === 0 ? 40 : 24}
                className="lore"
              />
            ))}
            {Array.from({ length: spears + leaving('spears', spears) }, (_, i) => (
              <SceneIcon
                key={`w${i}`}
                name="stone-spear"
                x={CX - Math.min(spears, 9) * 11 + (i % 9) * 22 + 11}
                y={geo.cy + 215 * geo.yMul + Math.floor(i / 9) * 24}
                size={30}
                className={`warrior${i >= spears ? ' leaving' : arrive('spears', i)}`}
              />
            ))}
            <SceneIcon name="campfire" x={CX} y={geo.cy} size={58} className="fire" />

            {/* The council around the fire */}
            {council.map((c, i) => {
              const offset =
                council.length === 2 ? -Math.PI / 4 : -Math.PI / 2 + Math.PI / council.length;
              const p = ring(i, council.length, 112, offset, geo.cy, geo.yMul);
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

            {/* What you see, hover or tap for the words; with onLook they also open "go and look" */}
            <g className="lookables">
              <Lookable target="people" label="the people" onPick={pick}>
                <ellipse
                  cx={CX}
                  cy={geo.cy}
                  rx="214"
                  ry={133 * geo.yMul}
                  className="look-spot look-ring"
                />
                {Array.from({ length: tents }, (_, i) => {
                  const p = ring(i, tents, i % 2 ? 228 : 200, 0.3, geo.cy, geo.yMul);
                  return (
                    <SightTip
                      key={`tt${i}`}
                      kind="tents"
                      words={seen.population.words}
                      x={p.x - 21}
                      y={p.y - 21}
                      w={42}
                      h={42}
                    />
                  );
                })}
              </Lookable>
              <Lookable target="stores" label="the baskets" onPick={pick}>
                <rect
                  x="288"
                  y={geo.cy - 86}
                  width="126"
                  height="92"
                  rx="10"
                  className="look-spot"
                />
                <SightTip
                  kind="food"
                  words={seen.food.words}
                  x={288}
                  y={geo.cy - 86}
                  w={126}
                  h={92}
                />
              </Lookable>
              <Lookable target="warriors" label="the spears" onPick={pick}>
                <rect
                  x={CX - 120}
                  y={geo.cy + 196 * geo.yMul}
                  width="240"
                  height="64"
                  rx="10"
                  className="look-spot"
                />
                <SightTip
                  kind="spears"
                  words={seen.warriors.words}
                  x={CX - 120}
                  y={geo.cy + 196 * geo.yMul}
                  w={240}
                  h={64}
                />
              </Lookable>
              <Lookable target="sick" label="the fire and the sick" onPick={pick}>
                <circle cx={CX} cy={geo.cy} r="36" className="look-spot" />
                <SightTip
                  kind="fire"
                  words={seen.cohesion.words}
                  x={CX - 36}
                  y={geo.cy - 36}
                  w={72}
                  h={72}
                />
              </Lookable>
            </g>

            {/* Believed current camp place name */}
            <text
              x={CX}
              y={geo.cy + 185 * geo.yMul}
              className="scene-label camp-name"
              textAnchor="middle"
            >
              {hereName}
            </text>
          </g>
        ) : (
          /* On the road look */
          <g className="road-view">
            {/* The winding trail */}
            <path
              d={`M -60 ${roadY(520)} C 220 ${roadY(480)}, 360 ${roadY(410)}, 520 ${roadY(370)} S 800 ${roadY(290)}, 1060 ${roadY(230)}`}
              className="trail"
            />
            <path
              d={`M -60 ${roadY(520)} C 220 ${roadY(480)}, 360 ${roadY(410)}, 520 ${roadY(370)} S 800 ${roadY(290)}, 1060 ${roadY(230)}`}
              className="trail-inner"
            />

            {/* Destination marker ahead */}
            <SceneIcon
              name="mountains"
              x={920}
              y={roadY(190)}
              size={64}
              className="destination-mountains"
            />
            <text
              x={920}
              y={roadY(190) + 55}
              className="scene-label destination-label"
              textAnchor="middle"
            >
              {destName}
            </text>

            {/* Scouts ahead */}
            <SceneIcon name="stone-spear" x={750} y={roadY(285)} size={32} className="warrior" />
            <SceneIcon name="meeple" x={710} y={roadY(300)} size={30} className="walking-band" />

            {/* Pack bearers behind */}
            <SceneIcon name="stone-spear" x={250} y={roadY(465)} size={30} className="warrior" />
            <SceneIcon name="meeple" x={290} y={roadY(445)} size={28} className="walking-band" />
            <SceneIcon name="grain-bundle" x={330} y={roadY(425)} size={26} className="store" />
            <SceneIcon name="meat" x={355} y={roadY(415)} size={26} className="store" />

            {/* The council walking in line along the road */}
            {council.map((c, i) => {
              const n = council.length;
              const startX = CX - ((n - 1) * 90) / 2;
              const x = startX + i * 90;
              const t = (x + 60) / 1120;
              const y = roadY(520 - t * 290 + Math.sin(t * Math.PI) * -20);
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
            <text
              x={CX}
              y={geo.cy + 185 * geo.yMul}
              className="scene-label road-label"
              textAnchor="middle"
            >
              On the road to {destName} · {seasonsLabel}
            </text>
          </g>
        )}
        {seen.away.map((p, slot) => (
          <PartyFigures
            key={`away-${p.kind}-${p.leaderId}-${p.toPlaceId ?? slot}`}
            party={p}
            leader={partyFor(p)}
            slot={slot}
            mode="away"
            lost={0}
            y={geo.vbH - 45}
          />
        ))}
        {comingHome.map((p, k) => (
          <PartyFigures
            key={`home-${p.kind}-${p.leaderId}-${p.toPlaceId ?? k}`}
            party={p}
            leader={partyFor(p)}
            slot={seen.away.length + k}
            mode="returning"
            lost={before ? figuresLost(p, before, seen) : 0}
            y={geo.vbH - 45}
          />
        ))}
      </svg>

      {looking && onLook && (
        <LookPrompt
          target={looking}
          refusal={inspectRefusal(state)}
          onGo={() => {
            onLook(looking);
            setLooking(null);
          }}
          onClose={() => setLooking(null)}
        />
      )}
      {captions.length > 0 && (
        <ul className="replay-captions" aria-live="polite">
          {captions.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
      {showing && (
        <button
          type="button"
          className="replay-skip"
          aria-label="Skip to how the camp stands now"
          onClick={() => skip()}
        />
      )}
      <div className="hud-note">Numbers are what you've been told. The camp is what you see.</div>
    </div>
  );
}

const PARTY_LABEL: Record<AwayParty['kind'], string> = {
  hunt: 'hunters',
  scout: 'scouts',
  war: 'a war party',
  other: 'a party',
};

/** A small group led by the advisor's portrait at the camp's edge: walking out, or coming home. */
function PartyFigures({
  party,
  leader,
  slot,
  mode,
  lost,
  y = 575,
}: {
  party: AwayParty;
  leader: Character | undefined;
  slot: number;
  mode: 'away' | 'returning';
  /** Empty places among those coming home. */
  lost: number;
  y?: number;
}) {
  const x = 90 + slot * 150;
  const home = PARTY_FIGURES - lost;
  const name = leader?.name ?? 'An advisor';
  const label =
    mode === 'away'
      ? `${name} has led ${PARTY_LABEL[party.kind]} out of the camp`
      : `${name}'s ${PARTY_LABEL[party.kind]} come home`;
  return (
    <g
      className={`away-party ${mode === 'away' ? 'walking-out' : 'returning'} kind-${party.kind}`}
      transform={`translate(${x} ${y})`}
    >
      <title>{label}</title>
      {leader && (
        <g className="away-leader" transform="scale(0.5)">
          <circle r="32" className="medallion" />
          <image
            href={portraitUri(`${leader.id}:${leader.name}`)}
            x="-30"
            y="-30"
            width="60"
            height="60"
            clipPath={`url(#clip-${leader.id})`}
            className="face"
          />
        </g>
      )}
      {Array.from({ length: PARTY_FIGURES }, (_, i) => {
        const cx = 28 + i * 16;
        return mode === 'returning' && i >= home ? (
          <circle key={cx} cx={cx} cy={4} r="5" className="away-gone" />
        ) : (
          <circle key={cx} cx={cx} cy={4} r="5" className="away-figure person" />
        );
      })}
    </g>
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
    <SvgButton
      className={`advisor mood-${mood}${selected ? ' selected' : ''}`}
      transform={`translate(${x} ${y})`}
      label={`${c.name}, open dossier`}
      onPress={() => onSelect(c.id)}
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
    </SvgButton>
  );
}

const LOOK_WORDS: Record<InspectTarget, string> = {
  stores: 'Count the baskets yourself',
  warriors: 'Walk the line of spears',
  people: 'Walk among the tents',
  sick: 'Sit with the sick',
};

/** Hover or tap for the words of what you see there, in the shared tooltip. */
function SightTip({
  kind,
  words,
  x,
  y,
  w,
  h,
}: {
  kind: string;
  words: string;
  x: number;
  y: number;
  w: number;
  h: number;
}) {
  return (
    <foreignObject x={x} y={y} width={w} height={h} className={`sight-tip sight-${kind}`}>
      <Tip content={`You see: ${words}.`}>
        <span className="sight-hit" style={{ width: w, height: h }} />
      </Tip>
    </foreignObject>
  );
}

function Lookable({
  target,
  label,
  onPick,
  children,
}: {
  target: InspectTarget;
  label: string;
  onPick?: (t: InspectTarget) => void;
  children: React.ReactNode;
}) {
  if (!onPick) return <g>{children}</g>;
  return (
    <SvgButton className="lookable" label={`Inspect ${label}`} onPress={() => onPick(target)}>
      {children}
    </SvgButton>
  );
}

function LookPrompt({
  target,
  refusal,
  onGo,
  onClose,
}: {
  target: InspectTarget;
  refusal: string | null;
  onGo: () => void;
  onClose: () => void;
}) {
  return (
    <div className="look-prompt" role="dialog" aria-label="Go and look">
      <strong>{LOOK_WORDS[target]}</strong>
      <button type="button" className="look-go" disabled={refusal !== null} onClick={onGo}>
        Go and look · 1 attention
      </button>
      {refusal && <span className="look-why">{refusal}</span>}
      <button type="button" className="look-close" onClick={onClose}>
        Never mind
      </button>
    </div>
  );
}

const STAGE_LABEL: Record<ObservedBuild['stage'], string> = {
  begun: 'just begun',
  rising: 'rising',
  'nearly-done': 'nearly finished',
};

const BUILD_LABEL: Record<BuildKind, string> = {
  granary: 'Granary',
  shrine: 'Shrine',
  wall: 'Palisade wall',
};

/** Settled-era buildings (under construction & finished) and near-edge fields from observe(). */
function SettlementLayer({
  settlement,
  cy,
  yMul,
  season,
}: {
  settlement: ObservedSettlement;
  cy: number;
  yMul: number;
  season: number;
}) {
  const edgeCount = Math.min(10, settlement.nearFields.draw);
  const completed = new Set(settlement.completed);

  return (
    <g className="settlement-layer">
      {/* Near-edge fields around the clearing */}
      {Array.from({ length: edgeCount }, (_, i) => {
        const p = ring(i, Math.max(edgeCount, 6), 305, 0.2, cy, yMul);
        return (
          <g key={`ef${i}`} className="edge-field" transform={`translate(${p.x} ${p.y})`}>
            <title>{`Edge fields: ${settlement.nearFields.words}`}</title>
            <rect x="-18" y="-10" width="36" height="20" rx="4" className="field-plot" />
            <line x1="-13" y1="-4" x2="13" y2="-4" className="field-furrow" />
            <line x1="-13" y1="2" x2="13" y2="2" className="field-furrow" />
            <SceneIcon
              name={season === 2 ? 'grain-bundle' : 'sprout'}
              x={0}
              y={-2}
              size={18}
              className="field-crop"
            />
          </g>
        );
      })}

      {/* Finished builds */}
      {completed.has('wall') && (
        <g className="settlement-build completed kind-wall" data-testid="scene-build-wall">
          <title>Palisade wall</title>
          <ellipse cx={CX} cy={cy} rx="276" ry={172 * yMul} className="settlement-wall" />
          <SceneIcon
            name="palisade"
            x={CX - 255}
            y={cy + 30 * yMul}
            size={34}
            className="wall-post"
          />
          <SceneIcon
            name="palisade"
            x={CX + 255}
            y={cy + 30 * yMul}
            size={34}
            className="wall-post"
          />
        </g>
      )}
      {completed.has('granary') && (
        <g
          className="settlement-build completed kind-granary"
          data-testid="scene-build-granary"
          transform={`translate(245 ${cy - 98 * yMul})`}
        >
          <title>Granary</title>
          <rect x="-24" y="-8" width="48" height="28" rx="2" className="build-body" />
          <polygon points="-28,-8 0,-28 28,-8" className="build-roof" />
          <SceneIcon name="grain-bundle" x={0} y={6} size={18} className="build-emblem" />
        </g>
      )}
      {completed.has('shrine') && (
        <g
          className="settlement-build completed kind-shrine"
          data-testid="scene-build-shrine"
          transform={`translate(755 ${cy - 98 * yMul})`}
        >
          <title>Shrine</title>
          <rect x="-18" y="-22" width="10" height="34" rx="2" className="build-stone" />
          <rect x="-4" y="-28" width="10" height="40" rx="2" className="build-stone" />
          <rect x="10" y="-20" width="10" height="32" rx="2" className="build-stone" />
          <SceneIcon name="campfire" x={1} y={14} size={18} className="shrine-hearth" />
        </g>
      )}

      {/* Buildings under construction */}
      {settlement.builds.map((b, idx) => {
        const label = `${BUILD_LABEL[b.kind]} under construction (${STAGE_LABEL[b.stage]})`;
        if (b.kind === 'wall') {
          return (
            <g
              key={`bld-${b.kind}-${idx}`}
              className={`settlement-build under-construction kind-wall stage-${b.stage}`}
              data-testid="scene-building-wall"
            >
              <title>{label}</title>
              <ellipse cx={CX} cy={cy} rx="276" ry={172 * yMul} className="wall-scaffold" />
            </g>
          );
        }
        const bx = b.kind === 'granary' ? 245 : 755;
        const by = cy - 98 * yMul + (completed.has(b.kind) ? 38 : 0);
        const fillW = b.stage === 'begun' ? 14 : b.stage === 'rising' ? 28 : 40;
        return (
          <g
            key={`bld-${b.kind}-${idx}`}
            className={`settlement-build under-construction kind-${b.kind} stage-${b.stage}`}
            data-testid={`scene-building-${b.kind}`}
            transform={`translate(${bx} ${by})`}
          >
            <title>{label}</title>
            <rect x="-24" y="-14" width="48" height="32" rx="3" className="build-scaffold" />
            <line x1="-22" y1="-18" x2="-22" y2="20" className="scaffold-pole" />
            <line x1="22" y1="-18" x2="22" y2="20" className="scaffold-pole" />
            <rect x="-22" y="22" width="44" height="5" rx="2" className="build-progress-track" />
            <rect x="-22" y="22" width={fillW} height="5" rx="2" className="build-progress-fill" />
          </g>
        );
      })}
    </g>
  );
}

/** An SVG group that acts as a button (the one place the scene needs a lint suppression). */
function SvgButton({
  className,
  label,
  onPress,
  transform,
  children,
}: {
  className: string;
  label: string;
  onPress: () => void;
  transform?: string;
  children: React.ReactNode;
}) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: SVG group acting as a button inside the scene
    <g
      className={className}
      transform={transform}
      role="button"
      tabIndex={0}
      aria-label={label}
      onClick={onPress}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onPress()}
    >
      {children}
    </g>
  );
}
