import {
  useDeletePaintingChallenge,
  useGetAllDiscordUsers,
  useGetPaintingChallenge,
  useGetPlayers,
  usePutPaintingChallenge,
  usePutPaintingChallengeForDiscordUser,
} from '@/api/hooks'
import {
  challengeOptions,
  parseChallengePick,
} from '@/helpers/painting-challenge-options'
import type { GetPaintingChallengeYear200Item } from '@/api/hooks'
import { RequireRankingReporter } from '@/components/RequireRankingReporter'
import {
  ActionIcon,
  Button,
  Group,
  NumberInput,
  Select,
  Stack,
  Table,
  Text,
} from '@mantine/core'
import { modals } from '@mantine/modals'
import { IconTrash } from '@tabler/icons-react'
import { createFileRoute } from '@tanstack/react-router'
import { useMemo, useState } from 'react'

export const Route = createFileRoute('/_app/painting-challenge')({
  component: () => (
    <RequireRankingReporter>
      <RouteComponent />
    </RequireRankingReporter>
  ),
  staticData: { title: 'Painting Challenge' },
})

/** Pledge levels: SS to paint each month. Matches the CHECK on painting_challenge.pledge_ss. */
const PLEDGES = [
  { value: '1', label: 'Totem (1 SS)' },
  { value: '6', label: 'Minion (6 SS)' },
  { value: '11', label: 'Enforcer (11 SS)' },
  { value: '16', label: 'Henchman (16 SS)' },
  { value: '21', label: 'Master (21 SS)' },
]

const FIRST_YEAR = 2026
const YEARS = Array.from(
  { length: Math.max(1, new Date().getFullYear() - FIRST_YEAR + 1) },
  (_, i) => String(FIRST_YEAR + i),
).reverse()

function RouteComponent() {
  const [year, setYear] = useState(YEARS[0])
  const { data: entries } = useGetPaintingChallenge(year)

  return (
    <Stack>
      <Text>
        The UK Malifaux painting challenge: each entrant's pledge and the total
        SS they painted in the year, copied from the organisers' spreadsheet.
        Players with a Buried deck get a card for it the next time the year's
        decks are generated.
      </Text>
      <Select
        label="Year"
        data={YEARS}
        value={year}
        onChange={(v) => v && setYear(v)}
        allowDeselect={false}
        w={120}
      />
      {!entries ? (
        <div>Loading...</div>
      ) : (
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Player</Table.Th>
              <Table.Th>Pledge</Table.Th>
              <Table.Th>SS painted</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {entries.map((entry) => (
              // Keyed on the saved values so a refetch resets the row's edits.
              <EntryRow
                key={`${entry.player_id}-${entry.updated_at}`}
                year={year}
                entry={entry}
              />
            ))}
            <AddRow year={year} entries={entries} />
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  )
}

function EntryRow({ year, entry }: { year: string; entry: GetPaintingChallengeYear200Item }) {
  const save = usePutPaintingChallenge()
  const remove = useDeletePaintingChallenge()
  const [pledge, setPledge] = useState(String(entry.pledge_ss))
  const [painted, setPainted] = useState<number>(entry.painted_ss)
  const dirty = pledge !== String(entry.pledge_ss) || painted !== entry.painted_ss

  const confirmDelete = () =>
    modals.openConfirmModal({
      title: `Remove ${entry.player_name}?`,
      children: <Text size="sm">Their {year} painting challenge entry will be deleted.</Text>,
      labels: { confirm: 'Remove', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => remove.mutate({ year, playerId: String(entry.player_id) }),
    })

  return (
    <Table.Tr>
      <Table.Td>{entry.player_name}</Table.Td>
      <Table.Td>
        <Select data={PLEDGES} value={pledge} onChange={(v) => v && setPledge(v)} allowDeselect={false} w={180} />
      </Table.Td>
      <Table.Td>
        <NumberInput value={painted} onChange={(v) => setPainted(Number(v) || 0)} min={0} allowDecimal={false} w={120} />
      </Table.Td>
      <Table.Td>
        <Group gap="xs" wrap="nowrap">
          <Button
            size="xs"
            disabled={!dirty}
            loading={save.isPending}
            onClick={() =>
              save.mutate({
                year,
                playerId: String(entry.player_id),
                data: { pledge_ss: Number(pledge), painted_ss: painted },
              })
            }
          >
            Save
          </Button>
          <ActionIcon variant="subtle" color="red" onClick={confirmDelete} aria-label={`Remove ${entry.player_name}`}>
            <IconTrash size={16} />
          </ActionIcon>
        </Group>
      </Table.Td>
    </Table.Tr>
  )
}

function AddRow({ year, entries }: { year: string; entries: GetPaintingChallengeYear200Item[] }) {
  const { data: players } = useGetPlayers()
  const { data: discordUsers } = useGetAllDiscordUsers()
  const save = usePutPaintingChallenge()
  const saveForDiscord = usePutPaintingChallengeForDiscordUser()
  const [playerId, setPlayerId] = useState<string | null>(null)
  const [pledge, setPledge] = useState<string | null>(null)
  const [painted, setPainted] = useState<number>(0)

  const options = useMemo(
    () =>
      challengeOptions(
        players ?? [],
        discordUsers ?? [],
        new Set(entries.map((e) => e.player_id)),
      ),
    [players, discordUsers, entries],
  )

  const add = () => {
    if (!playerId || !pledge) return
    const data = { pledge_ss: Number(pledge), painted_ss: painted }
    const onSuccess = () => {
      setPlayerId(null)
      setPledge(null)
      setPainted(0)
    }
    const pick = parseChallengePick(playerId)
    if (pick.kind === 'discord') {
      saveForDiscord.mutate(
        { year, discordUserId: pick.discordUserId, data },
        { onSuccess },
      )
    } else {
      save.mutate({ year, playerId: pick.playerId, data }, { onSuccess })
    }
  }

  return (
    <Table.Tr>
      <Table.Td>
        <Select
          placeholder="Add a player or Discord member..."
          data={options}
          value={playerId}
          onChange={setPlayerId}
          searchable
          clearable
          limit={50}
          w={260}
        />
      </Table.Td>
      <Table.Td>
        <Select placeholder="Pledge" data={PLEDGES} value={pledge} onChange={setPledge} w={180} />
      </Table.Td>
      <Table.Td>
        <NumberInput value={painted} onChange={(v) => setPainted(Number(v) || 0)} min={0} allowDecimal={false} w={120} />
      </Table.Td>
      <Table.Td>
        <Button size="xs" disabled={!playerId || !pledge} loading={save.isPending || saveForDiscord.isPending} onClick={add}>
          Add
        </Button>
      </Table.Td>
    </Table.Tr>
  )
}
