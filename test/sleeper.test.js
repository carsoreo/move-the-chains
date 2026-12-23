import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { get } from '../src/sleeper.js';

// fetch is stubbed: these tests never touch the network.
const realFetch = globalThis.fetch;
let calls;
const respond = (body, status = 200) => { globalThis.fetch = async (url) => { calls.push(String(url)); return new Response(JSON.stringify(body), { status }); }; };
beforeEach(() => { calls = []; });
afterEach(() => { globalThis.fetch = realFetch; });

test('Sleeper requests go to the v1 API and fail loudly on errors', async () => {
  respond({ week: 9 });
  assert.deepEqual(await get('/state/nfl'), { week: 9 });
  assert.equal(calls[0], 'https://api.sleeper.app/v1/state/nfl');
  respond({}, 503);
  await assert.rejects(get('/state/nfl'), /Sleeper \/state\/nfl: HTTP 503/);
});
