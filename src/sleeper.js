import fs from 'node:fs';

const BASE = 'https://api.sleeper.app/v1';
const PLAYERS_FILE = 'data/players.json';
const DAY = 24 * 60 * 60 * 1000;

export async function get(path) {
  const res = await fetch(BASE + path, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`Sleeper ${path}: HTTP ${res.status}`);
  return res.json();
}

// Written to a second file and renamed, so a crash halfway can't leave a broken file behind.
export function writeAtomic(file, text) {
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
}

let cache; // { at, players }

// Sleeper asks that the ~5MB player map be fetched at most once a day, so it's cached on disk.
export async function getPlayers() {
  if (cache && Date.now() - cache.at < DAY) return cache.players;
  let saved; // the copy on disk
  try {
    saved = { at: fs.statSync(PLAYERS_FILE).mtimeMs, players: JSON.parse(fs.readFileSync(PLAYERS_FILE, 'utf8')) };
    if (Date.now() - saved.at < DAY) return (cache = saved).players;
  } catch {}
  try {
    const players = await get('/players/nfl');
    writeAtomic(PLAYERS_FILE, JSON.stringify(players));
    cache = { at: Date.now(), players };
  } catch (err) {
    if (!saved) throw err;
    console.error(`Using yesterday's player list for another hour: ${err.message}`);
    cache = { at: Date.now() - DAY + 60 * 60 * 1000, players: saved.players };
  }
  return cache.players;
}
