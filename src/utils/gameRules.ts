import type { GameType, RoomState } from '../types/game';

export const GAME_LIMITS: Partial<Record<GameType, readonly [number, number]>> = {
  CHAMELEON: [3, 12], WAVELENGTH: [2, 15], FAKIN_IT: [3, 10], HOT_TAKES: [2, 12],
};

export function roundPauseReason(room: RoomState): string | null {
  if (room.activeGame === 'LOBBY' || room.activeGame === 'RECEIPT' || room.phase === 'REVEAL') return null;
  const ids = room.roundPlayerIds;
  if (!ids?.length) return 'This round has no player list. Return to the lobby to start again.';
  const missing = ids.map((id) => room.players.find((p) => p.id === id)).filter((p) => !p || !p.isConnected || p.isAFK);
  if (missing.length) {
    const names = missing.map((p) => p?.name || 'A player').join(', ');
    return `${names} ${missing.length === 1 ? 'is' : 'are'} disconnected or away. Wait for them to return, or restart from the lobby.`;
  }
  return null;
}

export function updateRoundPause(room: RoomState, now = Date.now()): RoomState {
  const reason = roundPauseReason(room);
  if (reason && !room.pausedAt) return { ...room, pausedAt: now };
  if (!reason && room.pausedAt) {
    const elapsed = Math.max(0, now - room.pausedAt);
    const gameState = room.gameState?.countdownEndAt
      ? { ...room.gameState, countdownEndAt: room.gameState.countdownEndAt + elapsed }
      : room.gameState;
    return { ...room, pausedAt: null, timerEndAt: room.timerEndAt ? room.timerEndAt + elapsed : null, gameState };
  }
  return room;
}

// A tie has no unique winner. The hidden player escapes in that case.
export function uniqueMostVoted(votes: Record<string, string>): string | null {
  const counts = new Map<string, number>();
  for (const target of Object.values(votes)) counts.set(target, (counts.get(target) || 0) + 1);
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  return ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1]) ? ranked[0][0] : null;
}
