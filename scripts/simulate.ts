// Balance simulator: plays many games with bots and prints outcome statistics.
// Usage: npm run simulate -- [games=500] [bot=sensible|random|favourite]

import { newGame } from '../src/engine/game.ts';
import { isCoupLoss, TRIUMPH_GATHERING } from '../src/engine/index.ts';
import { classifyLoss, favouriteBot, playGame, randomBot, sensibleBot } from '../src/sim/bots.ts';

const games = Number(process.argv[2] ?? 500);
const botName = process.argv[3];
const bot = botName === 'random' ? randomBot : botName === 'favourite' ? favouriteBot : sensibleBot;
const reasons = new Map<string, number>();
let gathered = 0;
let coups = 0;
let collapses = 0;
let raidLosses = 0;
let starvationLosses = 0;
let cohesionLosses = 0;
let warGames = 0;
let turns = 0;
let lies = 0;
let misunderstandings = 0;
let diversions = 0;
let orders = 0;
for (let seed = 1; seed <= games; seed++) {
  const { state, actions } = playGame(newGame(seed), bot, seed * 7919, 80);
  if (actions.some((a) => a.type === 'wageWar')) warGames++;
  const hasGathering = state.triumphs.some((t) => t.id === TRIUMPH_GATHERING);
  if (hasGathering) gathered++;
  if (state.status.kind === 'lost') {
    const lossKind = classifyLoss(state);
    if (lossKind === 'coup') {
      coups++;
    } else {
      collapses++;
      if (lossKind === 'raid') {
        raidLosses++;
      } else if (lossKind === 'starvation') {
        starvationLosses++;
      } else {
        cohesionLosses++;
      }
    }
  }
  const key =
    state.status.kind === 'lost'
      ? isCoupLoss(state.status.reason) || /^\S+ seized power.*/.test(state.status.reason)
        ? 'lost: coup'
        : state.status.reason
      : hasGathering
        ? 'playing: gathered clans'
        : 'playing: unfinished';
  reasons.set(key, (reasons.get(key) ?? 0) + 1);
  turns += state.turn;
  for (const r of state.resolutions) {
    orders++;
    if (r.lied) lies++;
    if (r.misunderstood) misunderstandings++;
    if (r.diverted) diversions++;
  }
}
const pct = (n: number, d: number) => `${((100 * n) / Math.max(1, d)).toFixed(1)}%`;
console.log(
  `games=${games} gathering=${pct(gathered, games)} coups=${pct(coups, games)} collapses=${pct(collapses, games)} wars=${pct(warGames, games)} avgTurns=${(turns / games).toFixed(1)}`,
);
console.log(
  `per order: lied=${pct(lies, orders)} misunderstood=${pct(misunderstandings, orders)} diverted=${pct(diversions, orders)}`,
);
const totalLosses = coups + collapses;
console.log(
  `loss hazards (share of ${totalLosses} losses): raids=${pct(raidLosses, totalLosses)} starvation/drought=${pct(starvationLosses, totalLosses)} scattering=${pct(cohesionLosses, totalLosses)} coups=${pct(coups, totalLosses)}`,
);
for (const [k, v] of [...reasons.entries()].sort((a, b) => b[1] - a[1]))
  console.log(`  ${pct(v, games).padStart(6)}  ${k}`);
