import { Link } from '#/components/link'

/** Team ranking points are the sum of the top this-many members' points (backend topPlayersPerTeam). */
export const TEAM_SCORING_SIZE = 5

/** Nudges a team below full scoring strength to recruit; renders nothing once it has enough members. */
export function RecruitNotice({ memberCount }: { memberCount: number }) {
  const needed = TEAM_SCORING_SIZE - memberCount
  if (needed <= 0) return null
  return (
    <p className="mt-4 rounded border border-border bg-surface px-3 py-2 text-sm">
      Team ranking points are the sum of the top {TEAM_SCORING_SIZE} players'{' '}
      <Link to="/team-rankings" search={{ typeCode: 'ROLLING_YEAR' }}>
        ranking points
      </Link>. Recruit {needed} more{' '}
      {needed === 1 ? 'member' : 'members'} to get the most points in 2027.
    </p>
  )
}
