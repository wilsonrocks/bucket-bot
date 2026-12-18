import {
  uploadTeamImage,
  useGetAllDiscordUsers,
  useGetBuriedYears,
  usePostBuriedYearsYearDmDrip,
  usePostBuriedYearsYearDmTest,
  usePostBuriedYearsYearGenerate,
  usePutBuriedYearsYear,
} from '@/api/hooks'
import type { GetBuriedYears200Item } from '@/api/hooks'
import { ImageUploader } from '@/components/ImageUploader'
import { RequireRankingReporter } from '@/components/RequireRankingReporter'
import { useAuth } from '@/hooks/useAuth'
import { SITE_URL } from '@/helpers/site-url'
import {
  describeSpan,
  dripStatus,
  estimateDripFinish,
  formatUk,
} from '@/helpers/buried-drip'
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Group,
  NumberInput,
  Paper,
  Select,
  Stack,
  Switch,
  Text,
  Title,
} from '@mantine/core'
import { DatePickerInput } from '@mantine/dates'
import { modals } from '@mantine/modals'
import { createFileRoute } from '@tanstack/react-router'
import { useMemo, useState } from 'react'

export const Route = createFileRoute('/_app/buried')({
  component: () => (
    <RequireRankingReporter>
      <RouteComponent />
    </RequireRankingReporter>
  ),
  staticData: { title: 'Malifaux Buried' },
})

function RouteComponent() {
  const { data: years } = useGetBuriedYears()
  if (!years) return <div>Loading...</div>

  return (
    <Stack>
      <Text>
        Malifaux Buried is each player's year in review: a deck of cards built
        from their results, painting awards, events organised and rankings.
        Generate the decks after the cutoff, check a few on the site, publish,
        then DM everyone their link.
      </Text>
      {years.map((year) => (
        <BuriedYearPanel key={year.year} year={year} />
      ))}
    </Stack>
  )
}

function BuriedYearPanel({ year }: { year: GetBuriedYears200Item }) {
  const update = usePutBuriedYearsYear()
  const generate = usePostBuriedYearsYearGenerate()
  const dmTest = usePostBuriedYearsYearDmTest()
  const [uploading, setUploading] = useState(false)
  const [cutoff, setCutoff] = useState<string | null>(year.cutoff_date)

  const yearParam = String(year.year)
  const running = year.generation.state === 'running'
  const published = year.published_at !== null

  const uploadCardBack = async (file: File) => {
    setUploading(true)
    try {
      const key = await uploadTeamImage(file, 'buried')
      await update.mutateAsync({
        year: yearParam,
        data: { card_back_image_key: key },
      })
    } finally {
      setUploading(false)
    }
  }

  return (
    <Paper withBorder p="md">
      <Stack>
        <Group justify="space-between">
          <Title order={3}>Buried {year.year}</Title>
          <Group gap="xs">
            {!year.has_generator && <Badge color="red">No generator</Badge>}
            <Badge color={published ? 'green' : 'gray'}>
              {published ? 'Published' : 'Not published'}
            </Badge>
          </Group>
        </Group>

        <Group align="flex-start" gap="xl">
          <div style={{ width: 200 }}>
            <ImageUploader
              label="Card back logo"
              value={year.card_back_image_key}
              onChange={uploadCardBack}
              loading={uploading}
              enableCrop={false}
            />
            <Text size="xs" c="dimmed" mt={4}>
              Shown face-down before the first flip, and as the link preview
              image when a deck is shared.
            </Text>
          </div>

          <Stack gap="xs" style={{ flex: 1 }}>
            <Group align="flex-end">
              <DatePickerInput
                label="Cutoff (exclusive)"
                description="Events from 1 Jan up to, not including, this date"
                value={cutoff}
                onChange={setCutoff}
                valueFormat="D MMMM YYYY"
                minDate={`${year.year}-01-02`}
                maxDate={`${year.year + 1}-01-01`}
                defaultDate={cutoff ?? `${year.year}-12-01`}
                w={300}
              />
              <Button
                variant="default"
                disabled={!cutoff || cutoff === year.cutoff_date}
                loading={update.isPending}
                onClick={() =>
                  cutoff &&
                  update.mutate({ year: yearParam, data: { cutoff_date: cutoff } })
                }
              >
                Save cutoff
              </Button>
            </Group>

            <Text>
              <strong>{year.player_count}</strong> decks
              {year.last_generated_at &&
                `, last generated ${new Date(year.last_generated_at).toLocaleString()}`}
              . <strong>{year.dm_sent_count}</strong> DMed,{' '}
              <strong>{year.dm_pending_count}</strong> waiting (players with a
              linked Discord account).
            </Text>

            <GenerationStatus year={year} />

            <Group>
              <Button
                disabled={!year.has_generator}
                loading={running || generate.isPending}
                onClick={() => generate.mutate({ year: yearParam })}
              >
                {year.player_count > 0 ? 'Regenerate' : 'Generate'}
              </Button>
              <Switch
                label="Published"
                checked={published}
                disabled={update.isPending}
                onChange={(e) =>
                  update.mutate({
                    year: yearParam,
                    data: { published: e.currentTarget.checked },
                  })
                }
              />
            </Group>

            <Group align="flex-end">
              <TestDm year={yearParam} send={dmTest.mutate} sending={dmTest.isPending} />
            </Group>

            <DmDrip year={year} />

            <Text size="sm" c="dimmed">
              Decks live at{' '}
              <Anchor href={`${SITE_URL}/player/1/buried/${year.year}`} target="_blank">
                /player/:id/buried/{year.year}
              </Anchor>{' '}
              and 404 until published.
            </Text>
          </Stack>
        </Group>
      </Stack>
    </Paper>
  )
}

/**
 * DMs every player their link one at a time, one every N minutes, 08:00–22:00
 * UK, in random order, sent by a minute cron on the backend (prod only).
 */
function DmDrip({ year }: { year: GetBuriedYears200Item }) {
  const drip = usePostBuriedYearsYearDmDrip()
  const running = year.dm_interval_minutes !== null
  const [interval, setIntervalMinutes] = useState<number | string>(
    year.dm_interval_minutes ?? 10,
  )
  const minutes = typeof interval === 'number' ? interval : NaN
  const validInterval = Number.isInteger(minutes) && minutes >= 1
  const yearParam = String(year.year)
  const published = year.published_at !== null
  const status = dripStatus(year)

  const start = () => {
    const now = new Date()
    const finish = estimateDripFinish(year.dm_pending_count, minutes, now)
    modals.openConfirmModal({
      title: `Start DMing Buried ${year.year}`,
      children: (
        <Stack gap="xs">
          <Text>
            DMs {year.dm_pending_count} player
            {year.dm_pending_count === 1 ? '' : 's'} their link, in random
            order, one every {minutes} minute{minutes === 1 ? '' : 's'}, only
            between 08:00 and 22:00 UK time. The first goes within a minute
            (or at 08:00).
          </Text>
          {finish && (
            <Text>
              The last should go around <strong>{formatUk(finish)}</strong>{' '}
              ({describeSpan(now, finish)} from now).
            </Text>
          )}
          <Text size="sm" c="dimmed">
            Anyone already DMed is skipped. Players whose DMs fail are skipped
            for this run and retried if you start it again. Only works in prod.
          </Text>
        </Stack>
      ),
      labels: { confirm: 'Start', cancel: 'Cancel' },
      confirmProps: { color: 'red' },
      onConfirm: () =>
        drip.mutate({ year: yearParam, data: { interval_minutes: minutes } }),
    })
  }

  return (
    <Stack gap="xs">
      <Group align="flex-end">
        <NumberInput
          label="Minutes between DMs"
          value={interval}
          onChange={setIntervalMinutes}
          min={1}
          max={24 * 60}
          allowDecimal={false}
          w={180}
        />
        {running ? (
          <>
            <Button
              variant="default"
              disabled={!validInterval || minutes === year.dm_interval_minutes}
              loading={drip.isPending}
              onClick={() =>
                drip.mutate({ year: yearParam, data: { interval_minutes: minutes } })
              }
            >
              Update interval
            </Button>
            <Button
              color="red"
              variant="outline"
              loading={drip.isPending}
              onClick={() => drip.mutate({ year: yearParam, data: { stop: true } })}
            >
              Stop
            </Button>
          </>
        ) : (
          <Button
            color="red"
            disabled={!published || !validInterval || year.dm_pending_count === 0}
            loading={drip.isPending}
            onClick={start}
          >
            Start DMing everyone
          </Button>
        )}
      </Group>
      {status && <Alert color="blue">{status}</Alert>}
      {year.dm_failed_count > 0 && (
        <Text size="sm" c="dimmed">
          {year.dm_failed_count} couldn't be DMed (DMs closed or left the
          server); starting again retries them.
        </Text>
      )}
    </Stack>
  )
}

function GenerationStatus({ year }: { year: GetBuriedYears200Item }) {
  const g = year.generation
  if (g.state === 'running')
    return (
      <Alert color="blue">
        Generating since {new Date(g.startedAt!).toLocaleTimeString()}…
      </Alert>
    )
  if (g.state === 'failed')
    return <Alert color="red">Generation failed: {g.error}</Alert>
  if (g.state === 'done' && g.result)
    return (
      <Alert color="green">
        Generated {g.result.players} decks ({g.result.cards} cards)
        {g.result.removed > 0 && `, removed ${g.result.removed}`}.
      </Alert>
    )
  return null
}

/** Pick who gets the test DM: you by default, or any Discord user on the server. */
function TestDm({
  year,
  send,
  sending,
}: {
  year: string
  send: ReturnType<typeof usePostBuriedYearsYearDmTest>['mutate']
  sending: boolean
}) {
  const auth = useAuth()
  const { data: discordUsers } = useGetAllDiscordUsers()
  const [chosen, setChosen] = useState<string | null>(null)

  const options = useMemo(
    () =>
      (discordUsers ?? [])
        .map((user) => ({
          value: String(user.discord_user_id),
          label: (user.name ||
            user.discord_display_name ||
            user.discord_username ||
            user.discord_user_id) as string,
        }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    [discordUsers],
  )
  const me = discordUsers?.find((u) => u.discord_username === auth?.username)
  const recipient = chosen ?? (me ? String(me.discord_user_id) : null)

  return (
    <>
      <Select
        label="Test DM to"
        placeholder="Me"
        data={options}
        value={recipient}
        onChange={setChosen}
        searchable
        allowDeselect={false}
        limit={50}
        w={240}
      />
      <Button
        variant="default"
        loading={sending}
        onClick={() =>
          send({ year, data: recipient ? { discordUserId: recipient } : {} })
        }
      >
        Send test DM
      </Button>
    </>
  )
}
