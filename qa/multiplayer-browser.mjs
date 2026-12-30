import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createServer } from 'vite';
import { startMockMultiplayer } from './mock-multiplayer.mjs';

const mock = await startMockMultiplayer();
process.env.VITE_SUPABASE_URL = mock.url;
process.env.VITE_SUPABASE_ANON_KEY = 'local-qa-key';
const vite = await createServer({ envDir: false, server: { host: '127.0.0.1', port: 0 } });
let browser;
const state = page => page.evaluate(async () => {
  const { useGameStore } = await import('/src/store/gameStore.ts');
  const s = useGameStore.getState();
  return { room: s.room, player: s.localPlayer, error: s.networkError };
});
const intent = (page, action, data) => page.evaluate(async ({ action, data }) => {
  const { useGameStore } = await import('/src/store/gameStore.ts');
  useGameStore.getState().dispatchIntent(action, data);
}, { action, data });
async function waitFor(page, predicate, label) {
  for (let i = 0; i < 120; i++) {
    const s = await state(page);
    if (predicate(s)) return s;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error('Timed out: ' + label);
}
try {
  await vite.listen();
  const port = vite.httpServer.address().port;
  browser = await chromium.launch(process.env.PLAYWRIGHT_CHROME_PATH
    ? { executablePath: process.env.PLAYWRIGHT_CHROME_PATH } : {});
  for (const [index, game] of ['CHAMELEON', 'WAVELENGTH', 'FAKIN_IT', 'HOT_TAKES'].entries()) {
    const contexts = [], pages = [], errors = [];
    try {
      for (let i = 0; i < 3; i++) {
        const context = await browser.newContext({ viewport: i === 2 ? { width: 390, height: 844 } : { width: 1280, height: 800 } });
        contexts.push(context);
        const page = await context.newPage();
        pages.push(page);
        page.on('pageerror', error => errors.push(error.message));
        await page.goto('http://127.0.0.1:' + port);
      }
      const host = pages[0];
      await host.locator('.party-shelf-item').nth(index).click();
      await host.getByRole('button', { name: 'Host this game' }).click();
      await host.locator('#player-name-input').fill('QA Host');
      await host.locator('#setup-submit-btn').click();
      await host.locator('.party-room-code strong').waitFor();
      const code = (await host.locator('.party-room-code strong').innerText()).trim();
      assert(await host.locator('#start-game-btn').isDisabled());
      for (let i = 1; i < 3; i++) {
        const page = pages[i];
        await page.getByRole('button', { name: 'Join a room' }).click();
        await page.locator('#room-code-input').fill(code);
        await page.locator('#player-name-input').fill('QA Guest ' + i);
        await page.locator('#setup-submit-btn').click();
        await page.locator('.party-room-code strong').waitFor();
      }
      await host.locator('#start-game-btn').click();
      const starts = await Promise.all(pages.map(p => waitFor(p, s => s.room?.activeGame === game, 'start')));
      const ids = starts.map(s => s.player.id);
      const secret = mock.room(code).gameState;
      for (let i = 0; i < 3; i++) {
        const view = starts[i].room.gameState;
        if (game === 'CHAMELEON' && ids[i] === secret.chameleonId) assert.equal(view.targetWord, '');
        if (game === 'CHAMELEON' && ids[i] !== secret.chameleonId) assert.equal(view.chameleonId, '');
        if (game === 'FAKIN_IT' && ids[i] === secret.fakerId) assert.equal(view.realPrompt, '');
        if (game === 'WAVELENGTH' && ids[i] !== secret.psychicId) assert.equal(view.targetValue, 0);
        if (game === 'HOT_TAKES' && ids[i] !== secret.speakerId) assert.equal(view.directive, '');
      }
      if (game !== 'WAVELENGTH') {
        for (const page of pages) await page.getByRole('button', { name: 'I’ve seen my role' }).click();
        await host.getByRole('button', { name: game === 'CHAMELEON' ? 'Start clue round' : game === 'FAKIN_IT' ? 'Start countdown' : 'Start 45 second round' }).click();
      }
      if (game === 'CHAMELEON') {
        await waitFor(host, s => s.room?.phase === 'ACTION', 'clue phase');
        for (let n = 0; n < 3; n++) {
          const current = await waitFor(host, s => s.room?.phase === 'VOTING' || s.room?.gameState?.currentSpeakerIndex === n, 'speaker');
          const speaker = current.room.gameState.speakerOrder[n];
          await pages[ids.indexOf(speaker)].getByRole('button', { name: /Done Speaking/ }).click();
          await waitFor(host, s => s.room?.phase === 'VOTING' || s.room?.gameState?.currentSpeakerIndex > n, 'next speaker');
        }
        await Promise.all(pages.map(p => waitFor(p, s => s.room?.phase === 'VOTING', 'voting')));
        for (let i = 0; i < 3; i++) await intent(pages[i], 'SUBMIT_VOTE', ids.find(id => id !== ids[i] && id !== secret.chameleonId));
      } else if (game === 'WAVELENGTH') {
        const psychic = pages[ids.indexOf(secret.psychicId)];
        await psychic.getByPlaceholder(/Type your clue/).fill('QA clue');
        await psychic.getByRole('button', { name: /Send Clue to Room/ }).click();
        await Promise.all(pages.map(p => waitFor(p, s => s.room?.phase === 'VOTING', 'dial')));
        for (let i = 0; i < 3; i++) if (ids[i] !== secret.psychicId) await intent(pages[i], 'LOCK_DIAL', 50);
      } else if (game === 'FAKIN_IT') {
        await waitFor(host, s => s.room?.phase === 'ACTION', 'countdown');
        mock.expireTimer(code);
        await host.getByRole('button', { name: 'Open Voting' }).click();
        await Promise.all(pages.map(p => waitFor(p, s => s.room?.phase === 'VOTING', 'voting')));
        for (let i = 0; i < 3; i++) await intent(pages[i], 'SUBMIT_VOTE', ids.find(id => id !== ids[i] && id !== secret.fakerId) || ids.find(id => id !== ids[i]));
      } else {
        await waitFor(host, s => s.room?.phase === 'ACTION', 'rant');
        await pages[ids.findIndex(id => id !== secret.speakerId)].getByRole('button', { name: /Spicy/ }).click();
        mock.expireTimer(code);
        await Promise.all(pages.map(p => waitFor(p, s => s.room?.phase === 'VOTING', 'voting')));
        for (let i = 0; i < 3; i++) if (ids[i] !== secret.speakerId) await intent(pages[i], 'SUBMIT_VOTE', 'TRUTH');
      }
      await Promise.all(pages.map(p => waitFor(p, s => s.room?.phase === 'REVEAL', 'reveal')));
      assert.equal(await pages[2].evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'mobile horizontal overflow');
      assert.deepEqual(errors, []);
      console.log(game + ' passed with three independent sessions');
    } finally { for (const context of contexts) await context.close(); }
  }
} finally {
  await browser?.close();
  await vite.close();
  await mock.close();
}
