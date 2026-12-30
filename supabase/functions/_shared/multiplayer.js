import { createEngine, GAME_LIMITS, updateRoundPause } from './engine.js';

const GAMES = Object.keys(GAME_LIMITS);
const INTENTS = new Set(['MARK_READY', 'SUBMIT_VOTE', 'LOCK_DIAL', 'WAVELENGTH_TUNE_VALUE',
  'WAVELENGTH_SUBMIT_CLUE', 'CHAMELEON_END_SPEAKER_TURN', 'CHAMELEON_GUESS_WORD',
  'FAKIN_IT_TRIGGER_COUNTDOWN', 'HOT_TAKES_SEND_REACTION', 'ADD_CUSTOM_NOUN', 'TOGGLE_AFK']);
const STALE_MS = 25_000;
const HEARTBEAT_MS = 8_000;
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };

function playerProfile(id, input, host) {
  const name = typeof input?.name === 'string' ? input.name.trim().slice(0, 18) : '';
  if (!name) fail('Enter a nickname.');
  const avatar = ['👾','🦊','🐼','🐯','🦁','🐸','🦋','🐙','🐺','🦄','🐲','🤖'].includes(input.avatar) ? input.avatar : '👾';
  const color = /^#[0-9a-f]{6}$/i.test(input.color || '') ? input.color : '#00F0FF';
  return { id, name, avatar, color, isHost: host, isConnected: true, isAFK: false,
    score: 0, stats: { bluffsWon: 0, correctVotes: 0, timesFooled: 0 } };
}

export function newDocument(id, code, input, game, now = Date.now()) {
  if (!GAMES.includes(game)) fail('Choose a game first.');
  const player = playerProfile(id, input, true);
  return { room: { roomCode: code, plannedGame: game, players: [player], activeGame: 'LOBBY',
    phase: 'LOBBY', roundNumber: 0, timerEndAt: null, customNouns: [], gameState: null },
    seen: { [id]: now }, closed: false };
}

// Return only the information needed by this player. Full state never leaves the server.
export function playerView(room, id) {
  const view = structuredClone(room);
  const gs = view.gameState;
  if (!gs || view.activeGame === 'LOBBY') return view;
  const finished = Boolean(gs.roundScores);
  const reveal = view.phase === 'REVEAL';
  const inRound = view.roundPlayerIds?.includes(id);
  if (view.activeGame === 'CHAMELEON') {
    const role = gs.chameleonId;
    if (!reveal && role !== id) gs.chameleonId = '';
    if (!finished && (role === id || reveal || !inRound)) gs.targetWord = '';
    // Innocents need the target only while viewing their private card.
    if (!finished && view.phase !== 'DEAL') gs.targetWord = '';
  }
  if (view.activeGame === 'FAKIN_IT') {
    const faker = gs.fakerId;
    if (!reveal && faker !== id) gs.fakerId = '';
    if (!reveal && view.phase !== 'DISCUSSION' && view.phase !== 'VOTING' && (faker === id || !inRound)) gs.realPrompt = '';
  }
  if (view.activeGame === 'WAVELENGTH' && !reveal && gs.psychicId !== id) gs.targetValue = 0;
  if (view.activeGame === 'HOT_TAKES' && !reveal && gs.speakerId !== id) gs.directive = '';
  if (!reveal && gs.votes) {
    gs.votes = Object.fromEntries(Object.entries(gs.votes).map(([voter, vote]) => [voter, voter === id ? vote : 'VOTED']));
  }
  if (!reveal && gs.guesses) {
    gs.guesses = Object.fromEntries(Object.entries(gs.guesses).filter(([player]) => player === id));
  }
  return view;
}

function syncPresence(doc, now) {
  const room = doc.room;
  const players = room.players.map(p => ({ ...p, isConnected: now - (doc.seen[p.id] || 0) < STALE_MS }));
  doc.room = updateRoundPause({ ...room, players }, now);
}

function tick(doc, now) {
  if (doc.closed || doc.room.pausedAt) return;
  const r = doc.room;
  const e = createEngine(r);
  if (r.activeGame === 'FAKIN_IT' && r.phase === 'ACTION' && r.gameState.countdownEndAt <= now) e.advancePhase('DISCUSSION');
  else if (r.activeGame === 'FAKIN_IT' && r.phase === 'DISCUSSION' && r.timerEndAt && r.timerEndAt <= now) e.advancePhase('VOTING');
  else if (r.activeGame === 'HOT_TAKES' && r.phase === 'ACTION' && r.timerEndAt && r.timerEndAt <= now) e.advancePhase('VOTING');
  else if (r.activeGame === 'WAVELENGTH' && r.phase === 'VOTING' && r.timerEndAt && r.timerEndAt <= now) e.advancePhase('REVEAL');
  else if (r.activeGame === 'CHAMELEON' && r.phase === 'REVEAL' && r.gameState.chameleonCaught &&
      !r.gameState.roundScores && r.timerEndAt && r.timerEndAt <= now) {
    e.handleIncomingIntent({ playerId: r.players.find(p => p.isHost).id, action: 'CHAMELEON_GUESS_WORD', data: 'TIMEOUT_NONE' });
  }
  doc.room = e.getRoom();
}

export function processRequest(document, actor, request, now = Date.now()) {
  const doc = structuredClone(document);
  if (doc.closed) fail('The host closed this room.', 410);
  const action = request?.action;
  let player = doc.room.players.find(p => p.id === actor);
  if (!player && action !== 'join') fail('You are not a member of this room.', 403);
  if (!player && action === 'join') {
    const limits = GAME_LIMITS[doc.room.plannedGame];
    if (doc.room.activeGame !== 'LOBBY' || doc.room.players.length >= limits[1]) fail('This room is full or already playing.');
    player = playerProfile(actor, request.profile, false);
    doc.room.players.push(player);
  }
  if (!doc.seen[actor] || now - doc.seen[actor] >= HEARTBEAT_MS || action === 'join') doc.seen[actor] = now;
  syncPresence(doc, now);
  tick(doc, now);
  const room = doc.room;
  const isHost = room.players.find(p => p.id === actor)?.isHost;
  if (action === 'poll' || action === 'join') return doc;
  if (action === 'leave') {
    if (isHost) doc.closed = true;
    else if (room.activeGame === 'LOBBY') {
      room.players = room.players.filter(p => p.id !== actor);
      delete doc.seen[actor];
    } else {
      doc.seen[actor] = 0;
      syncPresence(doc, now);
    }
    return doc;
  }
  if (room.pausedAt && action !== 'reset' && action !== 'heartbeat') fail('The round is paused.');
  if (action === 'heartbeat') return doc;
  const e = createEngine(room);
  if (['start', 'advance', 'reset', 'extend', 'cashout'].includes(action)) {
    if (!isHost) fail('Only the host can control the room.', 403);
    if (action === 'start') {
      if (!GAMES.includes(request.game) || !(room.activeGame === 'LOBBY' || (room.phase === 'REVEAL' && room.gameState?.roundScores))) fail('Cannot start a round now.');
      if (request.game !== room.plannedGame) fail('Choose the game in the lobby.');
      e.startGame(request.game);
      if (e.getRoom().roundNumber === room.roundNumber) fail('The player count is outside the game limits.');
    } else if (action === 'advance') {
      if (!(room.activeGame === 'CHAMELEON' && room.phase === 'DEAL' && request.phase === 'ACTION') &&
          !(room.activeGame === 'HOT_TAKES' && room.phase === 'DEAL' && request.phase === 'ACTION') &&
          !(room.activeGame === 'FAKIN_IT' && room.phase === 'DISCUSSION' && request.phase === 'VOTING')) fail('This phase is controlled by the server.');
      e.advancePhase(request.phase);
    } else if (action === 'reset') e.resetToLobby();
    else if (action === 'extend') {
      if (!room.timerEndAt || room.timerEndAt <= now) fail('There is no active timer.');
      e.extendTimer(30);
    } else {
      if (room.phase !== 'REVEAL' || !room.gameState?.roundScores) fail('Finish the round first.');
      e.cashOutReceipt();
    }
  } else if (action === 'intent') {
    const { intent, data } = request;
    if (!INTENTS.has(intent)) fail('Unknown action.');
    if (intent === 'TOGGLE_AFK' && room.activeGame !== 'LOBBY') fail('Cannot change availability during a round.');
    if (intent === 'ADD_CUSTOM_NOUN' && (typeof data !== 'string' || !data.trim() || data.length > 40 || room.activeGame !== 'LOBBY' || room.customNouns.length >= 50)) fail('Invalid word.');
    if (intent === 'WAVELENGTH_SUBMIT_CLUE' && (typeof data !== 'string' || !data.trim() || data.length > 45)) fail('Enter a clue of up to 45 characters.');
    if (['WAVELENGTH_TUNE_VALUE', 'LOCK_DIAL'].includes(intent) && (typeof data !== 'number' || !Number.isFinite(data) || data < 0 || data > 100)) fail('Choose a value from 0 to 100.');
    if (intent === 'SUBMIT_VOTE' && room.activeGame !== 'HOT_TAKES' && data === actor) fail('Vote for another player.');
    if (intent === 'HOT_TAKES_SEND_REACTION' && (room.activeGame !== 'HOT_TAKES' || room.phase !== 'ACTION' || !['SUS','SPICY','CAP'].includes(data?.badge))) fail('Invalid reaction.');
    if (intent === 'FAKIN_IT_TRIGGER_COUNTDOWN' && !isHost) fail('Only the host can start the countdown.', 403);
    if (intent === 'CHAMELEON_GUESS_WORD' && (actor !== room.gameState?.chameleonId || data === 'TIMEOUT_NONE')) fail('Only the Chameleon can guess.', 403);
    if (intent === 'TOGGLE_AFK') e.handleIncomingIntent({ playerId: actor, action: intent });
    else e.handleIncomingIntent({ playerId: actor, action: intent, data });
  } else fail('Unknown request.');
  doc.room = e.getRoom();
  return doc;
}
