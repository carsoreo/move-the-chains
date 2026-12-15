// Your league's weekly recap. Copy this file to recap.local.js (git ignores it) and edit the copy.
//
// `sections` lists the recap's blocks from top to bottom. An entry is one of:
//   - a built-in section: 'top' (top 3 scorers), 'high' (most points), 'low' (fewest points),
//     'blowout' (biggest blowout), 'bench' (biggest bench mistake: the benched player who most outscored a starter
//     he could have replaced), 'pickup' (best pickup of the week: the top-scoring starter added from waivers or
//     free agency that week), 'standings', 'playoffs' (playoff picture, Yahoo only),
//     'bracket' (playoff results and next week's games with seeds, Yahoo only)
//   - a function of the week that returns a line, a list of lines, or nothing to skip it. It can be async.
//   - an array of entries, to keep them in one block with no blank line between them
//
// A week is { week, games: [[{ name, points }, { name, points }], ...], starters: [{ id, name, team, points, slot, pos }],
// bench: [the same, with slot 'BN'], adds: [{ id, team }], standings: [{ name, wins, losses, ties, points }] }.
// `slot` is the lineup slot a player was in, `pos` the positions he can play, `adds` the week's pickups.

// Example of a section of your own: the closest game of the week.
const closest = ({ games }) => {
  const [a, b] = games.filter((g) => g.length === 2).toSorted((x, y) => Math.abs(x[0].points - x[1].points) - Math.abs(y[0].points - y[1].points))[0] ?? [];
  return a && `😬 Closest game: ${a.name} vs ${b.name}, decided by ${Math.abs(a.points - b.points).toFixed(2)}`;
};

export default {
  sections: ['top', ['high', 'low'], 'blowout', closest, ['bench', 'pickup'], 'standings'],
};
