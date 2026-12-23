// What each member wants to be pinged for. Kept in state.alerts as { discordUserId: ['players', …] }; nobody is pinged
// until they choose something.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';

export const ALERTS = {
  players: { emoji: '🏈', label: 'My players', description: 'News and injuries for players on your team (needs /link)' },
  trades: { emoji: '🔄', label: 'Trades', description: 'Every trade in the league, once it goes through' },
  recap: { emoji: '📊', label: 'Weekly recap', description: "When a week's recap is posted" },
  headlines: { emoji: '📰', label: 'NFL headlines', description: 'League-wide news: signings, injuries, coaching moves' },
  news: { emoji: '📣', label: 'All player news', description: 'Every update on every rostered player. Busy on game days' },
};

// The members to ping for one kind of alert. With `rosterId`, only those linked to that team.
export const pingsFor = (state, kind, rosterId) => Object.entries(state.alerts ?? {})
  .filter(([id, kinds]) => kinds.includes(kind) && (rosterId == null || state.links[id] === rosterId))
  .map(([id]) => id);

export function alertsMenu(state, userId) {
  const mine = state.alerts?.[userId] ?? [];
  const lines = [mine.length ? `You get pinged for: **${mine.map((k) => ALERTS[k].label).join('**, **')}**.` : "You don't get pinged for anything yet."];
  if (mine.includes('players') && !state.links[userId]) lines.push('Run `/link` with your Sleeper username so the bot knows which players are yours.');
  lines.push('Pick as many as you like. Clear them all to turn pings off.');
  return {
    content: lines.join('\n'),
    components: [new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
      .setCustomId('alerts').setPlaceholder('Choose what pings you')
      .setMinValues(0).setMaxValues(Object.keys(ALERTS).length)
      .addOptions(Object.entries(ALERTS).map(([value, a]) => ({ value, label: a.label, description: a.description, emoji: a.emoji, default: mine.includes(value) }))))],
  };
}

export const alertsButton = (siteUrl) => new ActionRowBuilder().addComponents(
  new ButtonBuilder().setCustomId('alerts-open').setLabel('Choose my alerts').setEmoji('🔔').setStyle(ButtonStyle.Primary),
  ...(/^https?:\/\//.test(siteUrl ?? '') ? [new ButtonBuilder().setLabel('League history').setStyle(ButtonStyle.Link).setURL(siteUrl)] : []),
);
