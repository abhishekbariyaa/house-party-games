import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const storage = new Map();
globalThis.sessionStorage = {
  getItem: (key) => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: (key) => storage.delete(key),
};
const server = await createServer({ configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, ws: false },
  optimizeDeps: { noDiscovery: true, include: [] }, appType: 'custom' });
const { useGameStore: store } = await server.ssrLoadModule('/src/store/gameStore.ts');
const { networkManager } = await server.ssrLoadModule('/src/utils/network.ts');
const { roundPauseReason, updateRoundPause, uniqueMostVoted } = await server.ssrLoadModule('/src/utils/gameRules.ts');
networkManager.broadcastState = () => {};
after(() => server.close());

function player(id, isHost = false) {
  return { id, name: id, avatar: '👾', color: '#ffffff', isHost, isConnected: true, isAFK: false,
    score: 0, stats: { bluffsWon: 0, correctVotes: 0, timesFooled: 0 } };
}
function setup(count = 3, game = 'CHAMELEON') {
  const players = Array.from({ length: count }, (_, i) => player(`p${i}`, i === 0));
  store.setState({ localPlayer: players[0], room: { roomCode: 'TEST', plannedGame: game, players,
    activeGame: 'LOBBY', phase: 'LOBBY', roundNumber: 0, timerEndAt: null, customNouns: [], gameState: null },
    appScreen: 'LOBBY', devPerspectiveId: null });
  return store.getState();
}
function intent(playerId, action, data) { store.getState().handleIncomingIntent({ playerId, action, data }); }
function ready() {
  for (const id of store.getState().room.roundPlayerIds) intent(id, 'MARK_READY');
}

test('three-player games cannot start with two connected players', () => {
  for (const game of ['CHAMELEON', 'FAKIN_IT']) {
    setup(2, game).startGame(game);
    assert.equal(store.getState().room.activeGame, 'LOBBY');
    setup(3, game).startGame(game);
    assert.equal(store.getState().room.activeGame, game);
    assert.equal(store.getState().room.roundPlayerIds.length, 3);
  }
});

test('private roles require everyone to acknowledge before starting', () => {
  setup(3, 'FAKIN_IT').startGame('FAKIN_IT');
  intent('p0', 'MARK_READY');
  intent('p0', 'FAKIN_IT_TRIGGER_COUNTDOWN');
  assert.equal(store.getState().room.phase, 'DEAL');
  ready();
  intent('p0', 'FAKIN_IT_TRIGGER_COUNTDOWN');
  assert.equal(store.getState().room.phase, 'ACTION');
});

test('a disconnected participant pauses the round and restores the timer on return', () => {
  setup(3, 'HOT_TAKES').startGame('HOT_TAKES');
  ready();
  store.getState().advancePhase('ACTION');
  const original = store.getState().room;
  const paused = updateRoundPause({ ...original, players: original.players.map(p => p.id === 'p2' ? { ...p, isConnected: false } : p) }, 1000);
  assert.ok(roundPauseReason(paused));
  const resumed = updateRoundPause({ ...paused, players: original.players }, 6000);
  assert.equal(roundPauseReason(resumed), null);
  assert.equal(resumed.timerEndAt, original.timerEndAt + 5000);
});

test('a tied vote has no order dependent winner', () => {
  assert.equal(uniqueMostVoted({ p0: 'a', p1: 'b', p2: 'c' }), null);
  assert.equal(uniqueMostVoted({ p2: 'c', p1: 'b', p0: 'a' }), null);
  assert.equal(uniqueMostVoted({ p0: 'a', p1: 'a', p2: 'b' }), 'a');
});

test('Fakin It scores the final vote once and ignores duplicate votes', () => {
  setup(3, 'FAKIN_IT').startGame('FAKIN_IT');
  const faker = store.getState().room.gameState.fakerId;
  ready();
  intent('p0', 'FAKIN_IT_TRIGGER_COUNTDOWN');
  store.getState().advancePhase('DISCUSSION');
  store.getState().advancePhase('VOTING');
  intent('p0', 'SUBMIT_VOTE', faker);
  intent('p0', 'SUBMIT_VOTE', 'p0');
  intent('p1', 'SUBMIT_VOTE', faker);
  intent('p2', 'SUBMIT_VOTE', faker);
  const room = store.getState().room;
  assert.equal(room.phase, 'REVEAL');
  assert.equal(room.gameState.fakerCaught, true);
  assert.equal(room.players.reduce((sum, p) => sum + p.score, 0), 200);
  intent('p2', 'SUBMIT_VOTE', faker);
  assert.equal(store.getState().room.players.reduce((sum, p) => sum + p.score, 0), 200);
});

test('Wavelength locks the final guess before scoring', () => {
  setup(2, 'WAVELENGTH').startGame('WAVELENGTH');
  const gs = store.getState().room.gameState;
  const guesser = gs.psychicId === 'p0' ? 'p1' : 'p0';
  intent(gs.psychicId, 'WAVELENGTH_SUBMIT_CLUE', 'A clue');
  intent(guesser, 'LOCK_DIAL', gs.targetValue);
  const room = store.getState().room;
  assert.equal(room.phase, 'REVEAL');
  assert.equal(room.gameState.roundScores[guesser], 400);
});

test('Hot Seat scores the audience and speaker after the final vote', () => {
  setup(2, 'HOT_TAKES').startGame('HOT_TAKES');
  const gs = store.getState().room.gameState;
  const voter = gs.speakerId === 'p0' ? 'p1' : 'p0';
  ready();
  store.getState().advancePhase('ACTION');
  store.getState().advancePhase('VOTING');
  intent(voter, 'SUBMIT_VOTE', gs.directive === 'TRUTH' ? 'TRUTH' : 'BLUFF');
  const room = store.getState().room;
  assert.equal(room.phase, 'REVEAL');
  assert.equal(room.gameState.roundScores[voter], 100);
});

test('Chameleon resolves a caught player only after the secret guess', () => {
  setup(3, 'CHAMELEON').startGame('CHAMELEON');
  const gs = store.getState().room.gameState;
  ready();
  store.getState().advancePhase('ACTION');
  for (const id of gs.speakerOrder) intent(id, 'CHAMELEON_END_SPEAKER_TURN');
  for (const id of store.getState().room.roundPlayerIds) intent(id, 'SUBMIT_VOTE', gs.chameleonId);
  assert.equal(store.getState().room.phase, 'REVEAL');
  assert.equal(store.getState().room.gameState.roundScores, undefined);
  intent(gs.chameleonId, 'CHAMELEON_GUESS_WORD', gs.targetWord);
  assert.equal(store.getState().room.gameState.roundScores[gs.chameleonId], 150);
});

test('disconnected players cannot start a three-player round or advance an existing one', () => {
  setup(3, 'CHAMELEON');
  const room = store.getState().room;
  store.setState({ room: { ...room, players: room.players.map((p) => p.id === 'p2' ? { ...p, isConnected: false } : p) } });
  store.getState().startGame('CHAMELEON');
  assert.equal(store.getState().room.phase, 'LOBBY');
  setup(3, 'CHAMELEON').startGame('CHAMELEON');
  ready();
  const active = store.getState().room;
  store.setState({ room: updateRoundPause({ ...active, players: active.players.map((p) => p.id === 'p2' ? { ...p, isConnected: false } : p) }) });
  store.getState().advancePhase('ACTION');
  assert.equal(store.getState().room.phase, 'DEAL');
});

test('Wavelength timeout does not award points for an unlocked guess', () => {
  setup(3, 'WAVELENGTH').startGame('WAVELENGTH');
  const gs = store.getState().room.gameState;
  intent(gs.psychicId, 'WAVELENGTH_SUBMIT_CLUE', 'Clue');
  const guesser = store.getState().room.roundPlayerIds.find((id) => id !== gs.psychicId);
  intent(guesser, 'WAVELENGTH_TUNE_VALUE', gs.targetValue);
  store.getState().advancePhase('REVEAL');
  assert.deepEqual(store.getState().room.gameState.roundScores, {});
});

test('a three-way Fakin It tie lets the Faker escape', () => {
  setup(3, 'FAKIN_IT').startGame('FAKIN_IT');
  const faker = store.getState().room.gameState.fakerId;
  ready();
  intent('p0', 'FAKIN_IT_TRIGGER_COUNTDOWN');
  store.getState().advancePhase('DISCUSSION');
  store.getState().advancePhase('VOTING');
  for (const id of ['p0', 'p1', 'p2']) intent(id, 'SUBMIT_VOTE', id);
  const room = store.getState().room;
  assert.equal(room.gameState.voteTie, true);
  assert.equal(room.gameState.fakerCaught, false);
  assert.equal(room.gameState.roundScores[faker], 250);
});

test('a returning spectator cannot vote in a round they missed', () => {
  setup(3, 'CHAMELEON').startGame('CHAMELEON');
  ready();
  store.getState().advancePhase('ACTION');
  for (const id of store.getState().room.gameState.speakerOrder) intent(id, 'CHAMELEON_END_SPEAKER_TURN');
  const room = store.getState().room;
  store.setState({ room: { ...room, players: [...room.players, player('spectator')] } });
  intent('spectator', 'SUBMIT_VOTE', 'p0');
  assert.deepEqual(store.getState().room.gameState.votes, {});
});
