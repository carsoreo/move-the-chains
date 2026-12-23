import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ALERTS, alertsMenu, alertsButton, pingsFor } from '../src/alerts.js';

const state = { links: { a: 1, b: 2, c: 1 }, alerts: { a: ['players', 'trades'], b: ['players'], z: ['trades'] } };

test('only members who asked are pinged, and for their own team where that matters', () => {
  assert.deepEqual(pingsFor(state, 'trades'), ['a', 'z']);
  assert.deepEqual(pingsFor(state, 'players', 1), ['a']);
  assert.deepEqual(pingsFor(state, 'players', 9), []);
  assert.deepEqual(pingsFor({ links: {} }, 'trades'), []);
});

test('the menu opens with your choices ticked and can be cleared', () => {
  const menu = (id) => alertsMenu(state, id).components[0].toJSON().components[0];
  assert.deepEqual(menu('a').options.filter((o) => o.default).map((o) => o.value), ['players', 'trades']);
  assert.equal(menu('a').min_values, 0);
  assert.equal(menu('a').options.length, Object.keys(ALERTS).length);
  assert.match(alertsMenu(state, 'nobody').content, /don't get pinged for anything/);
  assert.match(alertsMenu({ links: {}, alerts: { n: ['players'] } }, 'n').content, /Run `\/link`/);
});

test('the history link button only appears with a web address', () => {
  assert.equal(alertsButton('https://site.test').toJSON().components.length, 2);
  assert.equal(alertsButton('').toJSON().components.length, 1);
});
