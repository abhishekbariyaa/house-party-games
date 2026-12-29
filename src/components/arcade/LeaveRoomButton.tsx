import { useEffect, useId, useRef, useState } from 'react';
import { LogOut } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';

export function LeaveRoomButton({ id, game = false, iconOnly = false }: { id?: string; game?: boolean; iconOnly?: boolean }) {
  const { localPlayer, goHome } = useGameStore();
  const [open, setOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const label = game ? 'Leave game' : 'Leave room';

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) {
      el.close();
      trigger.current?.focus();
    }
  }, [open]);

  return <>
    <button ref={trigger} type="button" id={id} className={`paper-button party-leave-trigger ${iconOnly ? 'is-icon-only' : ''}`}
      aria-label={label} aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <LogOut size={17} aria-hidden="true" />{!iconOnly && label}
    </button>
    <dialog ref={dialog} className="party-confirm-dialog" aria-labelledby={titleId} aria-describedby={descriptionId}
      onCancel={e => { e.preventDefault(); setOpen(false); }}
      onClick={e => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="party-dialog-content">
        <span className="party-dialog-icon"><LogOut size={22} aria-hidden="true" /></span>
        <h2 id={titleId}>{label}?</h2>
        <p id={descriptionId}>{localPlayer.isHost
          ? 'You are the host. Other players may be unable to continue once you leave.'
          : `You’ll leave the current ${game ? 'game' : 'room'}. You can join again with the room code.`}</p>
        <div className="party-dialog-actions">
          <button type="button" className="paper-button" autoFocus onClick={() => setOpen(false)}>Stay here</button>
          <button type="button" className="paper-button party-danger-button" onClick={goHome}>{label}</button>
        </div>
      </div>
    </dialog>
  </>;
}
