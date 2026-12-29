import { useId, type ReactNode } from 'react';
import { GAME_ART, type PartyGame } from '../../utils/gameArt';

const ink = '#27231f';
const cream = '#fff4d7';
const coral = '#ef7951';
const lilac = '#b8a5ec';
const green = '#72a879';
const blue = '#77bdd7';

function At({ x, y, scale = 1, children }: { x: number; y: number; scale?: number; children: ReactNode }) {
  return <g transform={`translate(${x} ${y}) scale(${scale})`}>{children}</g>;
}

function Card({ label, color = cream, mark = '?' }: { label: string; color?: string; mark?: string }) {
  return <g stroke={ink} strokeWidth="3" strokeLinejoin="round">
    <rect x="-41" y="-56" width="82" height="112" rx="9" fill={color} />
    <path d="M-31-40h62M-31 37h62" fill="none" strokeWidth="2" />
    <text x="0" y="12" textAnchor="middle" fontSize="37" fontWeight="900" fill={ink} stroke="none">{mark}</text>
    <text x="0" y="-45" textAnchor="middle" fontSize="9" fontWeight="800" fill={ink} stroke="none">{label}</text>
  </g>;
}

function Person({ color = coral }: { color?: string }) {
  return <g stroke={ink} strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round">
    <path d="M-36 42q2-34 36-34t36 34v12h-72z" fill={color} />
    <circle cy="-18" r="24" fill={cream} />
    <path d="M-23-23q2-24 25-23 20 1 23 22-13-3-23-14-8 12-25 15z" fill={color} />
    <path d="M-8-15h1m14 0h1m-14 9q6 6 12 0" fill="none" />
  </g>;
}

function Bubble({ label = '…', color = cream }: { label?: string; color?: string }) {
  return <g stroke={ink} strokeWidth="3.5" strokeLinejoin="round">
    <path d="M-49-29q0-11 12-11h74q12 0 12 12v37q0 11-12 11H-8l-20 15 3-15h-12q-12 0-12-11z" fill={color} />
    <text textAnchor="middle" y="-2" fontSize="20" fontWeight="900" fill={ink} stroke="none">{label}</text>
  </g>;
}

function Dial({ needle = 0, target = false }: { needle?: number; target?: boolean }) {
  return <g stroke={ink} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="-94" y="-61" width="188" height="122" rx="13" fill={coral} />
    <path d="M-71 20a71 71 0 0 1 142 0z" fill={cream} />
    {target && <path d="M-22-46a71 71 0 0 1 44 0l-9 20a48 48 0 0 0-26 0z" fill={green} strokeWidth="2" />}
    {[-60,-30,0,30,60].map(n => <path key={n} transform={`rotate(${n} 0 20)`} d="M0-48v10" />)}
    <path d="M0 20v-50" transform={`rotate(${needle} 0 20)`} stroke="#a43d29" strokeWidth="5" />
    <circle cy="20" r="7" fill={ink} />
    <path d="M-70 39h34m-34 8h23m100-8h17m-17 8h17" />
  </g>;
}

function Ballot() {
  return <g stroke={ink} strokeWidth="3.5" strokeLinejoin="round">
    <path d="M-55 1l14-22h81L55 1v48H-55z" fill={lilac} />
    <path d="M-55 1H55m-78-13h46" fill="none" />
    <g transform="translate(0 -37) rotate(-12)"><rect x="-25" y="-25" width="50" height="45" rx="4" fill={cream} /><path d="M-13-3l8 8L14-14" fill="none" stroke={ink} strokeWidth="5" /></g>
  </g>;
}

function Timer() {
  return <g stroke={ink} strokeWidth="4" strokeLinecap="round">
    <path d="M-12-52h24m-12 0v12m29 3 9-9" fill="none" />
    <circle cy="5" r="44" fill={cream} /><path d="M0 5v-28m0 28 20 10" fill="none" />
    <circle cy="5" r="4" fill={coral} />
  </g>;
}

function Masks() {
  return <g stroke={ink} strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round">
    <g transform="translate(-29 -3) rotate(-15)"><path d="M-32-35q32-13 64 0l-4 42q-4 26-28 39-26-12-29-39z" fill={cream} /><path d="M-20-9q8-10 15 0m10 0q8-10 15 0m-34 20q14 15 28 0" fill="none" /></g>
    <g transform="translate(32 8) rotate(16)"><path d="M-32-35q32-13 64 0l-4 42q-4 26-28 39-26-12-29-39z" fill={lilac} /><path d="M-20-9q8-10 15 0m10 0q8-10 15 0m-34 28q14-15 28 0" fill="none" /></g>
  </g>;
}

function Tickets() {
  return <g stroke={ink} strokeWidth="3.5" strokeLinejoin="round">
    {[-12, 0, 12].map((r, i) => <g key={r} transform={`translate(${i * 8 - 8} ${i * 5 - 5}) rotate(${r})`}>
      <path d="M-43-24h86v15q-13 9 0 18v15h-86V9q13-9 0-18z" fill={i === 2 ? cream : coral} />
      <path d="M18-19v38" strokeDasharray="4 4" /><path d="M-12-14l4 9 10 1-8 7 2 10-8-5-9 5 2-10-7-7 10-1z" fill={coral} />
    </g>)}
  </g>;
}

function Spotlight() {
  return <g stroke={ink} strokeWidth="3" strokeLinejoin="round">
    <path d="M-55-63h30L64 57H-74z" fill="#f9d779" stroke="none" opacity=".85" />
    <path d="M-65-64h43l8 17-34 11z" fill={coral} /><path d="M-57-65l-8-10" fill="none" />
    <At x={-2} y={10} scale={0.85}><Person color={coral} /></At>
    <path d="M-77 60H75" fill="none" />
  </g>;
}

function ClueScene({ game, step }: { game: PartyGame; step: number }) {
  const scenes: Record<PartyGame, ReactNode[]> = {
    CHAMELEON: [
      <><At x={170} y={139} scale={1.12}><Card label="WORD" mark="TREE" color={cream} /></At><At x={302} y={144} scale={1.05}><Card label="ROLE" mark="?" color={lilac} /></At></>,
      <><At x={138} y={162}><Person color={green} /></At><At x={243} y={79}><Bubble label="Leaves" /></At><At x={337} y={167} scale={.86}><Person color={lilac} /></At></>,
      <><At x={145} y={141}><Person color={green} /></At><At x={242} y={143} scale={.85}><Ballot /></At><At x={349} y={141}><Person color={lilac} /></At></>,
      <><At x={144} y={155}><Person color={lilac} /></At><At x={247} y={79} scale={.9}><Bubble label="Tree?" /></At><At x={344} y={157} scale={.8}><Timer /></At></>,
    ],
    WAVELENGTH: [
      <><At x={223} y={148} scale={1.25}><Dial needle={-30} target /></At><At x={357} y={68} scale={.63}><Card label="PRIVATE" mark="%" color={lilac} /></At></>,
      <><At x={140} y={160}><Person color={blue} /></At><At x={255} y={82}><Bubble label="Warm" /></At><At x={343} y={164} scale={.8}><Person color={coral} /></At></>,
      <><At x={240} y={144} scale={1.3}><Dial needle={30} /></At><path d="M153 239h170m-170 0 10-7m-10 7 10 7m160-7-10-7m10 7-10 7" fill="none" stroke={ink} strokeWidth="3" /></>,
      <><At x={172} y={139}><Dial needle={30} target /></At><At x={313} y={150} scale={1.1}><Tickets /></At></>,
    ],
    FAKIN_IT: [
      <><At x={163} y={139}><Card label="PROMPT" mark="↑" color={cream} /></At><At x={305} y={139}><Card label="FAKER" mark="?" color={lilac} /></At></>,
      <><At x={135} y={151} scale={.85}><Person color={green} /></At><At x={240} y={151} scale={.85}><Person color={coral} /></At><At x={345} y={151} scale={.85}><Person color={lilac} /></At><path d="M121 103l-5-22m108 22-5-22m110 22-5-22" stroke={ink} strokeWidth="5" strokeLinecap="round" /></>,
      <><At x={147} y={157}><Person color={green} /></At><At x={331} y={157}><Person color={lilac} /></At><At x={257} y={73} scale={.8}><Bubble label="?" /></At></>,
      <><At x={164} y={149}><Ballot /></At><At x={312} y={142}><Masks /></At></>,
    ],
    HOT_TAKES: [
      <><At x={167} y={148}><Spotlight /></At><At x={328} y={135}><Card label="TOPIC" mark="!" color={cream} /></At></>,
      <><At x={153} y={140}><Card label="TRUTH" mark="♥" color={green} /></At><At x={310} y={140}><Card label="BLUFF" mark="?" color={lilac} /></At></>,
      <><At x={138} y={158}><Person color={coral} /></At><At x={249} y={77}><Bubble label="!" /></At><At x={342} y={158} scale={.9}><Timer /></At></>,
      <><At x={157} y={144}><Ballot /></At><At x={311} y={145}><Tickets /></At></>,
    ],
  };
  return <>{scenes[game][step]}</>;
}

export function RuleIllustration({ game, step, title }: { game: PartyGame; step: number; title: string }) {
  const id = useId();
  const art = GAME_ART[game];
  return <svg viewBox="0 0 480 280" role="img" aria-label={`Step ${step + 1}: ${title}`} className="rule-illustration">
    <defs><pattern id={`${id}-dots`} width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.2" fill={art.ink} opacity=".3" /></pattern></defs>
    <path d="M0 0h480v280H0z" fill={art.color} />
    <path d="M0 0h130L0 145zm480 145v135H340z" fill={`url(#${id}-dots)`} />
    <path d="M30 225l29-17m-23 27 29-17m354-180 25-15m-19 23 25-15" fill="none" stroke={art.ink} strokeWidth="2.5" opacity=".6" />
    <ClueScene game={game} step={step} />
  </svg>;
}
