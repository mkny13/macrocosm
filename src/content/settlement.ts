import type { BuildDef, SettlementDangerDef, SettlementEconomyConfig } from './schema.ts';

export const RAW_SETTLEMENT_ECONOMY_CONFIG: SettlementEconomyConfig = {
  initialFields: 12,
  initialHerds: 20,
  initialStores: 20,
  settledRaidChanceBonus: 12,
  dangerChancePerBeat: 30,
  abandonCohesionLoss: 15,
};

export const RAW_SETTLEMENT_BUILDS: readonly BuildDef[] = [
  {
    kind: 'granary',
    name: 'Granary',
    description:
      'Raised timber bins sealed with clay. Holds far more surplus and halves rot, though full stores draw raiders and greedy hands.',
    beats: 2,
    labourRequired: 15,
    foodCost: 20,
    upkeepFood: 2,
    storageBonus: 150,
    defenseBonus: 0,
    cohesionPerBeat: 0,
    knowledgePerBeat: 0,
    raidChanceBonus: 8,
  },
  {
    kind: 'shrine',
    name: 'Shrine',
    description:
      'Standing stones and an unquenched hearth. Steadies unity, feeds lore, and warms the elders and mothers at harvest.',
    beats: 2,
    labourRequired: 12,
    foodCost: 15,
    upkeepFood: 2,
    storageBonus: 0,
    defenseBonus: 0,
    cohesionPerBeat: 2,
    knowledgePerBeat: 1,
    raidChanceBonus: 0,
  },
  {
    kind: 'wall',
    name: 'Palisade Wall',
    description:
      'A ditch and sharpened oak posts around the huts. Raises settlement defense and cuts raid losses in half.',
    beats: 3,
    labourRequired: 20,
    foodCost: 25,
    upkeepFood: 3,
    storageBonus: 0,
    defenseBonus: 20,
    cohesionPerBeat: 0,
    knowledgePerBeat: 0,
    raidChanceBonus: 0,
  },
];

export const RAW_SETTLEMENT_DANGERS: readonly SettlementDangerDef[] = [
  {
    id: 'crowding-sickness',
    title: 'Fever in the close huts',
    narrative:
      'Too many hearths share the same well and midden. A wet cough runs from hut to hut, taking elders, children, and penned beasts alike.',
    weight: 25,
    minPopulation: 60,
    effects: {
      population: -5,
      cohesion: -4,
      herds: -2,
    },
  },
  {
    id: 'land-water-quarrels',
    title: 'Quarrels over ditch and furrow',
    narrative:
      'Kinfolk come to blows over who draws water first and whose goats trampled the barley edge. Bitter words linger around the fires.',
    weight: 25,
    effects: {
      cohesion: -6,
      fields: -1,
      voiceMood: -1,
    },
  },
  {
    id: 'bad-harvest',
    title: 'Blight on the standing grain',
    narrative:
      'Rust and parching wind take the stalks before the sickle. Unlike the road, there is nowhere else to march when the fields fail.',
    weight: 25,
    harvestOnly: true,
    effects: {
      badHarvest: true,
      stores: -8,
      cohesion: -4,
    },
  },
  {
    id: 'raiders-know-home',
    title: 'Scouts on the ridge',
    narrative:
      'Horsemen watch the smoke of your permanent hearths from the limestone ridge. Raiders know where you sleep and where your grain sits.',
    weight: 25,
    requiresRaider: true,
    effects: {
      rivalStrength: 6,
      cohesion: -2,
    },
  },
];
