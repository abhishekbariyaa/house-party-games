import { useGameStore } from '../../store/gameStore';

export function RoundReady({ onStart, startLabel }: { onStart: () => void; startLabel: string }) {
  const { room, localPlayer, devPerspectiveId, dispatchIntent } = useGameStore();
  if (!room) return null;
  const ids = room.roundPlayerIds || [];
  const ready = room.roundReadyIds || [];
  const me = devPerspectiveId || localPlayer.id;
  const allReady = ids.length > 0 && ids.every((id) => ready.includes(id));

  return (
    <div className="flex shrink-0 flex-col gap-2">
      <p role="status" className="text-center text-sm font-semibold text-white/75">{ids.filter((id) => ready.includes(id)).length} of {ids.length} ready</p>
      <button type="button" disabled={ready.includes(me)} onClick={() => dispatchIntent('MARK_READY')}
        className="min-h-11 rounded-xl border border-white/20 bg-white/10 px-4 font-bold text-white disabled:text-white/55">
        {ready.includes(me) ? 'Ready ✓' : 'I’ve seen my role'}
      </button>
      {localPlayer.isHost && <button type="button" disabled={!allReady} onClick={onStart}
        className="min-h-11 rounded-xl bg-indigo-600 px-4 font-bold text-white disabled:bg-white/10 disabled:text-white/50">
        {startLabel}
      </button>}
    </div>
  );
}
