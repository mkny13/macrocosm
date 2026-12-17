import { lorelei } from '@dicebear/collection';
import { createAvatar } from '@dicebear/core';
import { useMemo } from 'react';
import type { Character, Office } from '../../engine/index.ts';
import type { IconName } from '../icons.generated.ts';
import { Icon } from './Icon.tsx';
import './Portrait.css';

// Ink portraits from DiceBear "Lorelei" (design CC0, code MIT), seeded per advisor so a person
// keeps their face. Tinted sepia in CSS to sit on the parchment.

export const OFFICE_ICON: Record<Office, IconName> = {
  elder: 'scroll-quill',
  warleader: 'stone-spear',
  huntmaster: 'bow-arrow',
  speaker: 'conversation',
  priest: 'sun',
  champion: 'crossed-swords',
  steward: 'grain-bundle',
  envoy: 'conversation',
};

const cache = new Map<string, string>();
export function portraitUri(seed: string): string {
  let uri = cache.get(seed);
  if (!uri) {
    uri = createAvatar(lorelei, {
      seed,
      glassesProbability: 0,
      earringsProbability: 0,
      hairAccessoriesProbability: 0,
      frecklesProbability: 30,
    }).toDataUri();
    cache.set(seed, uri);
  }
  return uri;
}

export function Portrait({
  c,
  size = 48,
  badge = true,
}: {
  c: Character;
  size?: number;
  badge?: boolean;
}) {
  const src = useMemo(() => portraitUri(`${c.id}:${c.name}`), [c.id, c.name]);
  const mood = c.favor > 20 ? 'warm' : c.favor < -20 ? 'cold' : c.fear > 40 ? 'afraid' : 'neutral';
  return (
    <span className={`portrait mood-${mood}`} style={{ width: size, height: size }}>
      <img src={src} alt="" width={size} height={size} />
      {badge && (
        <span className="badge" title={c.office}>
          <Icon name={c.office ? OFFICE_ICON[c.office] : 'meeple'} size={Math.max(12, size / 4)} />
        </span>
      )}
    </span>
  );
}

export function LeaderPortrait({ seed, size = 40 }: { seed: string; size?: number }) {
  const src = useMemo(() => portraitUri(`leader:${seed}`), [seed]);
  return (
    <span className="portrait leader" style={{ width: size, height: size }}>
      <img src={src} alt="" width={size} height={size} />
    </span>
  );
}
