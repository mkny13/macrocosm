import type { JourneyContent } from './schema.ts';

export const RAW_JOURNEY_CONTENT: JourneyContent = {
  foodCost: 5,
  departPlace:
    'You leave {regent} holding the seat at {home} and ride for {target} to see the ground with your own eyes.',
  departClan:
    'You leave {regent} holding the seat at {home} and ride out to face {target} in person.',
  returnHome: 'You ride back through the gates of {home}; {regent} steps down from the high seat.',
  returnEarly:
    'You cut the road short and ride back to {home}; {regent} yields the seat before your boots are dry.',
  scribeFraming: {
    flattering:
      'The scribe’s clay tablet is neat and reassuring: {regent} reports the hearths warm, the bins full, and the people content.',
    alarmist:
      'The scribe’s hand trembles across the tablet: {regent} warns of thin baskets, restless fires, and shadows beyond the ditch.',
    loyal:
      'The scribe’s tally arrives a beat behind the road, setting down what {regent} saw at {home} without ornament.',
  },
  regentActions: {
    steady: '{regent} kept the council in order and steadied the fires in your absence.',
    skim: '{regent} quietly drew from the stores for their own household while the gate was yours.',
    ambition: '{regent} spoke from your seat as though the title already sat on their shoulders.',
    sow: '{regent} ordered {plots} plots sown while you were on the road.',
    coupWarning:
      'Word reaches the road that {regent} has barred the hall and will not give back the seat.',
  },
};
