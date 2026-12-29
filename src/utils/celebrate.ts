import confetti from 'canvas-confetti';

export function celebrate(options: confetti.Options) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  confetti(options);
}
