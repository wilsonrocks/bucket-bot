export const DISCORD_PREFIX = 'discord:'

interface PlayerLike {
  id: number
  name: string
  short_name?: string | null
}

interface DiscordUserLike {
  discord_user_id: string
  discord_username: string | null
  discord_display_name: string | null
  discord_nickname: string | null
  /** The linked player's name; null when no player has this account. */
  name?: string | null
}

export type ChallengePick =
  | { kind: 'player'; playerId: string }
  | { kind: 'discord'; discordUserId: string }

/**
 * Dropdown groups for adding a painting challenge entrant: every player not
 * yet entered, then Discord members with no player record at all (people who
 * have never played), who get a player created when added.
 */
export function challengeOptions(
  players: PlayerLike[],
  discordUsers: DiscordUserLike[],
  enteredPlayerIds: Set<number>,
) {
  const byLabel = (a: { label: string }, b: { label: string }) =>
    a.label.localeCompare(b.label)

  const playerItems = players
    .filter((p) => !enteredPlayerIds.has(p.id))
    .map((p) => ({
      value: String(p.id),
      label: p.short_name ? `${p.name} (${p.short_name})` : p.name,
    }))
    .sort(byLabel)

  const discordItems = discordUsers
    .filter((u) => !u.name)
    .map((u) => {
      const shown =
        u.discord_nickname || u.discord_display_name || u.discord_username || u.discord_user_id
      const handle = u.discord_username && u.discord_username !== shown ? ` @${u.discord_username}` : ''
      return { value: `${DISCORD_PREFIX}${u.discord_user_id}`, label: `${shown}${handle}` }
    })
    .sort(byLabel)

  return [
    { group: 'Players', items: playerItems },
    ...(discordItems.length > 0
      ? [{ group: 'Discord members who have never played', items: discordItems }]
      : []),
  ]
}

export function parseChallengePick(value: string): ChallengePick {
  return value.startsWith(DISCORD_PREFIX)
    ? { kind: 'discord', discordUserId: value.slice(DISCORD_PREFIX.length) }
    : { kind: 'player', playerId: value }
}
