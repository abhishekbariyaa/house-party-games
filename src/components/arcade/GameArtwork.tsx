import { useId } from 'react';
import { GAME_ART, type PartyGame } from '../../utils/gameArt';

/** Original screen printed illustrations for the game picker and guide. */
export function GameArtwork({ game, className = '' }: { game: PartyGame; className?: string }) {
  const id = useId().replace(/:/g, '');
  const art = GAME_ART[game];
  return (
    <svg className={className} viewBox="0 0 480 300" role="img" aria-label={`${art.name} illustration`} preserveAspectRatio="xMidYMid slice">
      <defs>
        <pattern id={`${id}-dots`} width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.15" fill={art.ink} opacity=".27" /></pattern>
      </defs>
      <path fill={art.color} d="M0 0h480v300H0z" />
      <path fill={`url(#${id}-dots)`} d="M0 0h132L0 163zm480 133v167H317z" />
      <g fill="none" stroke={art.ink} strokeWidth="2" opacity=".55">
        <path d="M31 226l33-20m-27 29 33-20m-27 29 33-20M409 42l24-14m-18 23 24-14m-18 23 24-14" />
      </g>
      <g fill="#fff3d8" stroke="#24212b" strokeWidth="2.5" strokeLinejoin="round">
        <path d="M80 67l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" />
        <path d="M391 204l3 8 8 3-8 3-3 8-3-8-8-3 8-3z" />
      </g>
      {game === 'CHAMELEON' && <g stroke="#24212b" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M129 180c-20 1-35 15-32 34 3 18 24 27 39 18 11-7 13-21 4-29-8-7-20-3-20 5 0 6 6 9 10 6" fill="none" strokeWidth="9" />
        <path d="M126 177c19-54 64-89 122-86 42 2 72 23 85 49l25 9-14 28-39 11c-25 22-57 29-95 23l-15 22-29-3 12-27c-22-6-39-15-52-26z" fill="#5e9e67" />
        <path d="M133 161c25-45 65-70 115-69 20 0 37 4 53 12-22 0-35 8-47 23-41-17-82-4-121 34z" fill="#e7d66e" />
        <path d="M195 191l-16 29 28 4m51-26 2 27 28 2" fill="none" strokeWidth="8" />
        <path d="M215 122l12 10m13-18 12 10m-56 5 10 10" fill="none" stroke="#315f48" />
        <circle cx="309" cy="138" r="23" fill="#f8e9a6" /><circle cx="315" cy="138" r="9" fill="#24212b" />
        <path d="M324 167l19-4" fill="none" />
      </g>}
      {game === 'WAVELENGTH' && <g transform="rotate(-7 240 150)" stroke="#24212b" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
        <path d="M183 92l95-39" fill="none" strokeWidth="7" /><circle cx="280" cy="52" r="6" fill="#f9e6a8" />
        <rect x="113" y="91" width="254" height="145" rx="18" fill="#e76542" />
        <path d="M127 102h224" stroke="#ffd69c" strokeWidth="6" />
        <rect x="133" y="118" width="115" height="95" rx="9" fill="#f9df9d" />
        {[0,1,2,3,4].map(n => <path key={n} d={`M146 ${134+n*15}h88`} strokeWidth="4" />)}
        <circle cx="305" cy="158" r="36" fill="#f9df9d" /><circle cx="305" cy="158" r="23" fill="#86cde5" />
        <path d="M305 158l13-16M282 208h44" fill="none" />
      </g>}
      {game === 'FAKIN_IT' && <g stroke="#24212b" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
        <g transform="rotate(-18 184 145)"><path d="M118 91q63-28 124 0l-7 70q-9 51-55 65-48-16-58-65z" fill="#f7d87d" />
        <path d="M136 126q16-18 33 0-16 15-33 0zm48 0q16-18 33 0-16 15-33 0z" fill="#24212b" /><path d="M153 164q28 26 54 0" fill="none" /></g>
        <g transform="rotate(15 291 158)"><path d="M234 105q55-26 116 0l-8 68q-7 41-50 61-43-20-53-61z" fill="#b6a3ee" />
        <path d="M248 138q15-15 31 0-15 13-31 0zm46 0q15-15 31 0-15 13-31 0z" fill="#24212b" /><path d="M265 185q25-18 49 0" fill="none" /></g>
      </g>}
      {game === 'HOT_TAKES' && <g stroke="#24212b" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
        <path d="M190 134c-14-28 10-49 34-73-5 24 9 33 17 43 12-18 18-39 12-65 35 30 51 64 37 95z" fill="#ef7441" />
        <path d="M220 135c-4-16 9-27 23-42 1 20 18 28 19 42z" fill="#f8d47a" />
        <path d="M175 126q0-13 14-13h99q15 0 15 16l-8 56H181z" fill="#ef7441" />
        <path d="M193 136h92l-5 39h-82z" fill="#f8d47a" />
        <path d="M151 160q-10 0-10 14v30h32v-34q0-10-12-10zm177 0q11 0 11 14v30h-33v-34q0-10 12-10z" fill="#ef7441" />
        <path d="M164 185h148l8 25H156z" fill="#f8d47a" /><path d="M169 211l-5 25m138-25 6 25" fill="none" strokeWidth="9" />
      </g>}
    </svg>
  );
}
