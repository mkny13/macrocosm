import type { BriefingInput } from '../schema.ts';

type Office = BriefingInput['presenter'];
type OptionInput = BriefingInput['options'][number];

function buryOption(label: string, delegates: Office[], done: string): OptionInput {
  const memory = { presenterMemory: { kind: 'passed_over' as const, weight: 2 } };
  return {
    id: 'bury',
    label,
    clarity: 95,
    difficulty: 10,
    delegates,
    tempts: [],
    offends: ['craft'],
    success: memory,
    partial: memory,
    failure: memory,
    done,
  };
}

// Discovery pitches for tribal-era techs (#381).
// Each pitch is presented by the office whose agenda it fits; the player backs or buries it.
export const TRIBAL_PITCHES: BriefingInput[] = [
  {
    id: 'pitch-foraging-lore',
    era: 'tribal',
    title: 'Roots that feed, roots that kill',
    presenter: 'huntmaster',
    weight: 6,
    when: { minTurn: 2 },
    pitch: { tech: 'foraging-lore' },
    body: '{presenter} lays three bitter tubers and a handful of pale berries beside the fire. "Two children retched all night after the last foray; next frost, hunger will make us eat worse. Give me scouts and gatherers for a season to test every root and mark the poison from the bread."',
    options: [
      {
        id: 'back',
        label: 'Send the gatherers to map the wild roots.',
        clarity: 80,
        difficulty: 35,
        delegates: ['huntmaster', 'elder'],
        tempts: ['craft', 'duty', 'kin'],
        success: { techs: ['foraging-lore'], resources: { knowledge: -10, food: 5 } },
        partial: { resources: { knowledge: -6 } },
        failure: { resources: { knowledge: -8, population: -1 } },
        divert: { delegate: { power: 4 } },
        done: 'sent gatherers to test and record the wild roots',
      },
      buryOption(
        'Leave the roots to those who already know them.',
        ['huntmaster', 'elder'],
        'set aside the root-gathering proposal',
      ),
    ],
  },
  {
    id: 'pitch-pottery',
    era: 'tribal',
    title: 'Jars from the river mud',
    presenter: 'speaker',
    weight: 6,
    when: { minTurn: 2 },
    pitch: { tech: 'pottery' },
    body: '{presenter} turns a shard of red river-clay between clean fingers. "The hill-folk bake mud into hard jars that keep mice and damp from their winter grain. Half our stores rot before the thaw—let me set hands to the kiln and see what we can trade besides."',
    options: [
      {
        id: 'back',
        label: 'Set hands to shaping and firing clay jars.',
        clarity: 75,
        difficulty: 40,
        delegates: ['speaker', 'elder'],
        tempts: ['wealth', 'craft', 'recognition'],
        success: { techs: ['pottery'], resources: { knowledge: -12 } },
        partial: { resources: { knowledge: -8 } },
        failure: { resources: { knowledge: -10, cohesion: -2 } },
        divert: { delegate: { power: 4 } },
        done: 'set the camp to shaping and firing clay jars',
      },
      buryOption(
        'We have woven baskets enough; leave the mud.',
        ['speaker', 'elder'],
        'turned down the firing of clay jars',
      ),
    ],
  },
  {
    id: 'pitch-agriculture',
    era: 'tribal',
    title: 'Furrows by the ash-heap',
    presenter: 'huntmaster',
    weight: 6,
    when: { minTurn: 2 },
    pitch: { tech: 'agriculture' },
    body: '{presenter} drops wild emmer seed into a scraped furrow by the ash-heap. "The herds thin every year, {leader}, and the old camps where seed fell thickest grow back tall without us. Spare grain and hands to sow a valley plot, and we need not starve when the gazelle turn away."',
    options: [
      {
        id: 'back',
        label: 'Spare seed and hands to sow a plot.',
        clarity: 65,
        difficulty: 50,
        delegates: ['huntmaster', 'elder'],
        tempts: ['craft', 'power', 'kin'],
        success: { techs: ['agriculture'], resources: { knowledge: -15, food: -10 } },
        partial: { resources: { knowledge: -10, food: -10 } },
        failure: { resources: { food: -15, cohesion: -3 } },
        divert: { delegate: { power: 5 } },
        done: 'set hands to clearing and sowing a valley plot',
      },
      buryOption(
        'A band that stays in one place waits to be slaughtered.',
        ['huntmaster', 'elder'],
        'refused to tie the band to sown plots',
      ),
    ],
  },
  {
    id: 'pitch-bronze',
    era: 'tribal',
    title: 'Blades that do not chip',
    presenter: 'warleader',
    weight: 6,
    when: { minTurn: 2 },
    pitch: { tech: 'bronze' },
    body: '{presenter} tosses a snapped flint spearhead at {leader}\'s feet. "Our raiders laugh at stone that shatters on bone. Give me charcoal, green rock, and bellows-men to smelt hard bronze, and our spears will bite through their shields."',
    options: [
      {
        id: 'back',
        label: 'Build the furnace and smelt bronze blades.',
        clarity: 70,
        difficulty: 50,
        delegates: ['warleader', 'huntmaster'],
        tempts: ['glory', 'power', 'craft'],
        success: { techs: ['bronze'], resources: { knowledge: -15, food: -5 } },
        partial: { resources: { knowledge: -10 } },
        failure: { resources: { knowledge: -10, cohesion: -3 } },
        divert: { delegate: { power: 6 } },
        done: 'built the smelting pit for bronze blades',
      },
      buryOption(
        'Flint has bled our enemies well enough.',
        ['warleader', 'huntmaster'],
        'dismissed the call for bronze blades',
      ),
    ],
  },
  {
    id: 'pitch-oral-law',
    era: 'tribal',
    title: 'The recited law',
    presenter: 'elder',
    weight: 6,
    when: { minTurn: 2 },
    pitch: { tech: 'oral-law' },
    body: '{presenter} strikes their staff once against the hearthstone. "Every quarrel now ends in blood or whispering because the young twist the ancestors\' words to suit themselves. Let me bind the old judgments into spoken law recited at every fire, or {tribe} will split before the year is out."',
    options: [
      {
        id: 'back',
        label: 'Bind the judgments into recited law.',
        clarity: 75,
        difficulty: 45,
        delegates: ['elder', 'speaker'],
        tempts: ['tradition', 'duty', 'power'],
        success: { techs: ['oral-law'], resources: { knowledge: -15, cohesion: 4 } },
        partial: { resources: { knowledge: -10, cohesion: 1 } },
        failure: { resources: { knowledge: -10, cohesion: -2 } },
        divert: { delegate: { power: 5 } },
        done: 'gathered the council to bind the recited law',
      },
      buryOption(
        'Custom needs no fixed verses; we judge as each fire burns.',
        ['elder', 'speaker'],
        'declined to fix the custom into recited law',
      ),
    ],
  },
];
