import type { ClanPoolsInput } from './schema.ts';

// Neighbouring clans of the Levant ~12,000 BP (docs/WRITING.md voice). No clan is fixed: each new
// game draws its neighbours' names, chiefs and tendencies from these pools (`initClans`), and one
// of them becomes the rival that raids. Ranges are place ids from places.ts.

/** Slot ids a new game's clans get, so "send word" briefings can stay static content. */
export const CLAN_SLOT_IDS: readonly string[] = ['clan-1', 'clan-2', 'clan-3', 'clan-4'];

export const RAW_CLAN_POOLS: ClanPoolsInput = {
  names: [
    'the Dust Walkers',
    'the Heron Folk',
    'the Kite Clan',
    'the Flint-Knappers',
    'the Salt Bearers',
    'the Tamarisk Clan',
    'the Wild Barley People',
    'the Gazelle Callers',
    'the Reed Cutters',
    'the Red Ochre Folk',
    'the Owl Hunters',
    'the Mussel Gatherers',
    'the Almond Grove People',
    'the Wolf-Followers',
  ],
  chiefs: [
    'Ahvel',
    'Bresh',
    'Calub',
    'Dessa',
    'Emur',
    'Fenna',
    'Gishal',
    'Harun',
    'Ineth',
    'Jorak',
    'Kedem',
    'Lirra',
    'Maruk',
    'Nesha',
  ],
  temperaments: ['proud', 'wary', 'generous', 'grasping', 'hot-headed'],
  motivators: ['duty', 'kin', 'faith', 'craft', 'glory', 'wealth', 'power', 'tradition'],
  needs: ['game', 'water', 'marriages', 'allies'],
  ranges: [
    ['gazelle-steppe', 'flint-hills', 'oak-ridge', 'basalt-valley'],
    ['freshwater-sea', 'cane-spring', 'long-river-ford', 'coastal-dunes'],
    ['cedar-pass', 'oak-ridge', 'flint-hills', 'shaded-gorge'],
    ['flint-hills', 'basalt-valley', 'shaded-gorge', 'cedar-pass'],
    ['salt-flats', 'coastal-dunes', 'long-river-ford', 'fertile-terrace'],
    ['long-river-ford', 'fertile-terrace', 'cane-spring', 'shaded-gorge'],
    ['fertile-terrace', 'cane-spring', 'oak-ridge', 'freshwater-sea'],
  ],
};

/** Wording for a clan asking to join the band (#239). Title and label use {clan}. */
/** The player never reads the clan's true feeling here; only its name (known once met). */
export const JOIN_REQUEST_WORDING = {
  body: '{presenter} says: "Their people are hungry and beaten, and their chief stands at our firelight. They ask to join our fires, and for their chief to take a seat on our council. Will you take them in?"',
  acceptLabel: 'Accept. Let {clan} join and their chief take a council seat.',
  acceptDone: 'welcomed the neighbouring clan into the band',
  refuseLabel: 'Refuse. Turn {clan} away from our fires.',
  refuseDone: 'turned the neighbouring clan away',
} as const;
