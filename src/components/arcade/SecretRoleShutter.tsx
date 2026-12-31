import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Eye, Lock, EyeOff } from 'lucide-react';
import { soundFX } from '../../utils/audio';

interface SecretRoleShutterProps {
  title?: string;
  subtitle?: string;
  children: React.ReactNode;
  warningText?: string;
}

export const SecretRoleShutter: React.FC<SecretRoleShutterProps> = ({
  title = 'Secret Role',
  subtitle = 'Keep your screen hidden from others',
  children,
  warningText = 'Hold to Reveal Role',
}) => {
  const [isPeeking, setIsPeeking] = useState(false);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    const hide = () => setIsPeeking(false);
    window.addEventListener('blur', hide);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('blur', hide);
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);

  const handlePointerDown = () => {
    setIsPeeking(true);
    soundFX.relayClick();
  };

  const handlePointerUp = () => {
    if (isPeeking) {
      setIsPeeking(false);
      soundFX.shutterSlam();
    }
  };

  return (
    <div className="party-private relative w-full h-full flex flex-col justify-between overflow-hidden rounded-[26px] bg-[#0E0E16] border border-white/[0.08] p-3.5">
      {/* Secret Card Interior (Visible only when peeking) */}
      <div className="relative flex-1 w-full flex flex-col items-center justify-center p-3 text-center overflow-hidden">
        <AnimatePresence>
          {isPeeking ? (
            <motion.div
              key="secret-content"
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, transition: { duration: 0 } }}
              transition={{ duration: 0.12 }}
              className="w-full h-full flex flex-col items-center justify-center"
            >
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-500/25 text-indigo-300 text-xs font-bold mb-3 shadow-sm">
                <Eye className="w-3.5 h-3.5 text-indigo-400" />
                <span>Private to You</span>
              </div>
              {children}
            </motion.div>
          ) : (
            <motion.div
              key="closed-placeholder"
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.8 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center justify-center gap-2"
            >
              <div className="w-12 h-12 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-center text-white/40 mb-1 shadow-inner">
                <Lock className="w-5 h-5 text-indigo-400" />
              </div>
              <div className="text-base font-extrabold text-white tracking-tight">
                {title}
              </div>
              <div className="text-xs text-[#9E9EA8] max-w-[220px]">
                {subtitle}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Shutter Physical Door Overlay */}
      <motion.div
        initial={false}
        animate={{
          y: isPeeking ? '-104%' : '0%',
        }}
        // Cover the secret immediately on release, including when focus is lost.
        transition={ !isPeeking || reducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 32 } }
        className="absolute inset-x-0 top-0 h-[calc(100%-66px)] z-20 flex flex-col justify-between p-5 rounded-[26px] bg-[#171725] border border-white/[0.12]"
        style={{
          boxShadow: 'none',
        }}
      >
        <div className="w-full flex items-center justify-between">
          <div className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/[0.06] border border-white/10">
            <span className="w-2 h-2 rounded-full bg-indigo-400" />
            <span className="text-[11px] font-bold text-white/80">Confidential</span>
          </div>
          <Lock className="w-4 h-4 text-white/40" />
        </div>

        <div className="w-full text-center py-6">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center mb-3 shadow-inner">
            <Lock className="w-7 h-7 text-indigo-400" />
          </div>
          <div className="text-lg font-black text-white tracking-tight">
            Role Shield Active
          </div>
          <p className="text-xs text-[#9E9EA8] mt-1.5 max-w-[240px] mx-auto leading-relaxed">
            Screen is protected. Press and hold below to reveal your secret role card.
          </p>
        </div>

        <div className="w-12 h-1 bg-white/20 rounded-full mx-auto" />
      </motion.div>

      {/* Bottom Hold to Peek Button */}
      <div className="relative z-30 pt-2">
        <button
          type="button"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onLostPointerCapture={handlePointerUp}
          onKeyDown={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              if (!e.repeat) handlePointerDown();
            }
          }}
          onKeyUp={(e) => {
            if (e.key === ' ' || e.key === 'Enter') {
              e.preventDefault();
              handlePointerUp();
            }
          }}
          onBlur={handlePointerUp}
          onContextMenu={(e) => e.preventDefault()}
          style={{
            boxShadow: 'none',
          }}
          className={`
            w-full py-3.5 px-4 rounded-2xl font-black text-sm tracking-tight
            flex items-center justify-center gap-2 select-none touch-none
            party-hold-button border border-white/20
            ${isPeeking 
              ? 'bg-indigo-600 text-white'
              : 'bg-[#F4F4F6] text-[#13131D] party-hold-light'
            }
          `}
        >
          {isPeeking ? (
            <>
              <EyeOff className="w-4 h-4" />
              <span>Release to Hide</span>
            </>
          ) : (
            <>
              <Eye className="w-4 h-4 text-indigo-600" />
              <span>{warningText}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
