import type { GameState } from '../../engine/index.ts';
import { chiefHealthWord, SEASONS, seasonOf, yearOf } from '../../engine/index.ts';
import { type VoiceMark, voiceMarks } from '../../engine/voices.ts';
import type { IconName } from '../icons.generated.ts';
import { Icon } from './Icon.tsx';
import { Tip } from './Tip.tsx';
import './StatusBar.css';

const SEASON_ICON: IconName[] = ['sprout', 'sun', 'falling-leaf', 'snowflake-1'];

const ATTRIBUTION = ' As reported by your council (as you were told), not what you see.';

function shortSeason(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1, 3);
}

function voiceTip(m: VoiceMark): string {
  const said = m.claim
    ? `${m.claim.advisorName} last spoke for ${m.name}, and called them ${m.claim.words}.`
    : `No one has spoken for ${m.name} lately.`;
  return `${m.name}: ${m.words}. ${said}${ATTRIBUTION}`;
}

export function StatusBar({
  state,
  phone,
  className,
}: {
  state: GameState;
  phone?: boolean;
  className?: string;
}) {
  const b = state.believed;
  const season = seasonOf(state.turn);
  const isTravelling = state.world.travel !== undefined;
  const hereBelief = state.world.believed[state.world.here];
  const hereName = hereBelief?.name ?? 'our camp';
  const travel = state.world.travel;
  const destBelief = travel ? state.world.believed[travel.to] : undefined;
  const destName = destBelief?.name ?? travel?.to ?? 'unknown lands';
  const seasonsLeft = travel?.seasonsLeft ?? 0;
  const seasonsLabel = seasonsLeft === 1 ? '1 season left' : `${seasonsLeft} seasons left`;

  const foodWarn = b.food < b.population;
  const cohesionWarn = b.cohesion < 25;

  return (
    <div className={className ?? 'hud'}>
      {!isTravelling ? (
        <Tip content={`Current camp: ${hereName}. The band's home fire.${ATTRIBUTION}`}>
          <span className="chip location">
            {!phone && <Icon name="campfire" size={16} />}
            <span className="location-label">{hereName}</span>
          </span>
        </Tip>
      ) : (
        <Tip content={`On the road to ${destName}. Traveling; ${seasonsLabel}.${ATTRIBUTION}`}>
          <span className="chip location on-road">
            {!phone && <Icon name="meeple" size={16} />}
            <span className="location-label">
              {phone ? destName : `On the road: ${destName} (${seasonsLabel})`}
            </span>
          </span>
        </Tip>
      )}
      <Tip
        content={`${SEASONS[season]}, year ${yearOf(state.turn)}. The season governs what grows and what the band needs.${ATTRIBUTION}`}
      >
        <span className="chip season">
          <Icon name={SEASON_ICON[season] ?? 'sun'} size={16} />{' '}
          {phone
            ? `${shortSeason(SEASONS[season] ?? 'Spring')} Y${yearOf(state.turn)}`
            : `${SEASONS[season]}, year ${yearOf(state.turn)}`}
        </span>
      </Tip>
      {state.chief && (
        <Tip
          content={`${state.leaderName}, your chief: ${state.chief.age} years old, and ${chiefHealthWord(state)}. Age and health decide how long the reign lasts.`}
        >
          <span className="chip chief" data-chip="chief">
            age {state.chief.age} · {chiefHealthWord(state)}
          </span>
        </Tip>
      )}
      <Tip content={`People: everyone in the band. More hands, more mouths.${ATTRIBUTION}`}>
        <span className="chip" data-chip="people">
          <Icon name="meeple" size={16} /> {b.population}
        </span>
      </Tip>
      <Tip
        content={`Warriors: those who can hold a spear. They deter raids and win fights.${ATTRIBUTION}`}
      >
        <span className="chip">
          <Icon name="stone-spear" size={16} /> {b.warriors}
        </span>
      </Tip>
      <Tip
        content={`Food: stores on hand. Each season the band eats; below the number of people, they go hungry.${
          foodWarn ? ' Stores are below the number of people; the band goes hungry.' : ''
        }${ATTRIBUTION}`}
      >
        <span data-chip="food" className={foodWarn ? 'chip warn' : 'chip'}>
          <Icon name="grain-bundle" size={16} /> {b.food}
        </span>
      </Tip>
      <Tip
        content={`Cohesion: how much the band holds together. Low cohesion invites splits and coups.${
          cohesionWarn ? ' Cohesion is critically low.' : ''
        }${ATTRIBUTION}`}
      >
        <span className={cohesionWarn ? 'chip warn' : 'chip'}>
          <Icon name="totem-head" size={16} /> {b.cohesion}
        </span>
      </Tip>
      <Tip content={`Lore: what the band knows. It unlocks discoveries.${ATTRIBUTION}`}>
        <span className="chip">
          <Icon name="tied-scroll" size={16} /> {b.knowledge}
        </span>
      </Tip>
      {voiceMarks(state).map((m) => (
        <Tip key={m.id} content={voiceTip(m)}>
          <span
            className="chip voice-mark"
            data-voice={m.id}
            data-mood={m.believedMood}
            role="img"
            aria-label={voiceTip(m)}
          >
            <span className="voice-pip" aria-hidden="true">
              {m.believedMood < -1 ? '▾' : m.believedMood > 1 ? '▴' : '•'}
            </span>{' '}
            {m.name.replace(/^the /, '')}
          </span>
        </Tip>
      ))}
      {phone && (
        <Tip content="Attention: how many advisors you can personally deal with this season (praise, reward, rebuke, banish). Refills each season.">
          <span className="attention">
            Attention left: {'●'.repeat(state.attention)}
            {'○'.repeat(Math.max(0, 2 - state.attention))}
          </span>
        </Tip>
      )}
    </div>
  );
}
