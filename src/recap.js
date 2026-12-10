import { existsSync } from 'node:fs';
import { weeklyRecap } from './format.js';

// A league's own recap layout lives in recap.local.js, which git ignores (see recap.example.js).
const file = new URL('../recap.local.js', import.meta.url);
// A broken file must not stop the bot: warn and post the standard recap.
const custom = (existsSync(file) && (await import(file).catch((e) => console.warn(`recap.local.js: ${e.message}`)))?.default) || {};

// Functions in the layout are run here (they may be async) so weeklyRecap only sees names and text.
// One that fails is left out, so a broken extra can't stop the recap.
const run = async (s, week) => {
  if (Array.isArray(s)) return Promise.all(s.map((x) => run(x, week)));
  if (typeof s !== 'function') return s;
  try { return [await s(week)].flat().join('\n'); } catch (e) { console.warn(`recap.local.js: ${e.message}`); return null; }
};

export async function recap(week, { sections } = custom) {
  return weeklyRecap(week, sections ? await run(sections, week) : undefined);
}
