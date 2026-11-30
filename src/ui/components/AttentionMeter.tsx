import { Tip } from './Tip.tsx';
import './AttentionMeter.css';

export function AttentionMeter({ attention }: { attention: number }) {
  return (
    <Tip content="Attention: how many advisors you can personally deal with this season (praise, reward, rebuke, banish). Refills each season.">
      <span className="muted small attention-meter">
        Attention left: {'●'.repeat(attention)}
        {'○'.repeat(Math.max(0, 2 - attention))}
      </span>
    </Tip>
  );
}
