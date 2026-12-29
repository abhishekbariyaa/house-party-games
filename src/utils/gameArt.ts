import type { GameType } from '../types/game';

export const GAME_ART = {
  CHAMELEON: { name: 'Chameleon', description: 'Give a clue. Find the hidden spy.', color: '#c4b3f4', ink: '#514197' },
  WAVELENGTH: { name: 'Wavelength', description: 'Send a clue across the spectrum.', color: '#86cde5', ink: '#146987' },
  FAKIN_IT: { name: 'Fakin’ It', description: 'Spot who’s faking the move.', color: '#f9a384', ink: '#a54332' },
  HOT_TAKES: { name: 'Hot Seat', description: 'Can you tell truth from bluff?', color: '#a8d6ad', ink: '#28694c' },
} satisfies Partial<Record<GameType, { name: string; description: string; color: string; ink: string }>>;
export type PartyGame = keyof typeof GAME_ART;
