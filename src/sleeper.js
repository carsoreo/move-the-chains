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
  try {
    const { mtimeMs } = fs.statSync(PLAYERS_FILE);
    if (Date.now() - mtimeMs < DAY) {
      cache = { at: mtimeMs, players: JSON.parse(fs.readFileSync(PLAYERS_FILE, 'utf8')) };
      return cache.players;
    }
  } catch {}
  const players = await get('/players/nfl');
  writeAtomic(PLAYERS_FILE, JSON.stringify(players));
  cache = { at: Date.now(), players };
  return players;
}
