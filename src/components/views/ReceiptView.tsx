import { useEffect } from 'react';
import { Home, Trophy, Skull, Target } from 'lucide-react';
import { celebrate } from '../../utils/celebrate';
import { useGameStore } from '../../store/gameStore';
import { soundFX } from '../../utils/audio';

export function ReceiptView() {
  const { room, localPlayer, resetToLobby } = useGameStore();
  useEffect(() => {
    soundFX.ticketPrint();
    celebrate({ particleCount: 80, spread: 90, origin: { y: 0.5 } });
  }, []);
  if (!room) return null;
  const players = [...room.players].sort((a, b) => b.score - a.score);
  const champion = players[0];
  const deceiver = [...players].sort((a, b) => b.stats.bluffsWon - a.stats.bluffsWon)[0];
  const target = [...players].sort((a, b) => b.stats.timesFooled - a.stats.timesFooled)[0];

  return <section className="party-results">
    <header><p className="party-kicker">ROOM {room.roomCode} · {room.roundNumber} ROUNDS</p><h1>Party results</h1></header>
    <div className="party-results-grid">
      <div>
        <div className="party-champion"><Trophy size={28} /><div><span>Grand champion</span><strong>{champion?.avatar} {champion?.name}</strong></div><b>{champion?.score} pts</b></div>
        <div className="party-awards">
          <div><Skull size={19} /><span>Master deceiver</span><strong>{deceiver?.name}</strong><small>{deceiver?.stats.bluffsWon} bluffs won</small></div>
          <div><Target size={19} /><span>Easy target</span><strong>{target?.name}</strong><small>Fooled {target?.stats.timesFooled} times</small></div>
        </div>
      </div>
      <section className="party-leaderboard"><h2>Leaderboard</h2><ol>
        {players.map((p, i) => <li key={p.id}><span>{i + 1}. {p.avatar} {p.name}</span><b>{p.score} pts</b></li>)}
      </ol></section>
    </div>
    <footer>{localPlayer.isHost ? <button type="button" className="paper-button ink-button" onClick={resetToLobby}><Home size={17} /> Return to lobby</button> :
      <p role="status">Waiting for the host to return to the lobby.</p>}</footer>
  </section>;
}
