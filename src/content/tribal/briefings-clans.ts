import { JOIN_REQUEST_WORDING } from '../clans.ts';
import type { BriefingInput } from '../schema.ts';

// "{clan} asks to join": the band is asked to take in a neighbouring clan and give
// their chief a council seat (#239). Opened by the engine at season end (see
// src/engine/season.ts), never drawn at random: `joinRequest` keeps it out of
// `eligible()` and the player can only answer it while it is pending. The text
// names the clan ({clan}, resolved from the pending's clanId) but never reveals
// the clan's true feeling.
export const CLAN_JOIN_REQUEST: BriefingInput = {
  id: 'clan-join-request',
  era: 'tribal',
  title: '{clan} asks to join',
  presenter: 'speaker',
  weight: 1,
  once: false,
  joinRequest: true,
  body: JOIN_REQUEST_WORDING.body,
  options: [
    {
      id: 'accept',
      label: JOIN_REQUEST_WORDING.acceptLabel,
      clarity: 100,
      difficulty: 0,
      delegates: ['speaker', 'elder'],
      tempts: ['kin', 'power'],
      success: {},
      partial: {},
      failure: {},
      done: JOIN_REQUEST_WORDING.acceptDone,
    },
    {
      id: 'refuse',
      label: JOIN_REQUEST_WORDING.refuseLabel,
      clarity: 100,
      difficulty: 0,
      delegates: ['speaker', 'warleader'],
      tempts: ['power', 'tradition'],
      offends: ['kin', 'duty'],
      success: {},
      partial: {},
      failure: {},
      done: JOIN_REQUEST_WORDING.refuseDone,
    },
  ],
};
