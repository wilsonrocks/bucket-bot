import { describe, expect, it } from 'vitest'
import { challengeOptions, parseChallengePick } from './painting-challenge-options'

const discord = (over: Record<string, unknown>) => ({
  discord_user_id: '1',
  discord_username: null,
  discord_display_name: null,
  discord_nickname: null,
  name: null,
  ...over,
})

describe('challengeOptions', () => {
  it('lists players not yet entered, sorted, with short names', () => {
    const [players] = challengeOptions(
      [
        { id: 2, name: 'Zed' },
        { id: 1, name: 'Amy', short_name: 'A' },
        { id: 3, name: 'Entered' },
      ],
      [],
      new Set([3]),
    )
    expect(players).toEqual({
      group: 'Players',
      items: [
        { value: '1', label: 'Amy (A)' },
        { value: '2', label: 'Zed' },
      ],
    })
  })

  it('adds Discord members with no player, skipping linked ones', () => {
    const groups = challengeOptions(
      [],
      [
        discord({ discord_user_id: '10', discord_username: 'bob', discord_display_name: 'Bob B' }),
        discord({ discord_user_id: '11', discord_username: 'linked', name: 'A Player' }),
        discord({ discord_user_id: '12', discord_username: 'al', discord_nickname: 'Al (Guild)' }),
        discord({ discord_user_id: '13', discord_username: 'cat' }),
      ],
      new Set(),
    )
    expect(groups[1]).toEqual({
      group: 'Discord members who have never played',
      items: [
        { value: 'discord:12', label: 'Al (Guild) @al' },
        { value: 'discord:10', label: 'Bob B @bob' },
        { value: 'discord:13', label: 'cat' },
      ],
    })
  })

  it('has no Discord group when every member has a player', () => {
    const groups = challengeOptions([], [discord({ name: 'Someone' })], new Set())
    expect(groups.map((g) => g.group)).toEqual(['Players'])
  })
})

describe('parseChallengePick', () => {
  it('tells players and Discord members apart', () => {
    expect(parseChallengePick('42')).toEqual({ kind: 'player', playerId: '42' })
    expect(parseChallengePick('discord:123456')).toEqual({
      kind: 'discord',
      discordUserId: '123456',
    })
  })
})
