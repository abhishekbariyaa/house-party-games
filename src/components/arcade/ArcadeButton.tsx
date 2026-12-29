import React from 'react';
import { motion } from 'framer-motion';
import type { HTMLMotionProps } from 'framer-motion';
import { soundFX } from '../../utils/audio';

export type ArcadeColor = 'red' | 'amber' | 'cyan' | 'green' | 'purple' | 'ticket' | 'gray' | 'white';
export type ArcadeSize = 'sm' | 'md' | 'lg' | 'xl' | 'dome';

interface ArcadeButtonProps extends Omit<HTMLMotionProps<'button'>, 'color'> {
  color?: ArcadeColor;
  size?: ArcadeSize;
  children: React.ReactNode;
  icon?: React.ReactNode;
  fullWidth?: boolean;
  soundType?: 'click' | 'coin' | 'buzz';
}

const SIZE_MAP: Record<ArcadeSize, string> = {
  sm: 'px-3 py-1.5 text-xs font-semibold rounded-xl',
  md: 'px-4 py-2.5 text-sm font-bold rounded-2xl',
  lg: 'px-5 py-3 text-base font-bold rounded-2xl',
  xl: 'px-6 py-3.5 text-base font-extrabold rounded-2xl',
  dome: 'w-full py-4 text-base font-black rounded-2xl',
};

export const ArcadeButton: React.FC<ArcadeButtonProps> = ({
  color = 'cyan',
  size = 'md',
  children,
  icon,
  fullWidth = false,
  soundType = 'click',
  disabled,
  onClick,
  className = '',
  ...props
}) => {

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (soundType === 'coin') {
      soundFX.coinChime();
    } else if (soundType === 'buzz') {
      soundFX.buzzer();
    } else {
      soundFX.relayClick();
    }
    onClick?.(e);
  };

  return (
    <motion.button
      whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
      disabled={disabled}
      onClick={handleClick}
      data-tone={disabled ? 'gray' : color}
      className={`
        party-action relative inline-flex items-center justify-center gap-2
        ${SIZE_MAP[size]}
        ${fullWidth ? 'w-full' : ''}
        select-none tracking-tight font-extrabold
        border border-white/15
        transition-all duration-150
        ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer active:scale-95'}
        ${className}
      `}
      {...props}
    >
      {icon && <span className="shrink-0">{icon}</span>}
      <span className="truncate">{children}</span>
    </motion.button>
  );
};
