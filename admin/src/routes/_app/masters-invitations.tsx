import {
  useDeleteMastersInvitation,
  useGetMastersInvitations,
  useGetPlayers,
  usePutMastersInvitation,
} from '@/api/hooks'
import type { GetMastersInvitationYear200Item } from '@/api/hooks'
import { RequireRankingReporter } from '@/components/RequireRankingReporter'
import { ActionIcon, Button, Checkbox, Select, Stack, Switch, Table, Text } from '@mantine/core'
import { modals } from '@mantine/modals'
import { IconTrash } from '@tabler/icons-react'
import { createFileRoute } from '@tanstack/react-router'
import { useMemo, useState } from 'react'

export const Route = createFileRoute('/_app/masters-invitations')({
  component: () => (
    <RequireRankingReporter>
      <RouteComponent />
    </RequireRankingReporter>
  ),
  staticData: { title: 'Masters Invitations' },
})

const FIRST_YEAR = 2026
const YEARS = Array.from(
  { length: Math.max(1, new Date().getFullYear() - FIRST_YEAR + 1) },
  (_, i) => String(FIRST_YEAR + i),
).reverse()

function RouteComponent() {
  const [year, setYear] = useState(YEARS[0])
  const { data: invitations } = useGetMastersInvitations(year)

  return (
    <Stack>
      <Text>
        Players invited to Masters on the back of the year's results (the
        qualifying year, not the year Masters is held). Invitees with a Buried
        deck get a card for it the next time the year's decks are generated.
      </Text>
      <Select
        label="Qualifying year"
        data={YEARS}
        value={year}
        onChange={(v) => v && setYear(v)}
        allowDeselect={false}
        w={160}
      />
      {!invitations ? (
        <div>Loading...</div>
      ) : (
        <Table>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Player ({invitations.length} invited)</Table.Th>
              <Table.Th>Accepted ({invitations.filter((i) => i.accepted).length})</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {invitations.map((invitation) => (
              <InvitationRow key={invitation.player_id} year={year} invitation={invitation} />
            ))}
            <AddRow year={year} invitations={invitations} />
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  )
}

function InvitationRow({ year, invitation }: { year: string; invitation: GetMastersInvitationYear200Item }) {
  const save = usePutMastersInvitation()
  const remove = useDeleteMastersInvitation()
  const playerId = String(invitation.player_id)

  const confirmDelete = () =>
    modals.openConfirmModal({
      title: `Remove ${invitation.player_name}?`,
      children: <Text size="sm">Their {year} Masters invitation will be deleted.</Text>,
      labels: { confirm: 'Remove', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () => remove.mutate({ year, playerId }),
    })

  return (
    <Table.Tr>
      <Table.Td>{invitation.player_name}</Table.Td>
      <Table.Td>
        <Switch
          checked={invitation.accepted}
          disabled={save.isPending}
          onChange={(e) => save.mutate({ year, playerId, data: { accepted: e.currentTarget.checked } })}
          aria-label={`${invitation.player_name} accepted`}
        />
      </Table.Td>
      <Table.Td>
        <ActionIcon variant="subtle" color="red" onClick={confirmDelete} aria-label={`Remove ${invitation.player_name}`}>
          <IconTrash size={16} />
        </ActionIcon>
      </Table.Td>
    </Table.Tr>
  )
}

function AddRow({ year, invitations }: { year: string; invitations: GetMastersInvitationYear200Item[] }) {
  const { data: players } = useGetPlayers()
  const save = usePutMastersInvitation()
  const [playerId, setPlayerId] = useState<string | null>(null)
  const [accepted, setAccepted] = useState(false)

  const options = useMemo(() => {
    const invited = new Set(invitations.map((i) => i.player_id))
    return (players ?? [])
      .filter((p) => !invited.has(p.id))
      .map((p) => ({ value: String(p.id), label: p.short_name ? `${p.name} (${p.short_name})` : p.name }))
      .sort((a, b) => a.label.localeCompare(b.label))
  }, [players, invitations])

  const add = () => {
    if (!playerId) return
    save.mutate(
      { year, playerId, data: { accepted } },
      {
        onSuccess: () => {
          setPlayerId(null)
          setAccepted(false)
        },
      },
    )
  }

  return (
    <Table.Tr>
      <Table.Td>
        <Select
          placeholder="Add a player..."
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
        <Checkbox checked={accepted} onChange={(e) => setAccepted(e.currentTarget.checked)} aria-label="Accepted" />
      </Table.Td>
      <Table.Td>
        <Button size="xs" disabled={!playerId} loading={save.isPending} onClick={add}>
          Add
        </Button>
      </Table.Td>
    </Table.Tr>
  )
}
