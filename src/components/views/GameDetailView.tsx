import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import type { GameType } from '../../types/game';
import { RuleIllustration } from '../arcade/RuleIllustration';
import { GAME_ART, type PartyGame } from '../../utils/gameArt';

interface TutorialStep {
  title: string;
  body: string;
}

interface GameInfo {
  name: string;
  players: string;
  steps: TutorialStep[];
}

const GAME_INFO: Record<GameType, GameInfo> = {
  CHAMELEON: {
    name: 'Chameleon',
    players: 'Min: 3 · Max: 12 players',
    steps: [
      {
        title: 'Deal the roles',
        body: 'Everyone gets the category. Everyone except the Chameleon also sees the secret word in the grid.',
      },
      {
        title: 'Give a clue',
        body: 'Going around the room, each player says ONE clue word that hints at the secret word without being too obvious.',
      },
      {
        title: 'Vote & debate',
        body: 'After everyone speaks, discuss and vote on who you think is the Chameleon trying to blend in.',
      },
      {
        title: 'Sudden death',
        body: 'Caught Chameleon? They get 15 seconds to guess the secret word and steal the win. Outsmart everyone!',
      },
    ],
  },
  WAVELENGTH: {
    name: 'Wavelength',
    players: 'Min: 2 · Max: 15 players',
    steps: [
      {
        title: 'Secret target',
        body: 'The Psychic privately sees where the target sits on a spectrum, such as cold to hot.',
      },
      {
        title: 'Give one clue',
        body: 'The Psychic sends a short clue that describes where the target lands.',
      },
      {
        title: 'Tune your dial',
        body: 'Everyone else drags their dial to where they think the clue word points on the spectrum.',
      },
      {
        title: 'Score points',
        body: 'Each listener earns more tickets for a closer guess. The Psychic earns a bonus when everyone locks in and the average is close.',
      },
    ],
  },
  FAKIN_IT: {
    name: "Fakin' It",
    players: 'Min: 3 · Max: 10 players',
    steps: [
      {
        title: 'Get your prompt',
        body: 'Everyone except the Faker gets the same physical prompt. The Faker sees the action type and has to improvise.',
      },
      {
        title: 'Act simultaneously',
        body: 'On GO, everyone performs the action at the same time (raise your hand, stand up, point at someone...).',
      },
      {
        title: 'Faker must improvise',
        body: 'The Faker has no idea what the prompt is. They must watch others and react naturally without getting caught!',
      },
      {
        title: 'Vote the faker out',
        body: 'Discuss who looked confused and vote them out. Faker survives = they win big. Caught = everyone else scores!',
      },
    ],
  },
  HOT_TAKES: {
    name: 'Hot Seat',
    players: 'Min: 2 · Max: 12 players',
    steps: [
      {
        title: 'Take the hot seat',
        body: 'One player sits in the Hot Seat and receives a spicy opinion statement to rant about.',
      },
      {
        title: 'Truth or Devil\'s Advocate?',
        body: 'Secretly, are they speaking their genuine truth 💚 or playing devil\'s advocate 🔴 for a position they hate?',
      },
      {
        title: 'Rant for 45 seconds',
        body: 'The speaker defends the statement passionately. Audience reacts live: 🚨 Suspicious, 🔥 Spicy, 🧢 Cap.',
      },
      {
        title: 'Vote: Real or Cap?',
        body: 'Everyone votes — is this their real opinion? Speaker earns tickets for every person they fool!',
      },
    ],
  },
  LOBBY: {
    name: 'Lobby',
    players: '',
    steps: [],
  },
  RECEIPT: {
    name: 'Receipt',
    players: '',
    steps: [],
  },
};

export const GameDetailView: React.FC = () => {
  const { selectedGameType, navigateTo, setSetupMode } = useGameStore();
  const [step, setStep] = useState(0);

  if (!selectedGameType || !GAME_INFO[selectedGameType]) return null;

  const info = GAME_INFO[selectedGameType];
  const steps = info.steps;
  const totalSteps = steps.length;

  const handleCreate = () => {
    setSetupMode('CREATE');
    navigateTo('SETUP');
  };

  const handleJoin = () => {
    setSetupMode('JOIN');
    navigateTo('SETUP');
  };

  if (!(selectedGameType in GAME_ART)) return null;
  const game = selectedGameType as PartyGame;
  const current = steps[step];

  return <div className="party-detail">
    <header className="party-detail-bar">
      <button type="button" id="back-to-home" className="paper-button" onClick={() => navigateTo('HOME')}><ArrowLeft size={17} /> Games</button>
      <div className="party-detail-heading">
        <h1>{info.name}</h1>
        <p className="party-detail-intro">{GAME_ART[game].description}</p>
      </div>
      <span className="party-detail-count">{info.players}</span>
    </header>
    <section className="party-guide" aria-label="How to play">
      <div className="party-guide-heading"><h2>How to play</h2><span>4 steps</span></div>
      <div className="party-guide-grid">
        <div className="party-rule-visual">
          <div key={step} className="party-illustration-change">
            <RuleIllustration game={game} step={step} title={current.title} />
          </div>
          <div className="party-visual-caption">
            <span>Step {step + 1} of {totalSteps}</span>
            <div className="party-rule-controls">
              <button type="button" className="paper-button" disabled={step === 0} onClick={() => setStep(step - 1)} aria-label="Previous step">←</button>
              <button type="button" className="paper-button" disabled={step === totalSteps - 1} onClick={() => setStep(step + 1)} aria-label="Next step">→</button>
            </div>
          </div>
        </div>
        <ol className="party-rule-list">
          {steps.map((item, i) => <li key={item.title} className={step === i ? 'is-active' : ''}>
            <button type="button" aria-current={step === i ? 'step' : undefined} onClick={() => setStep(i)}>
              <span className="party-step-number">{String(i + 1).padStart(2, '0')}</span>
              <span>{item.title}</span>
            </button>
            <p>{item.body}</p>
            {step === i && <div className="party-mobile-rule-art">
              <RuleIllustration game={game} step={step} title={current.title} />
            </div>}
          </li>)}
        </ol>
      </div>
    </section>
    <footer className="party-detail-actions">
      <button type="button" id="create-room-btn" className="paper-button ink-button" onClick={handleCreate}>Host this game</button>
      <button type="button" id="join-room-btn" className="paper-button" onClick={handleJoin}>Join with code</button>
    </footer>
  </div>;
};
