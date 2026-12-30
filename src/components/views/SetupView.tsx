import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { GAME_ART, type PartyGame } from '../../utils/gameArt';
import { networkManager } from '../../utils/network';

const AVATARS = ['👾', '🦊', '🐼', '🐯', '🦁', '🐸', '🦋', '🐙', '🐺', '🦄', '🐲', '🤖'];
const COLORS = ['#00F0FF', '#7C3AED', '#F59E0B', '#10B981', '#EF4444', '#EC4899', '#3B82F6', '#F97316'];

export function SetupView() {
  const { setupMode, selectedGameType, navigateTo, createRoom, joinRoom, localPlayer, joinError, lastJoinCode } = useGameStore();
  const creating = setupMode === 'CREATE';
  const [name, setName] = useState(localPlayer.name !== 'PLAYER 1' ? localPlayer.name : '');
  const [code, setCode] = useState(creating ? '' : lastJoinCode);
  const [avatar, setAvatar] = useState(localPlayer.avatar || '👾');
  const [color, setColor] = useState(localPlayer.color || COLORS[0]);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const gameName = selectedGameType && selectedGameType in GAME_ART ? GAME_ART[selectedGameType as PartyGame].name : 'Game';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    if (!name.trim()) { setError('Enter your name to continue.'); return; }
    if (!creating && code.trim().length !== 4) { setError('Room code must be 4 characters.'); return; }
    setSubmitting(true);
    try {
      if (creating) await createRoom(name.trim(), avatar, color);
      else await joinRoom(code.trim().toUpperCase(), name.trim(), avatar, color);
    } finally { setSubmitting(false); }
  };

  return <div className="party-setup">
    <header className="party-screen-heading">
      <div><button type="button" className="paper-button party-back" id="back-to-game-detail"
        onClick={() => navigateTo(creating && selectedGameType ? 'GAME_DETAIL' : 'HOME')}><ArrowLeft size={17} /> Back</button>
        <h1>{creating ? 'Create a room' : 'Join a room'}</h1>
        <p>{creating ? `Set up your player profile for ${gameName}.` : 'Enter the room code and choose your player profile.'}</p>
      </div>
    </header>
    {networkManager.isLocalOnly && <p className="party-local-note">Local play is active. Other players can join from another tab in this browser.</p>}
    <form className="party-setup-form" onSubmit={submit}>
      <div className="party-setup-fields">
        {!creating && <label className="party-field">Room code
          <input id="room-code-input" value={code} onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
            placeholder="ABCD" autoComplete="off" autoCapitalize="characters" maxLength={4} />
        </label>}
        <label className="party-field">Your nickname
          <input id="player-name-input" value={name} onChange={e => setName(e.target.value.slice(0, 18))}
            placeholder="e.g. Maverick" maxLength={18} autoComplete="off" />
        </label>
        <fieldset className="party-field"><legend>Choose an avatar</legend>
          <div className="party-avatar-grid">{AVATARS.map(av => <button type="button" key={av} id={`avatar-${av}`}
            aria-label={`Avatar ${av}`} aria-pressed={avatar === av} onClick={() => setAvatar(av)}>{av}</button>)}</div>
        </fieldset>
        <fieldset className="party-field"><legend>Player color</legend>
          <div className="party-color-grid">{COLORS.map(c => <button type="button" key={c} id={`color-${c.slice(1)}`}
            aria-label={`Color ${c}`} aria-pressed={color === c} style={{ backgroundColor: c }} onClick={() => setColor(c)} />)}</div>
        </fieldset>
      </div>
      <aside className="party-profile-preview">
        <p className="party-kicker">PLAYER PREVIEW</p>
        <span className="party-preview-avatar" style={{ backgroundColor: color + '25', borderColor: color }}>{avatar}</span>
        <strong>{name.trim() || 'Your nickname'}</strong>
        <span>{creating ? 'Host' : 'Player'}</span>
      </aside>
      <div className="party-form-footer">
        {(error || joinError) && <p role="alert" className="party-copy-error">{error || joinError}</p>}
        <button type="submit" id="setup-submit-btn" className="paper-button ink-button" disabled={submitting}>
          {submitting ? 'Connecting…' : creating ? 'Create room' : 'Join room'} <ArrowRight size={17} />
        </button>
      </div>
    </form>
  </div>;
}
