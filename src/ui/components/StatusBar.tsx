import type { GameState } from '../../engine/index.ts';
import { SEASONS, seasonOf, yearOf } from '../../engine/index.ts';
import type { IconName } from '../icons.generated.ts';
import { Icon } from './Icon.tsx';

const SEASON_ICON: IconName[] = ['sprout', 'sun', 'falling-leaf', 'snowflake-1'];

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

  return (
    <div className={className ?? 'hud'}>
      {!isTravelling ? (
        <span className="chip location" title="Current camp">
          {!phone && <Icon name="campfire" size={16} />}
          {hereName}
        </span>
      ) : (
        <span className="chip location on-road" title="On the road">
          {!phone && <Icon name="meeple" size={16} />}
          {phone ? destName : `On the road: ${destName} (${seasonsLabel})`}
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
      {phone && (
        <span className="attention">
          Attention left: {'●'.repeat(state.attention)}
          {'○'.repeat(Math.max(0, 2 - state.attention))}
        </span>
      )}
    </div>
  );
}
