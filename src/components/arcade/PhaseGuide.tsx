import type { Player, RoomPhase, RoomState } from '../../types/game';

const gameNames: Record<string, string> = {
  CHAMELEON: 'Chameleon', WAVELENGTH: 'Wavelength', FAKIN_IT: "Fakin’ It", HOT_TAKES: 'Hot Seat',
};
const phaseNames: Partial<Record<RoomPhase, string>> = {
  DEAL: 'Private roles', ACTION: 'Play', DISCUSSION: 'Discuss', VOTING: 'Vote', REVEAL: 'Results',
};

export function PhaseGuide({ room, player }: { room: RoomState; player: Player }) {
  const gs = room.gameState;
  const id = player.id;
  let instruction = '';
  if (room.phase === 'DEAL') instruction = 'Reveal your role privately, then tap “I’ve seen my role”.';
  if (room.phase === 'ACTION') {
    if (room.activeGame === 'CHAMELEON') instruction = gs?.speakerOrder?.[gs.currentSpeakerIndex] === id
      ? 'Say one clue word aloud, then pass to the next player.' : 'Listen to each player’s clue. Look for the Chameleon.';
    if (room.activeGame === 'WAVELENGTH') instruction = gs?.psychicId === id
      ? 'Look at your target and send a clue for the room.' : 'Wait for the Psychic’s clue, then tune your dial.';
    if (room.activeGame === 'FAKIN_IT') instruction = 'Get ready. Perform your action together when GO appears.';
    if (room.activeGame === 'HOT_TAKES') instruction = gs?.speakerId === id
      ? 'Argue your secret position out loud.' : 'Listen for clues about whether the speaker believes it.';
  }
  if (room.phase === 'DISCUSSION') instruction = 'Discuss what you saw. Who seemed unsure?';
  if (room.phase === 'VOTING') {
    if (room.activeGame === 'WAVELENGTH') instruction = gs?.psychicId === id
      ? 'Watch the room tune in. Each listener must lock their guess.' : 'Move the dial to match the clue, then lock your guess.';
    else if (room.activeGame === 'HOT_TAKES') instruction = gs?.speakerId === id
      ? 'The audience is deciding whether you were bluffing.' : 'Vote on whether the speaker was truthful.';
    else instruction = 'Discuss with the group, then vote for the player you suspect.';
  }
  if (room.phase === 'REVEAL') instruction = room.activeGame === 'CHAMELEON' && gs?.chameleonCaught && !gs?.chameleonGuess
    ? (gs.chameleonId === id ? 'You were caught. Guess the secret word before time runs out.' : 'The Chameleon gets one chance to guess the word.')
    : 'See the result and points. The host can start another round.';
  if (!instruction) return null;
  const phase = phaseNames[room.phase];
  return (
    <section aria-label="Current round instructions" className="shrink-0 border-b border-white/10 bg-indigo-500/10 px-4 py-2.5">
      <p className="text-xs font-bold text-indigo-300">{gameNames[room.activeGame]} · Round {room.roundNumber} · {phase}</p>
      <p className="mt-1 text-sm font-semibold leading-snug text-white">{instruction}</p>
    </section>
  );
}
