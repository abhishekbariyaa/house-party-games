import { useState } from 'react';
import { Copy, Check, Users, Play } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { GAME_LIMITS } from '../../utils/gameRules';
import { GAME_ART, type PartyGame } from '../../utils/gameArt';
import { GameArtwork } from '../arcade/GameArtwork';
import { LeaveRoomButton } from '../arcade/LeaveRoomButton';

export function LobbyView() {
  const { room, localPlayer, startGame, goHome, selectedGameType } = useGameStore();
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  if (!room) return null;

  const isHost = localPlayer.isHost;
  const game = (room.plannedGame || selectedGameType) as PartyGame | null;
  const gameName = game && GAME_ART[game] ? GAME_ART[game].name : 'Game';
  const [min, max] = (game && GAME_LIMITS[game]) || [2, 12];
  const connected = room.players.filter(p => p.isConnected && !p.isAFK).length;
  const canStart = Boolean(game && GAME_ART[game]) && connected >= min && connected <= max;
  const needed = Math.max(0, min - connected);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.roomCode);
      setCopied(true);
      setCopyFailed(false);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyFailed(true);
    }
  };

  if (!isHost && !room.players.some(p => p.isHost)) return <div className="party-lobby connecting">
    <h1>Connecting to room</h1><p role="status">Looking for the host of {room.roomCode}…</p>
    <button type="button" className="paper-button" onClick={goHome}>Cancel</button>
  </div>;

  return <div className="party-lobby">
    <header className="party-screen-heading">
      <div><h1>{gameName} lobby</h1></div>
      <LeaveRoomButton id="leave-room-btn" />
    </header>
    <div className="party-lobby-grid">
      <section className="party-room-panel" aria-label="Room code">
        {game && GAME_ART[game] && <div className="party-room-art"><GameArtwork game={game} /></div>}
        <div className="party-room-code">
          <div><span className="party-kicker">ROOM CODE</span><strong>{room.roomCode}</strong></div>
          <button type="button" id="copy-room-code" className="paper-button" onClick={copyCode}>
            {copied ? <Check size={17} /> : <Copy size={17} />}{copied ? 'Copied' : 'Copy code'}
          </button>
        </div>
        {copyFailed && <p role="alert" className="party-copy-error">Could not copy. Share the code shown above.</p>}
      </section>
      <section className="party-players-panel" aria-label="Players">
        <div className="party-players-heading"><h2><Users size={21} /> Players</h2><span>{connected} / {max} connected</span></div>
        <div className="party-player-list">
          {room.players.map(p => <div className="party-player" key={p.id}>
            <span className="party-player-avatar" style={{ backgroundColor: p.color + '25', borderColor: p.color }}>{p.avatar}</span>
            <div><strong>{p.name}</strong><small>{!p.isConnected ? 'Disconnected' : p.isAFK ? 'Away' : p.isHost ? 'Host' : 'Ready'}{p.id === localPlayer.id ? ' · You' : ''}</small></div>
          </div>)}
        </div>
        {needed > 0 && <p role="status" className="party-waiting">Waiting for {needed} more {needed === 1 ? 'player' : 'players'}. Minimum {min} to start.</p>}
      </section>
    </div>
    <footer className="party-lobby-footer">
      {isHost ? <button type="button" id="start-game-btn" className="paper-button ink-button" disabled={!canStart} onClick={() => game && startGame(game)}>
        <Play size={17} /> {canStart ? `Start ${gameName}` : connected > max ? `Maximum ${max} players` : `Need ${needed} more ${needed === 1 ? 'player' : 'players'}`}
      </button> : <p role="status">Waiting for the host to start the game.</p>}
    </footer>
  </div>;
}
