import { test } from 'node:test';
import assert from 'node:assert/strict';
import { every } from '../src/loop.js';

test('a job repeats, backs off while it fails, logs each error once and says when it recovers', async () => {
  const waits = [], logs = [];
  let next;
  const results = ['ok', 90_000, new Error('down'), new Error('down'), new Error('odd'), 'ok'];
  const fn = async () => { const r = results.shift(); if (r instanceof Error) throw r; return r; };
  await every(60_000, 'Job', fn, { setTimer: (run, ms) => { next = run; waits.push(ms); }, log: { log: (m) => logs.push(m), error: (m, e) => logs.push(`${m} ${e.message}`) } });
  while (results.length) await next();
  assert.deepEqual(waits, [60_000, 90_000, 120_000, 240_000, 480_000, 60_000]); // a returned number is the next wait
  assert.deepEqual(logs, ['Job: down', 'Job: odd', 'Job: working again after 3 failed tries']);
});

test('the wait never grows past 30 minutes, unless the job is slower than that anyway', async () => {
  const run = async (ms, times) => { const waits = []; let next; await every(ms, 'J', async () => { throw new Error('x'); }, { setTimer: (r, w) => { next = r; waits.push(w); }, log: { error() {} } }); for (let i = 1; i < times; i++) await next(); return waits.at(-1); };
  assert.equal(await run(60_000, 12), 30 * 60_000);
  assert.equal(await run(3_600_000, 3), 3_600_000);
});
