import React, { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useGameStore, type AppScreen } from './store/gameStore';
import { HomeView, PartyMark } from './components/views/HomeView';
import { SetupView } from './components/views/SetupView';
import { LobbyView } from './components/views/LobbyView';
import { PhaseGuide } from './components/arcade/PhaseGuide';
import { LeaveRoomButton } from './components/arcade/LeaveRoomButton';
import { roundPauseReason } from './utils/gameRules';

const GameDetailView = lazy(() => import('./components/views/GameDetailView').then((m) => ({ default: m.GameDetailView })));
const ChameleonView = lazy(() => import('./components/views/ChameleonView').then((m) => ({ default: m.ChameleonView })));
const WavelengthView = lazy(() => import('./components/views/WavelengthView').then((m) => ({ default: m.WavelengthView })));
const FakinItView = lazy(() => import('./components/views/FakinItView').then((m) => ({ default: m.FakinItView })));
const HotTakesView = lazy(() => import('./components/views/HotTakesView').then((m) => ({ default: m.HotTakesView })));
const ReceiptView = lazy(() => import('./components/views/ReceiptView').then((m) => ({ default: m.ReceiptView })));

const screenOrder: Record<AppScreen, number> = { HOME: 0, GAME_DETAIL: 1, SETUP: 2, LOBBY: 3, PLAYING: 4 };

// Capture direction on mount so room updates cannot change an in-flight entrance.
function ScreenSurface({ screen, previous, keyboard, children }: { screen: AppScreen; previous: AppScreen | null; keyboard: boolean; children: React.ReactNode }) {
  const [direction] = useState(() => keyboard ? 'instant' : previous === null ? 'initial' : screenOrder[screen] < screenOrder[previous] ? 'back' : 'forward');
  return <div data-direction={direction} className={`party-screen-body ${screen === 'PLAYING' ? 'party-play-content' : ''}`}>{children}</div>;
}

// Keep the game mounted across phase changes so timers and input state survive.
function PhaseSurface({ phase, children }: { phase: string; children: React.ReactNode }) {
  const surface = useRef<HTMLDivElement>(null);
  const previousPhase = useRef(phase);

  useLayoutEffect(() => {
    if (previousPhase.current === phase) return;
    previousPhase.current = phase;
    const element = surface.current;
    if (!element?.animate) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const animation = element.animate(
      reduced
        ? [{ opacity: 0.96 }, { opacity: 1 }]
        : [{ opacity: 0.9, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: 180, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
    );
    return () => animation.cancel();
  }, [phase]);

  return <div ref={surface} className="party-game-stage relative min-h-0 w-full flex-1 overflow-y-auto">{children}</div>;
}

const InGameStatusBar: React.FC = () => {
  const { room, localPlayer } = useGameStore();
  if (!room) return null;

  const totalScore = localPlayer.score;

  return (
    <header
      className="w-full px-4 py-2.5 flex items-center justify-between shrink-0 border-b border-white/[0.07] bg-[#14141E]/60 backdrop-blur-md z-20"
    >
      <div className="flex items-center gap-2.5">
        <div
          className="w-7 h-7 rounded-xl flex items-center justify-center text-sm shadow-sm transition-transform"
          style={{
            background: localPlayer.color + '25',
            border: `1.5px solid ${localPlayer.color}`,
            boxShadow: `0 0 12px ${localPlayer.color}30`
          }}
        >
          {localPlayer.avatar}
        </div>
        <div className="flex flex-col">
          <span className="text-xs font-extrabold text-white tracking-tight leading-none uppercase">
            {localPlayer.name}
          </span>
          <span className="text-[10px] text-white/40 font-medium leading-tight mt-0.5">
            {localPlayer.isHost ? 'Host' : 'Player'} · #{room.roomCode}
          </span>
        </div>
      </div>

      {/* Ticket counter pill */}
      <div className="flex items-center gap-2">
      <div
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10 shadow-inner"
      >
        <span className="text-xs select-none" aria-hidden>🎟️</span>
        <span className="text-xs font-black tracking-tight text-amber-300 font-mono">
          {totalScore}
        </span>
        <span className="text-[9px] uppercase font-bold text-white/40 tracking-wider">
          pts
        </span>
      </div>
      <LeaveRoomButton game iconOnly />
      </div>
    </header>
  );
};

const renderGame = (activeGame: string) => {
  switch (activeGame) {
    case 'CHAMELEON': return <ChameleonView />;
    case 'WAVELENGTH': return <WavelengthView />;
    case 'FAKIN_IT': return <FakinItView />;
    case 'HOT_TAKES': return <HotTakesView />;
    case 'RECEIPT': return <ReceiptView />;
    default: return <LobbyView />;
  }
};

export const App: React.FC = () => {
  const { appScreen, room, navigateTo, devPerspectiveId, hostDisconnected, networkError, reconnectRoom, localPlayer, resetToLobby, goHome } = useGameStore();
  const activeGame = room?.activeGame;
  const previousScreen = useRef<AppScreen | null>(null);
  const keyboardInput = useRef(false);

  useLayoutEffect(() => { previousScreen.current = appScreen; keyboardInput.current = false; }, [appScreen]);

  useEffect(() => {
    if (useGameStore.getState().room) useGameStore.getState().reconnectRoom();
  }, []);

  // Sync screen when room changes externally (guest receives host broadcast)
  useEffect(() => {
    if (!activeGame) return;
    if (activeGame !== 'LOBBY' && appScreen === 'LOBBY') {
      navigateTo('PLAYING');
    } else if (activeGame === 'LOBBY' && appScreen === 'PLAYING') {
      navigateTo('LOBBY');
    }
  }, [activeGame, appScreen, navigateTo]);

  const renderScreen = () => {
    switch (appScreen) {
      case 'HOME':        return <HomeView />;
      case 'GAME_DETAIL': return <GameDetailView />;
      case 'SETUP':       return <SetupView />;
      case 'LOBBY':       return <LobbyView />;
      case 'PLAYING':
        if (!room) { navigateTo('HOME'); return null; }
        const pauseReason = roundPauseReason(room);
        return (
          <>
            <InGameStatusBar />
            {!pauseReason && room.activeGame !== 'RECEIPT' && !room.roundPlayerIds?.includes(localPlayer.id) ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                <h1 className="text-2xl font-black text-white">Watching this round</h1>
                <p role="status" className="text-sm text-white/75">You can join when the host starts the next round.</p>
              </div>
            ) : pauseReason ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center">
                <h1 className="text-2xl font-black text-white">Round paused</h1>
                <p role="status" className="text-sm leading-relaxed text-white/75">{pauseReason}</p>
                {localPlayer.isHost && <button type="button" onClick={resetToLobby} className="min-h-11 rounded-xl bg-indigo-600 px-5 font-bold text-white">Return to lobby</button>}
              </div>
            ) : <>
            <div key={`${room.activeGame}-${room.roundNumber}-${room.phase}`} className="party-phase-guide">
              <PhaseGuide room={room} player={room.players.find((p) => p.id === devPerspectiveId) || localPlayer} />
            </div>
            <PhaseSurface phase={`${room.activeGame}-${room.roundNumber}-${room.phase}`}>
              <React.Fragment key={`${room.activeGame}-${room.roundNumber}-${devPerspectiveId || ''}`}>
                {renderGame(room.activeGame)}
              </React.Fragment>
            </PhaseSurface>
            </>}
          </>
        );
      default:
        return <HomeView />;
    }
  };

  return (
    <div
      className="w-full h-[100dvh] flex items-center justify-center overflow-hidden relative"
    >
      <main
        onKeyDownCapture={() => { keyboardInput.current = true; }}
        onPointerDownCapture={() => { keyboardInput.current = false; }}
        className={`party-app-shell ${appScreen === 'HOME' ? 'party-home-shell' : appScreen === 'PLAYING' ? 'party-play-shell' : appScreen === 'GAME_DETAIL' ? 'party-paper-shell party-detail-shell' : appScreen === 'SETUP' ? 'party-paper-shell party-setup-shell' : 'party-paper-shell party-lobby-shell'}`}
        aria-label="HouseParty Arcade"
      >
        {appScreen !== 'HOME' && <header className="party-topbar">
          <div className="party-topbar-inner">
            <div className="party-brand"><PartyMark /><span>HouseParty</span></div>
            <span className="party-location">{appScreen === 'GAME_DETAIL' ? 'Game guide' : appScreen === 'SETUP' ? 'Room setup' : appScreen === 'LOBBY' ? `Lobby · ${room?.roomCode || ''}` : `Playing · ${room?.roomCode || ''}`}</span>
          </div>
        </header>}
        <ScreenSurface key={appScreen} screen={appScreen} previous={previousScreen.current} keyboard={keyboardInput.current}>
        {networkError && <div role="alert" className="party-connection-note">
          <span>{networkError}</span>
          <button type="button" className="paper-button" onClick={() => {
            if (room) goHome();
            else useGameStore.setState({ networkError: null });
          }}>{room ? 'Leave room' : 'Dismiss'}</button>
        </div>}
        {hostDisconnected && room && (
          <div role="alert" className="shrink-0 border-b border-amber-400/30 bg-amber-950 px-4 py-3 text-sm text-amber-100">
            <p className="font-bold">Host disconnected</p>
            <p className="mt-1 text-xs">The game will resume when the host reconnects.</p>
            <div className="mt-2 flex gap-3 text-xs font-bold">
              <button type="button" onClick={reconnectRoom} className="min-h-11 rounded-lg bg-amber-200 px-3 text-amber-950">Reconnect</button>
              <LeaveRoomButton />
            </div>
          </div>
        )}
        <Suspense fallback={<div role="status" className="flex flex-1 items-center justify-center text-sm">Loading game…</div>}>
          {renderScreen()}
        </Suspense>
        </ScreenSurface>
      </main>
    </div>
  );
};

export default App;
