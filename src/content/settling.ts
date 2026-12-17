import type { SettlingConfig, SettlingContent } from './schema.ts';

export const RAW_SETTLING_CONFIG: SettlingConfig = {
  minPopulation: 70,
  minTurn: 16,
  minWater: 60,
  minGame: 50,
  minShelter: 40,
  maxDanger: 40,
  dropCooldown: 4,
};

export const RAW_SETTLING_CONTENT: SettlingContent = {
  title: 'A place to stay',
  pitch:
    '{presenter} drives a charred oak stake into the damp earth beside the fire. "The water here runs clear, the wild grain stands waist-high, and the children are tired of the pack-straps. Say the word, and we build walls that last."',
  votePassed:
    'The fire-circle murmurs, then settles into a grim, steady nod. The council will back your word if you lay down the packs here.',
  voteFailed:
    'The fire-circle breaks into sharp voices and turned backs. The council will not carry this for you: too many still hunger for the open road.',
  forcedPrefix: 'You overrule the council and plant the hearth-stone anyway.',
  dropped: 'You pull the stake from the earth. {tribe} will keep to the road for now.',
  stances: {
    forByMotivator: {
      kin: 'My kin have bled enough on the trails; here we can raise roofs for our children.',
      wealth: 'Granaries and stored grain outweigh a hunter’s luck on the steppe.',
      craft: 'Give us a place that stands, and we will raise walls, kilns, and real timber.',
      duty: 'A settled camp keeps the watch and the stores in order through every season.',
      faith: 'The ancestors have led us to this water; to pass it by is a slight.',
      tradition: 'A hearth that holds through winter keeps the old songs whole.',
      power: 'A chief with walls and storehouses rules more than a wandering camp.',
      recognition: 'Let our name be tied to a stronghold men speak of from afar.',
      glory: 'Even a spear-band needs a hearth to return to when the snows fall.',
    },
    againstByMotivator: {
      kin: 'If we stop here, raiders and sickness will know where to find our children.',
      wealth: 'Sitting behind mud walls leaves the rich herds to bolder bands.',
      craft: 'Digging ditches and piling mud is work for beasts, not free hands.',
      duty: 'A chief who stops moving forgets that the watch must stay sharp.',
      faith: 'The spirits walk with those who move; stone walls breed rot and pride.',
      tradition: 'Our fathers lived by the spear and the trail, not by digging in the dirt.',
      power: 'Walls trap a ruler with every rival who knows where he sleeps.',
      recognition: 'Who remembers a man who stayed behind a fence to count barley?',
      glory: 'No song remembers men who stayed behind a ditch to count barley.',
    },
    loyaltyFor: 'If you say the road ends at {place}, I will stand beside your stake.',
    grudgeAgainst: 'You ask us to trust your word for a lifetime when you have broken it before.',
  },
  outcomes: {
    none: 'Every hearth-fire stays lit. {tribe} lays down its packs and raises the first posts at {place}.',
    few: 'Before dawn, a handful of families pack their skins and slip down the trail as {clan}. The rest stay to build at {place}.',
    faction:
      'A whole faction turns its back on the stakes at {place} and marches off as {clan}, carrying bitter talk into the hills.',
    bitter:
      'Sharp words tear the camp in two. {clan} break away with spears and families alike, swearing never to share a hearth with {tribe} at {place}.',
  },
};
