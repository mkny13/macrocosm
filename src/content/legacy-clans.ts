import type { ClanInput } from './schema.ts';

// The seven fixed clans of games saved before #253. New games draw their neighbours from the
// pools in clans.ts instead; these stay only so an old save (clan ids like `ash`, not `clan-N`)
// keeps its names, chiefs and "send word" briefings. In those saves the Ash Clan is the rival.
export const LEGACY_RIVAL_ID = 'ash';

export const LEGACY_CLANS: readonly ClanInput[] = [
  {
    id: LEGACY_RIVAL_ID,
    name: 'the Ash Clan',
    chief: { name: 'Karrun', motivator: 'glory' },
    size: 12,
    needs: ['game', 'allies'],
    range: ['gazelle-steppe', 'flint-hills', 'oak-ridge', 'basalt-valley'],
    feeling: -10,
    temperament: 'hot-headed',
  },
  {
    id: 'heron',
    name: 'the Heron Folk',
    chief: { name: 'Ilesh', motivator: 'kin' },
    size: 18,
    needs: ['water', 'marriages'],
    range: ['freshwater-sea', 'cane-spring', 'long-river-ford', 'coastal-dunes'],
    feeling: 10,
    temperament: 'generous',
  },
  {
    id: 'kite',
    name: 'the Kite Clan',
    chief: { name: 'Sorabi', motivator: 'power' },
    size: 22,
    needs: ['game', 'allies'],
    range: ['cedar-pass', 'oak-ridge', 'flint-hills', 'shaded-gorge'],
    feeling: -5,
    temperament: 'proud',
  },
  {
    id: 'knappers',
    name: 'the Flint-Knappers',
    chief: { name: 'Dovan', motivator: 'craft' },
    size: 14,
    needs: ['marriages', 'allies'],
    range: ['flint-hills', 'basalt-valley', 'shaded-gorge', 'cedar-pass'],
    feeling: 0,
    temperament: 'wary',
  },
  {
    id: 'salt-bearers',
    name: 'the Salt Bearers',
    chief: { name: 'Neriah', motivator: 'wealth' },
    size: 16,
    needs: ['water', 'game'],
    range: ['salt-flats', 'coastal-dunes', 'long-river-ford', 'fertile-terrace'],
    feeling: 0,
    temperament: 'grasping',
  },
  {
    id: 'tamarisk',
    name: 'the Tamarisk Clan',
    chief: { name: 'Ushra', motivator: 'tradition' },
    size: 20,
    needs: ['water', 'marriages'],
    range: ['long-river-ford', 'fertile-terrace', 'cane-spring', 'shaded-gorge'],
    feeling: 5,
    temperament: 'wary',
  },
  {
    id: 'barley',
    name: 'the Wild Barley People',
    chief: { name: 'Tamsin', motivator: 'faith' },
    size: 15,
    needs: ['game', 'marriages'],
    range: ['fertile-terrace', 'cane-spring', 'oak-ridge', 'freshwater-sea'],
    feeling: 15,
    temperament: 'generous',
  },
];
