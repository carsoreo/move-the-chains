// Runs the real bot against a pretend Discord server and pretend APIs: `node --import ./test/fake/discord.js src/bot.js`.
// Used by test/bot.test.js. Everything the bot sends is printed as one JSON line.
import { registerHooks } from 'node:module';
import { EventEmitter } from 'node:events';
import { pathToFileURL } from 'node:url';

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'discord.js' && !context.parentURL?.includes('/test/fake/') && !context.parentURL?.includes('node_modules')) return { url: new URL('./client.js', import.meta.url).href, shortCircuit: true };
    return next(specifier, context);
  },
});

const out = (o) => process.stdout.write(`${JSON.stringify(o)}\n`);
const scenario = (await import(pathToFileURL(process.env.SCENARIO).href)).default;

// An existing Manager role that can manage the server, when the scenario asks for one.
const strong = scenario.strongManager;

// Channels, members and roles, as much of them as the bot touches.
let nextId = 100;
const cache = (entries = []) => Object.assign(new Map(entries), { find(fn) { return [...this.values()].find(fn); } });
const channels = cache(), roles = cache();
if (strong) roles.set('strong', { id: 'strong', name: 'Manager', permissions: { has: () => true } });
const channel = ({ name, topic, parent = null }) => {
  const id = String(nextId++);
  const ch = { id, name, topic, parentId: parent,
    setName: async (n) => { ch.name = n; }, setTopic: async (t) => { ch.topic = t; }, setParent: async (p) => { ch.parentId = p; },
    permissionsFor: () => ({ has: () => scenario.embeds !== false }), permissionOverwrites: { edit: async () => {} },
    messages: { delete: async () => {}, fetch: async () => { throw new Error('gone'); } },
    send: async (m) => { if (scenario.failChannel?.(name, m)) throw new Error('Discord is down'); out({ to: name, parent: channels.get(ch.parentId)?.name, ...m }); return { id: String(nextId++) }; } };
  channels.set(id, ch);
  return ch;
};
const member = (id) => ({ id, permissions: { has: () => scenario.managers?.includes(id) ?? false }, roles: { cache: cache(), add: async (r) => out({ role: r.map((x) => roles.get(x).name), member: id }) } });
const guild = {
  available: scenario.available !== false,
  commands: { set: async (c) => out({ commands: c.map((x) => x.name) }) },
  channels: { cache: channels, create: async (o) => channel(o) },
  roles: { everyone: {}, cache: roles, create: async (o) => { const r = { id: String(nextId++), name: o.name, permissions: { has: () => false } }; roles.set(r.id, r); out({ madeRole: o.name, permissions: o.permissions }); return r; } },
  members: { fetchMe: async () => ({ permissions: { has: () => true } }), fetch: async (id) => member(id) },
};
export class FakeClient extends EventEmitter {
  constructor() { super(); this.channels = { cache: channels }; this.guilds = { fetch: async () => guild }; this.user = { id: 'bot', tag: 'bot#1', setActivity() {} }; }
  async login() {
    this.emit('clientReady');
    for (const i of scenario.interactions ?? []) {
      await new Promise((r) => setTimeout(r, 150));
      const say = async (m) => out({ reply: typeof m === 'string' ? { content: m } : m, to: i.user });
      this.emit('interactionCreate', {
        user: { id: i.user }, guild, memberPermissions: { has: () => scenario.managers?.includes(i.user) ?? false }, commandName: i.command, customId: i.id, values: i.values,
        options: { getString: (n) => i.options?.[n] ?? null, getUser: (n) => i.options?.[n] ?? null, getSubcommand: () => i.sub },
        isAutocomplete: () => false, isChatInputCommand: () => !!i.command, isButton: () => i.kind === 'button', isStringSelectMenu: () => i.kind === 'menu', isRepliable: () => true,
        deferReply: async () => {}, editReply: say, reply: say, update: say,
      });
    }
    setTimeout(() => process.exit(0), scenario.runFor ?? 600);
  }
}

globalThis.fetch = async (url, init) => {
  const u = String(url), hit = Object.entries(scenario.fetch).find(([k]) => u.includes(k));
  if (u.includes('groupme.com')) out({ groupme: JSON.parse(init.body).text });
  if (!hit) return u.includes('groupme.com') ? new Response('', { status: 202 }) : new Response('null', { status: 404 });
  const body = typeof hit[1] === 'function' ? hit[1](u) : hit[1];
  return body instanceof Response ? body.clone() : new Response(typeof body === 'string' ? body : JSON.stringify(body));
};
