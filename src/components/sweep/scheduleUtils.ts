import type { TumblerPhaseResponse, TumblerPlanResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import type { TFunction } from 'i18next'
import { JM_TUMBLER_MIN_CONFIRMATIONS_BETWEEN_PHASES } from '@/constants/jm'
import type { Jar } from '@/context/JamWalletInfoContext'
import { parseTimestamp } from '@/lib/dateUtils'
import { MEAN_DURATION_BETWEEN_BLOCKS_SECONDS } from '@/lib/utils'
import type { TxId } from '@/store/jmTxStore'
import type { BitcoinAddress, Factor, JarIndex, Seconds } from '@/types/global'

type AmountCounterparties = number
type ScheduleEntryKind = 'taker_coinjoin' | 'maker_session' | TumblerPhaseResponse['kind']
type ScheduleEntryStatus =
  | 'pending'
  | 'running'
  | 'awaiting_confirmation'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'skipped'
  | TumblerPhaseResponse['status']
type ScheduleStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled' | TumblerPlanResponse['status']

export type TakerEntryDetails = {
  jarIndex: JarIndex
  jar?: Jar
  amountFraction?: number
  isSweep: boolean
  numberOfRequestedCounterparties: AmountCounterparties // N-counterparties (requested)
} & (
  | {
      internal: true
      externalDestinationAddress: undefined
    }
  | {
      internal: false
      externalDestinationAddress: BitcoinAddress
    }
)

export type MakerEntryDetails = {
  durationSeconds: Seconds
  idleTimeoutSeconds: Seconds
}

export type ScheduleEntry = {
  index: number
  kind: ScheduleEntryKind
  startedAt?: Date
  finishedAt?: Date
  waitTimeInSeconds: Seconds
  status: {
    value: ScheduleEntryStatus
    pending: boolean
    running: boolean
    awaitingConfirmation: boolean
    completed: boolean
    failed: boolean
    cancelled: boolean
    skipped: boolean
  }
  derivedStatus: {
    terminated: boolean
  }
  transactionId?: TxId
  __raw?: TumblerPhaseResponse // TODO: not optional
} & Partial<TakerEntryDetails> &
  Partial<MakerEntryDetails>

export type ScheduleDerivedStatus = 'waiting_before_next' | 'waiting_for_confirmation'

type ExternalDestination = {
  address: BitcoinAddress
  transactionId?: TxId
}
export interface ScheduleSummary {
  stale: boolean
  status: {
    value: ScheduleStatus
    pending: boolean
    running: boolean
    completed: boolean
    failed: boolean
    cancelled: boolean
  }
  startedAt?: Date
  finishedAt?: Date
  derivedStatus: {
    value: ScheduleDerivedStatus | ScheduleStatus
    terminated: boolean
  }
  totalWaitDurationBetweenPhasesInSeconds: Seconds
  estimatedTotalDurationInSeconds: Seconds
  externalDestinations: ExternalDestination[]
}

export interface ScheduleProgressSummary {
  steps: ScheduleProgressStep[]
}

export interface ScheduleProgressStep {
  widthPercent: number
  completed: boolean
  active: boolean
}

// TODO: refactor to object with summary props
export type Schedule = {
  summary: ScheduleSummary
  progress: {
    steps: ScheduleProgressStep[]
  }
  active?: ScheduleEntry
  entries: ScheduleEntry[]
  // all pending entries
  pending: ScheduleEntry[]
  // all successfully completed entries
  completed: ScheduleEntry[]
}

const FIRST_STEP_WIDTH_PERCENT = 5
const MIN_STEP_WIDTH_PERCENT = 3

const MIN_ESTIMATE_ACTION_RUNTIME_IN_SECONDS: Seconds = 60

const TIME_ESTIMATE_FACTOR: Factor = 1.1
const MEAN_CONFIMRATION_WAIT_TIME_BETWEEN_PHASES_SECONDS: Seconds =
  JM_TUMBLER_MIN_CONFIRMATIONS_BETWEEN_PHASES * MEAN_DURATION_BETWEEN_BLOCKS_SECONDS

export const isPlanTerminated = (plan: TumblerPlanResponse) => {
  return plan.stale === false && plan.status !== 'pending' && plan.status !== 'running'
}

export const toSchedule = (plan: TumblerPlanResponse, jars: Jar[]): Schedule => {
  const planEnded = plan.status !== 'pending' && plan.status !== 'running'
  const entries = plan.phases.map((it) => toScheduleEntry(it, jars, { planEnded }))
  const pending = entries.filter((it) => it.status.pending === true)
  const completed = entries.filter((it) => it.status.completed === true)

  const totalWaitDurationBetweenPhasesInSeconds: Seconds = Math.ceil(
    Math.max(
      1,
      entries.slice(0, Math.max(0, entries.length - 1)).reduce((acc, entry) => {
        return acc + entry.waitTimeInSeconds
      }, 0),
    ),
  )

  const totalEstimatedDurationBetweenPhasesInSeconds: Seconds = Math.ceil(
    Math.max(
      1,
      entries.slice(0, Math.max(0, entries.length - 1)).reduce((acc, entry) => {
        const fixedRuntimeInSeconds = Math.max(
          MIN_ESTIMATE_ACTION_RUNTIME_IN_SECONDS,
          Math.min(entry.durationSeconds ?? 0, entry.idleTimeoutSeconds ?? 0),
        )
        const waitTime = Math.max(entry.waitTimeInSeconds, MEAN_CONFIMRATION_WAIT_TIME_BETWEEN_PHASES_SECONDS)
        const estimatedActionRuntimeInSeconds = fixedRuntimeInSeconds + waitTime
        return acc + estimatedActionRuntimeInSeconds
      }, 0),
    ),
  )

  const estimatedTotalDurationInSeconds: Seconds = Math.ceil(
    TIME_ESTIMATE_FACTOR * totalEstimatedDurationBetweenPhasesInSeconds,
  )

  const externalDestinations: ExternalDestination[] = entries
    .filter((it) => it.externalDestinationAddress !== undefined)
    .map((it) => ({
      address: it.externalDestinationAddress!,
      transactionId: it.transactionId,
    }))

  const status: ScheduleSummary['status'] = {
    value: plan.status,
    pending: plan.status === 'pending',
    running: plan.status === 'running',
    completed: plan.status === 'completed',
    failed: plan.status === 'failed',
    cancelled: plan.status === 'cancelled',
  }

  const active = !status.running ? undefined : entries.find((it) => it.index === plan.current_phase)

  const startedAt = entries.at(0)?.startedAt
  const finishedAt = entries.at(-1)?.finishedAt
  const summary: ScheduleSummary = {
    stale: plan.stale === true,
    status,
    startedAt,
    finishedAt,
    derivedStatus: {
      value: toScheduleDerivedStatus(entries, active) ?? plan.status,
      terminated: isPlanTerminated(plan),
    },
    totalWaitDurationBetweenPhasesInSeconds,
    estimatedTotalDurationInSeconds,
    externalDestinations,
  }

  const progress = toScheduleProgressSummary(entries, active)

  return {
    summary,
    progress,
    active,
    completed,
    pending,
    entries,
  }
}

export const toScheduleEntry = (
  phase: TumblerPhaseResponse,
  jars: Jar[],
  { planEnded = false }: { planEnded?: boolean } = {},
): ScheduleEntry => {
  const status: ScheduleEntry['status'] = {
    value: phase.status,
    pending: phase.status === 'pending',
    completed: phase.status === 'completed',
    running: phase.status === 'running',
    awaitingConfirmation: phase.status === 'awaiting_confirmation',
    failed: phase.status === 'failed',
    cancelled: phase.status === 'cancelled',
    skipped: phase.status === 'skipped',
  }
  let value: ScheduleEntry = {
    index: phase.index,
    kind: phase.kind,
    status,
    derivedStatus: {
      terminated: !status.pending && !status.running && (!status.awaitingConfirmation || planEnded),
    },
    startedAt: parseTimestamp(phase.started_at),
    finishedAt: parseTimestamp(phase.finished_at),
    waitTimeInSeconds: phase.wait_seconds ?? 0,
    transactionId: phase.txid ?? undefined,
    __raw: phase,
  }

  if (phase.kind === 'taker_coinjoin') {
    const internal = phase.destination?.toUpperCase() === 'INTERNAL'
    const details: TakerEntryDetails = {
      jarIndex: phase.mixdepth ?? -1,
      jar: jars.find((it) => it.jarIndex === phase.mixdepth),
      isSweep: phase.amount === 0,
      amountFraction: phase.amount_fraction ?? undefined,
      numberOfRequestedCounterparties: phase.counterparty_count ?? 0,
      ...(internal === true
        ? {
            internal: true,
            externalDestinationAddress: undefined,
          }
        : {
            internal: false,
            externalDestinationAddress: phase.destination!,
          }),
    }
    value = { ...value, ...details }
  }
  if (phase.kind === 'maker_session') {
    const details: MakerEntryDetails = {
      durationSeconds: phase.duration_seconds ?? 0,
      idleTimeoutSeconds: phase.idle_timeout_seconds ?? 0,
    }
    value = { ...value, ...details }
  }
  return value
}

const toScheduleProgressSummary = (
  entries: ScheduleEntry[],
  activeEntry: ScheduleEntry | undefined,
): ScheduleProgressSummary => {
  const orderedEntries = entries.toSorted((a, b) => a.index - b.index)
  const count = orderedEntries.length
  if (count === 0) return { steps: [] }

  // Later segments are weighted by the wait before them. The last phase's
  // own wait is never part of this track, and real weights are not rounded.
  const waits = orderedEntries.slice(0, -1).map((entry) => Math.max(0, entry.waitTimeInSeconds))
  const totalWait = waits.reduce((sum, wait) => sum + wait, 0)
  const remainingWidth = 100 - FIRST_STEP_WIDTH_PERCENT
  // Keep zero-wait steps visible without consuming the entire width budget
  // when there are too many phases to give every step the normal minimum.
  const minimumWidth = count > 1 ? Math.min(MIN_STEP_WIDTH_PERCENT, remainingWidth / (2 * (count - 1))) : 0
  const weightedWidth = remainingWidth - minimumWidth * (count - 1)

  return {
    steps: orderedEntries.map((entry, index) => ({
      widthPercent:
        totalWait === 0
          ? 100 / count
          : index === 0
            ? FIRST_STEP_WIDTH_PERCENT
            : minimumWidth + (waits[index - 1] / totalWait) * weightedWidth,
      completed: entry.status.completed === true,
      active: entry === activeEntry,
    })),
  }
}

const toScheduleDerivedStatus = (
  entries: ScheduleEntry[],
  activeEntry: ScheduleEntry | undefined,
): ScheduleDerivedStatus | undefined => {
  // Infer the user-facing phase from the currently active entry and the previous wait slot.
  if (activeEntry?.transactionId !== undefined) {
    return 'waiting_for_confirmation'
  }

  const previousEntry = activeEntry && entries.find((it) => it.index === activeEntry.index - 1)
  if (previousEntry?.status.completed === true && activeEntry?.startedAt === undefined) {
    return 'waiting_before_next'
  }

  return undefined
}

const SECONDS_PER_MINUTE = 60
const SECONDS_PER_HOUR = 60 * SECONDS_PER_MINUTE
const SECONDS_PER_DAY = 24 * SECONDS_PER_HOUR

// TODO: move to utils and use Intl.DurationFormat (es2025) if available
export const formatDuration = (seconds: number, t: TFunction): string => {
  const roundedSeconds = Math.max(0, Math.ceil(seconds))

  // Show at most the two largest non-zero units, so long waits stay readable:
  // seconds are dropped from an hour upwards, minutes from a day upwards.
  if (roundedSeconds >= SECONDS_PER_DAY) {
    const days = Math.floor(roundedSeconds / SECONDS_PER_DAY)
    const hours = Math.floor((roundedSeconds % SECONDS_PER_DAY) / SECONDS_PER_HOUR)

    if (hours === 0) {
      return t('global.duration_days', { days: days.toLocaleString() })
    }
    return t('global.duration_days_hours', {
      days: days.toLocaleString(),
      hours: hours.toLocaleString(),
    })
  }

  if (roundedSeconds >= SECONDS_PER_HOUR) {
    const hours = Math.floor(roundedSeconds / SECONDS_PER_HOUR)
    const minutes = Math.floor((roundedSeconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE)

    if (minutes === 0) {
      return t('global.duration_hours', { hours: hours.toLocaleString() })
    }
    return t('global.duration_hours_minutes', {
      hours: hours.toLocaleString(),
      minutes: minutes.toLocaleString(),
    })
  }

  const minutes = Math.floor(roundedSeconds / SECONDS_PER_MINUTE)
  const remainingSeconds = roundedSeconds % SECONDS_PER_MINUTE

  if (minutes === 0) {
    return t('global.duration_seconds', { seconds: remainingSeconds.toLocaleString() })
  }
  if (remainingSeconds === 0) {
    return t('global.duration_minutes', { minutes: minutes.toLocaleString() })
  }
  return t('global.duration_minutes_seconds', {
    minutes: minutes.toLocaleString(),
    seconds: remainingSeconds.toLocaleString(),
  })
}
