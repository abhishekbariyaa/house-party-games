import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newDocument, processRequest, playerView } from '../supabase/functions/_shared/multiplayer.js';

function room(game, count = 3) {
  let now = Date.now();
  const profile = id => ({ name: id, avatar: '👾', color: '#123456' });
  let doc = newDocument('p0', 'TEST', profile('p0'), game, now);
  const api = {
    get doc() { return doc; },
    get now() { return now; },
    send(id, action, data = {}) {
      doc = processRequest(doc, id, { action, ...data }, now);
      return doc.room;
    },
    intent(id, intent, data) { return this.send(id, 'intent', { intent, data }); },
    wait(ms) {
      for (let left = ms; left > 0;) {
        const step = Math.min(left, 5000); now += step; left -= step;
        for (const p of [...doc.room.players]) this.send(p.id, 'poll');
      }
    },
  };
  for (let i = 1; i < count; i++) api.send('p' + i, 'join', { profile: profile('p' + i) });
  return api;
}

function ready(api) {
  for (const p of api.doc.room.players) api.intent(p.id, 'MARK_READY');
}

test('membership and host controls are enforced on the server', () => {
  const api = room('CHAMELEON', 2);
  assert.throws(() => api.send('outsider', 'poll'), /member/);
  assert.throws(() => api.send('p1', 'start', { game: 'CHAMELEON' }), /host/);
  assert.throws(() => api.send('p0', 'start', { game: 'CHAMELEON' }), /count/);
  api.send('p2', 'join', { profile: { name: 'p2' } });
  api.send('p0', 'start', { game: 'CHAMELEON' });
  assert.throws(() => api.send('p3', 'join', { profile: { name: 'p3' } }), /already playing/);
  assert.throws(() => api.intent('p1', 'HOST_ADVANCE_PHASE', 'ACTION'), /Unknown action/);
  assert.throws(() => api.intent('p1', 'SUBMIT_VOTE', 'p1'), /another player/);
  api.send('p0', 'advance', { phase: 'ACTION' });
  assert.equal(api.doc.room.phase, 'DEAL');
});

test('Chameleon exposes the word only to innocents and resolves sudden death privately', () => {
  const api = room('CHAMELEON');
  api.send('p0', 'start', { game: 'CHAMELEON' });
  const gs = api.doc.room.gameState;
  for (const p of api.doc.room.players) {
    const view = playerView(api.doc.room, p.id).gameState;
    if (p.id === gs.chameleonId) {
      assert.equal(view.chameleonId, p.id);
      assert.equal(view.targetWord, '');
    } else {
      assert.equal(view.chameleonId, '');
      assert.equal(view.targetWord, gs.targetWord);
    }
  }
  ready(api); api.send('p0', 'advance', { phase: 'ACTION' });
  for (const id of gs.speakerOrder) api.intent(id, 'CHAMELEON_END_SPEAKER_TURN');
  for (const p of api.doc.room.players) api.intent(p.id, 'SUBMIT_VOTE', p.id === gs.chameleonId ? gs.speakerOrder.find(id => id !== p.id) : gs.chameleonId);
  assert.equal(api.doc.room.phase, 'REVEAL');
  assert.equal(playerView(api.doc.room, gs.chameleonId).gameState.targetWord, '');
  assert.throws(() => api.intent(gs.speakerOrder.find(id => id !== gs.chameleonId), 'CHAMELEON_GUESS_WORD', gs.targetWord), /Only the Chameleon/);
  api.intent(gs.chameleonId, 'CHAMELEON_GUESS_WORD', gs.targetWord);
  assert.equal(api.doc.room.gameState.roundScores[gs.chameleonId], 150);
});

test('Fakin It protects the prompt and scores once', () => {
  const api = room('FAKIN_IT');
  api.send('p0', 'start', { game: 'FAKIN_IT' });
  const gs = api.doc.room.gameState;
  assert.equal(playerView(api.doc.room, gs.fakerId).gameState.realPrompt, '');
  const innocent = api.doc.room.players.find(p => p.id !== gs.fakerId).id;
  assert.equal(playerView(api.doc.room, innocent).gameState.fakerId, '');
  assert.equal(playerView(api.doc.room, innocent).gameState.realPrompt, gs.realPrompt);
  ready(api); api.intent('p0', 'FAKIN_IT_TRIGGER_COUNTDOWN');
  api.wait(5000);
  assert.equal(api.doc.room.phase, 'DISCUSSION');
  assert.equal(playerView(api.doc.room, gs.fakerId).gameState.realPrompt, gs.realPrompt);
  api.send('p0', 'advance', { phase: 'VOTING' });
  for (const p of api.doc.room.players) api.intent(p.id, 'SUBMIT_VOTE', p.id === gs.fakerId ? innocent : gs.fakerId);
  assert.equal(api.doc.room.phase, 'REVEAL');
  const scores = api.doc.room.players.map(p => p.score);
  api.intent(innocent, 'SUBMIT_VOTE', gs.fakerId);
  assert.deepEqual(api.doc.room.players.map(p => p.score), scores);
});

test('Wavelength hides target and other guesses until reveal', () => {
  const api = room('WAVELENGTH');
  api.send('p0', 'start', { game: 'WAVELENGTH' });
  const gs = api.doc.room.gameState;
  const guessers = api.doc.room.players.filter(p => p.id !== gs.psychicId);
  assert.equal(playerView(api.doc.room, guessers[0].id).gameState.targetValue, 0);
  assert.equal(playerView(api.doc.room, gs.psychicId).gameState.targetValue, gs.targetValue);
  api.intent(gs.psychicId, 'WAVELENGTH_SUBMIT_CLUE', 'A clue');
  api.intent(guessers[0].id, 'LOCK_DIAL', gs.targetValue);
  assert.deepEqual(playerView(api.doc.room, guessers[1].id).gameState.guesses, {});
  api.intent(guessers[1].id, 'LOCK_DIAL', gs.targetValue);
  assert.equal(api.doc.room.phase, 'REVEAL');
  assert.equal(api.doc.room.gameState.roundScores[guessers[0].id], 400);
});

test('Hot Seat keeps the directive private and advances on server time', () => {
  const api = room('HOT_TAKES');
  api.send('p0', 'start', { game: 'HOT_TAKES' });
  const gs = api.doc.room.gameState;
  const audience = api.doc.room.players.filter(p => p.id !== gs.speakerId);
  assert.equal(playerView(api.doc.room, audience[0].id).gameState.directive, '');
  assert.equal(playerView(api.doc.room, gs.speakerId).gameState.directive, gs.directive);
  ready(api); api.send('p0', 'advance', { phase: 'ACTION' });
  assert.throws(() => api.send('p0', 'advance', { phase: 'VOTING' }), /server/);
  api.wait(46000);
  assert.equal(api.doc.room.phase, 'VOTING');
  for (const p of audience) api.intent(p.id, 'SUBMIT_VOTE', gs.directive === 'TRUTH' ? 'TRUTH' : 'BLUFF');
  assert.equal(api.doc.room.phase, 'REVEAL');
  assert.equal(api.doc.room.gameState.roundScores[audience[0].id], 100);
});

test('disconnect pauses a round and reconnect restores its deadline', () => {
  const api = room('HOT_TAKES');
  api.send('p0', 'start', { game: 'HOT_TAKES' });
  ready(api); api.send('p0', 'advance', { phase: 'ACTION' });
  const deadline = api.doc.room.timerEndAt;
  api.send('p2', 'leave');
  assert.ok(api.doc.room.pausedAt);
  assert.throws(() => api.intent('p1', 'HOT_TAKES_SEND_REACTION', { badge: 'SPICY' }), /paused/);
  api.wait(5000);
  // A poll represents the returning player's authenticated session.
  assert.equal(api.doc.room.pausedAt, null);
  assert.ok(api.doc.room.timerEndAt >= deadline);
});

test('closing a room prevents further access', () => {
  const api = room('WAVELENGTH', 2);
  api.send('p0', 'leave');
  assert.throws(() => api.send('p1', 'poll'), /closed/);
});

test('room capacity is enforced for every game', () => {
  for (const [game, max] of [['CHAMELEON', 12], ['WAVELENGTH', 15], ['FAKIN_IT', 10], ['HOT_TAKES', 12]]) {
    const api = room(game, max);
    assert.equal(api.doc.room.players.length, max);
    assert.throws(() => api.send('extra', 'join', { profile: { name: 'Extra' } }), /full/);
  }
});

test('a returning spectator does not block voting', () => {
  const api = room('FAKIN_IT', 4);
  api.doc.seen.p3 = 0;
  api.send('p0', 'poll');
  api.send('p0', 'start', { game: 'FAKIN_IT' });
  const faker = api.doc.room.gameState.fakerId;
  assert.equal(api.doc.room.roundPlayerIds.length, 3);
  api.send('p3', 'join', { profile: { name: 'p3' } });
  assert.equal(playerView(api.doc.room, 'p3').gameState.realPrompt, '');
  ready(api);
  api.intent('p0', 'FAKIN_IT_TRIGGER_COUNTDOWN');
  api.wait(5000);
  api.send('p0', 'advance', { phase: 'VOTING' });
  const ids = api.doc.room.roundPlayerIds;
  for (const id of ids) api.intent(id, 'SUBMIT_VOTE', id === faker ? ids.find(x => x !== id) : faker);
  assert.equal(api.doc.room.phase, 'REVEAL');
});

test('spectators cannot read the Chameleon target during the deal', () => {
  const api = room('CHAMELEON', 4);
  api.doc.seen.p3 = 0;
  api.send('p0', 'poll');
  api.send('p0', 'start', { game: 'CHAMELEON' });
  api.send('p3', 'join', { profile: { name: 'p3' } });
  const view = playerView(api.doc.room, 'p3').gameState;
  assert.equal(view.targetWord, '');
  assert.equal(view.chameleonId, '');
});

test('host disconnection pauses the round and a returning host resumes it', () => {
  const api = room('HOT_TAKES');
  api.send('p0', 'start', { game: 'HOT_TAKES' });
  api.doc.seen.p0 = 0;
  api.send('p1', 'poll');
  assert.ok(api.doc.room.pausedAt);
  assert.throws(() => api.send('p1', 'reset'), /host/);
  api.send('p0', 'join', { profile: { name: 'p0' } });
  assert.equal(api.doc.room.pausedAt, null);
});
