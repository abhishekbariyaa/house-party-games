import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, LogIn } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { GAME_LIMITS } from '../../utils/gameRules';
import { GameArtwork } from '../arcade/GameArtwork';
import { GAME_ART, type PartyGame } from '../../utils/gameArt';

const games = Object.keys(GAME_ART) as PartyGame[];

export function PartyMark() {
  return <svg viewBox="0 0 40 40" className="party-mark" aria-hidden="true">
    <path d="M4 9l22-6 11 8-3 22-22 5-9-9z" fill="#f4794f" stroke="#27231f" strokeWidth="2.5" strokeLinejoin="round" />
    <path d="M4 9l10 9 23-7M14 18l-2 20" fill="none" stroke="#27231f" strokeWidth="2.5" />
    <g fill="#27231f"><ellipse cx="17" cy="9" rx="3" ry="1.8" /><ellipse cx="25" cy="10" rx="3" ry="1.8" />
      <ellipse cx="24" cy="23" rx="2.5" ry="3" /><ellipse cx="29" cy="29" rx="2.5" ry="3" /><ellipse cx="8" cy="23" rx="2" ry="3" /></g>
  </svg>;
}

export const HomeView = () => {
  const { selectGameForDetail, navigateTo, setSetupMode } = useGameStore();
  const [active, setActive] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const destination = useRef<number | null>(null);
  const select = (index: number) => {
    const next = (index + games.length) % games.length;
    const el = track.current;
    if (!el) return;
    destination.current = Math.abs(el.scrollLeft - next * el.clientWidth) < 2 ? null : next;
    setActive(next);
    el.scrollTo({ left: next * el.clientWidth, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
  const onScroll = () => {
    const el = track.current;
    if (!el?.clientWidth) return;
    const index = Math.max(0, Math.min(games.length - 1, Math.round(el.scrollLeft / el.clientWidth)));
    if (destination.current !== null) {
      if (Math.abs(el.scrollLeft - destination.current * el.clientWidth) < 2) destination.current = null;
      return;
    }
    setActive(index);
  };
  const join = () => { setSetupMode('JOIN'); navigateTo('SETUP'); };

  return <div className="party-home">
    <header className="party-topbar"><div className="party-topbar-inner">
      <div className="party-brand"><PartyMark /><span>HouseParty</span></div>
      <button type="button" className="paper-button join-top" onClick={join}><LogIn size={18} /> Join a room</button>
    </div></header>
    <div className="party-home-content">
      <div className="party-heading"><h1>Pick a party game.</h1>
        <p className="party-heading-note">Choose a game to see how to play.</p></div>
      <div className="party-picker">
        <section className="party-feature" aria-label="Featured games" aria-roledescription="carousel">
          <div className="party-track" ref={track} onScroll={onScroll} onWheel={() => { destination.current = null; }} onTouchStart={() => { destination.current = null; }}
            tabIndex={0} aria-label="Browse games with arrow keys" onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); select(active + (e.key === 'ArrowRight' ? 1 : -1)); }
            }}>
            {games.map((game, index) => {
              const info = GAME_ART[game];
              const [min, max] = GAME_LIMITS[game]!;
              return <article key={game} className="party-slide" aria-hidden={active !== index} inert={active !== index}>
                <div className="party-art-frame"><GameArtwork game={game} /></div>
                <div className="party-feature-info"><div><p className="party-kicker">{min}–{max} PLAYERS</p><h2>{info.name}</h2><p>{info.description}</p></div>
                  <button type="button" id={`game-card-${game.toLowerCase()}`} className="paper-button ink-button" onClick={() => selectGameForDetail(game)}>
                    View game <ArrowUpRight size={18} />
                  </button>
                </div>
              </article>;
            })}
          </div>
          <div className="party-carousel-controls">
            <div className="party-dots" aria-label="Choose a game">{games.map((game, i) =>
              <button key={game} type="button" aria-label={`Show ${GAME_ART[game].name}`} aria-current={i === active ? 'true' : undefined}
                className={i === active ? 'selected' : ''} onClick={() => select(i)}><span /></button>)}
            </div>
            <span className="party-count" aria-live="polite">{active + 1} / {games.length}</span>
            <div className="party-arrows"><button type="button" aria-label="Previous game" onClick={() => select(active - 1)}><ArrowLeft size={18} /></button>
              <button type="button" aria-label="Next game" onClick={() => select(active + 1)}><ArrowRight size={18} /></button></div>
          </div>
        </section>
        <aside className="party-library" aria-label="All games">
          <div className="party-library-heading"><h2>Game shelf</h2><span>{games.length} games</span></div>
          <div className="party-shelf-list">{games.map((game, i) => {
            const info = GAME_ART[game]; const [min, max] = GAME_LIMITS[game]!;
            return <button type="button" key={game} className={`party-shelf-item ${i === active ? 'is-selected' : ''}`} aria-label={`View ${info.name}`} onClick={() => selectGameForDetail(game)}>
              <span className="party-thumb" aria-hidden="true" style={{ backgroundColor: info.color }}><GameArtwork game={game} /></span>
              <span className="party-shelf-text"><strong>{info.name}</strong><small>{min}–{max} players</small></span>
              <ArrowRight size={18} aria-hidden />
            </button>;
          })}</div>
        </aside>
      </div>
    </div>
  </div>;
};
