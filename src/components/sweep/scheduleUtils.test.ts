import type { TumblerPlanResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { describe, expect, it } from 'vitest'
import { formatDuration, toSchedule } from './scheduleUtils'

const awaitingConfirmationPlan = (planStatus: string): TumblerPlanResponse => ({
  plan_id: 'any',
  wallet_name: 'wallet.jmdat',
  status: planStatus,
  destinations: ['bcrt1q6rz28mcfaxtmd6v789l9rrlrusdprr9pz3cppk'],
  current_phase: 0,
  phases: [
    {
      kind: 'taker_coinjoin',
      index: 0,
      status: 'awaiting_confirmation',
      wait_seconds: 20.8818214051562,
      started_at: '2009-01-03T10:35:52.775747+00:00',
      finished_at: null,
      error: null,
      mixdepth: 0,
      amount: 0,
      amount_fraction: null,
      counterparty_count: 42,
      destination: 'INTERNAL',
      txid: '8'.repeat(64),
      duration_seconds: null,
      target_cj_count: null,
      idle_timeout_seconds: null,
      cj_served: null,
      attempt_count: 1,
    },
  ],
  created_at: '2009-01-03T10:35:51.466560+00:00',
  updated_at: '2009-01-03T10:35:52.775780+00:00',
  error: null,
  stale: false,
})

describe('scheduleUtils', () => {
  describe('estimated total duration', () => {
    type Phase = TumblerPlanResponse['phases'][number]

    const phase = (index: number, overrides: Partial<Phase> = {}): Phase => ({
      kind: 'taker_coinjoin',
      index,
      status: 'pending',
      wait_seconds: 0,
      started_at: null,
      finished_at: null,
      error: null,
      mixdepth: 0,
      amount: 0,
      amount_fraction: null,
      counterparty_count: 2,
      destination: 'INTERNAL',
      txid: null,
      duration_seconds: null,
      target_cj_count: null,
      idle_timeout_seconds: null,
      cj_served: null,
      attempt_count: 0,
      ...overrides,
    })

    const estimate = (...phases: Phase[]): number =>
      toSchedule(
        {
          plan_id: 'estimate-test',
          wallet_name: 'wallet.jmdat',
          status: 'pending',
          destinations: [],
          current_phase: 0,
          phases,
          created_at: '2009-01-03T10:35:51.466560+00:00',
          updated_at: '2009-01-03T10:35:51.466560+00:00',
          error: null,
          stale: false,
        },
        [],
      ).summary.estimatedTotalDurationInSeconds

    it('counts a single taker phase without a trailing delay or confirmation gate', () => {
      expect(estimate(phase(0, { wait_seconds: 3600 }))).toBe(66)
    })

    it('counts a timed maker session without treating a missing idle timeout as zero', () => {
      expect(estimate(phase(0, { kind: 'maker_session', duration_seconds: 3600 }))).toBe(3960)
    })

    it('uses the midpoint of the idle and hard bounds, capped by the hard bound', () => {
      expect(estimate(phase(0, { kind: 'maker_session', duration_seconds: 3600, idle_timeout_seconds: 1200 }))).toBe(
        2640,
      )
      expect(estimate(phase(0, { kind: 'maker_session', duration_seconds: 60, idle_timeout_seconds: 1200 }))).toBe(66)
    })

    it('adds the taker confirmation gate and scheduled delays separately, never for the terminal wait', () => {
      expect(
        estimate(
          phase(0, { wait_seconds: 120 }),
          phase(1, { kind: 'maker_session', duration_seconds: 600, wait_seconds: 180 }),
          phase(2, { wait_seconds: 3600 }),
        ),
      ).toBe(5082)
    })
  })

  it('creates schedule from tumbler plan', () => {
    const response: TumblerPlanResponse = {
      plan_id: 'any',
      wallet_name: 'wallet.jmdat',
      status: 'running',
      destinations: ['external-address'],
      current_phase: 0,
      phases: [
        {
          kind: 'taker_coinjoin',
          index: 0,
          status: 'running',
          wait_seconds: 20.8818214051562,
          started_at: '2009-01-03T10:35:52.775747+00:00',
          finished_at: null,
          error: null,
          mixdepth: 0,
          amount: 0,
          amount_fraction: null,
          counterparty_count: 21,
          destination: 'INTERNAL',
          txid: null,
          duration_seconds: null,
          target_cj_count: null,
          idle_timeout_seconds: null,
          cj_served: null,
          attempt_count: 0,
        },
        {
          kind: 'maker_session',
          index: 1,
          status: 'pending',
          wait_seconds: 3.005975326668475,
          started_at: null,
          finished_at: null,
          error: null,
          mixdepth: null,
          amount: null,
          amount_fraction: null,
          counterparty_count: null,
          destination: null,
          txid: null,
          duration_seconds: 43200,
          target_cj_count: null,
          idle_timeout_seconds: 60,
          cj_served: 0,
          attempt_count: 0,
        },
        {
          kind: 'taker_coinjoin',
          index: 2,
          status: 'pending',
          wait_seconds: 2.14866055202069,
          started_at: null,
          finished_at: null,
          error: null,
          mixdepth: 1,
          amount: null,
          amount_fraction: 0.3907,
          counterparty_count: 1,
          destination: 'INTERNAL',
          txid: null,
          duration_seconds: null,
          target_cj_count: null,
          idle_timeout_seconds: null,
          cj_served: null,
          attempt_count: 0,
        },
        {
          kind: 'taker_coinjoin',
          index: 3,
          status: 'pending',
          wait_seconds: 0.676048133059885,
          started_at: null,
          finished_at: null,
          error: null,
          mixdepth: 1,
          amount: 0,
          amount_fraction: null,
          counterparty_count: 1,
          destination: 'INTERNAL',
          txid: null,
          duration_seconds: null,
          target_cj_count: null,
          idle_timeout_seconds: null,
          cj_served: null,
          attempt_count: 0,
        },
        {
          kind: 'maker_session',
          index: 4,
          status: 'pending',
          wait_seconds: 1.5946546346591093,
          started_at: null,
          finished_at: null,
          error: null,
          mixdepth: null,
          amount: null,
          amount_fraction: null,
          counterparty_count: null,
          destination: null,
          txid: null,
          duration_seconds: 43200,
          target_cj_count: null,
          idle_timeout_seconds: 60,
          cj_served: 0,
          attempt_count: 0,
        },
        {
          kind: 'taker_coinjoin',
          index: 5,
          status: 'pending',
          wait_seconds: 2.9896632224179864,
          started_at: null,
          finished_at: null,
          error: null,
          mixdepth: 2,
          amount: null,
          amount_fraction: 0.4218,
          counterparty_count: 1,
          destination: 'INTERNAL',
          txid: null,
          duration_seconds: null,
          target_cj_count: null,
          idle_timeout_seconds: null,
          cj_served: null,
          attempt_count: 0,
        },
        {
          kind: 'taker_coinjoin',
          index: 6,
          status: 'pending',
          wait_seconds: 40.54038187838071,
          started_at: null,
          finished_at: null,
          error: null,
          mixdepth: 2,
          amount: 0,
          amount_fraction: null,
          counterparty_count: 1,
          destination: 'INTERNAL',
          txid: null,
          duration_seconds: null,
          target_cj_count: null,
          idle_timeout_seconds: null,
          cj_served: null,
          attempt_count: 0,
        },
        {
          kind: 'maker_session',
          index: 7,
          status: 'pending',
          wait_seconds: 6.403509345560395,
          started_at: null,
          finished_at: null,
          error: null,
          mixdepth: null,
          amount: null,
          amount_fraction: null,
          counterparty_count: null,
          destination: null,
          txid: null,
          duration_seconds: 43200,
          target_cj_count: null,
          idle_timeout_seconds: 60,
          cj_served: 0,
          attempt_count: 0,
        },
        {
          kind: 'taker_coinjoin',
          index: 8,
          status: 'pending',
          wait_seconds: 26.647805903403334,
          started_at: null,
          finished_at: null,
          error: null,
          mixdepth: 3,
          amount: null,
          amount_fraction: 0.5576,
          counterparty_count: 1,
          destination: 'INTERNAL',
          txid: null,
          duration_seconds: null,
          target_cj_count: null,
          idle_timeout_seconds: null,
          cj_served: null,
          attempt_count: 0,
        },
        {
          kind: 'taker_coinjoin',
          index: 9,
          status: 'pending',
          wait_seconds: 2.4477304838778844,
          started_at: null,
          finished_at: null,
          error: null,
          mixdepth: 3,
          amount: 0,
          amount_fraction: null,
          counterparty_count: 1,
          destination: 'INTERNAL',
          txid: null,
          duration_seconds: null,
          target_cj_count: null,
          idle_timeout_seconds: null,
          cj_served: null,
          attempt_count: 0,
        },
        {
          kind: 'maker_session',
          index: 10,
          status: 'pending',
          wait_seconds: 10.08820707258785,
          started_at: null,
          finished_at: null,
          error: null,
          mixdepth: null,
          amount: null,
          amount_fraction: null,
          counterparty_count: null,
          destination: null,
          txid: null,
          duration_seconds: 43200,
          target_cj_count: null,
          idle_timeout_seconds: 60,
          cj_served: 0,
          attempt_count: 0,
        },
        {
          kind: 'taker_coinjoin',
          index: 11,
          status: 'pending',
          wait_seconds: 8.619765466535256,
          started_at: null,
          finished_at: null,
          error: null,
          mixdepth: 4,
          amount: null,
          amount_fraction: 0.5066,
          counterparty_count: 1,
          destination: 'INTERNAL',
          txid: null,
          duration_seconds: null,
          target_cj_count: null,
          idle_timeout_seconds: null,
          cj_served: null,
          attempt_count: 0,
        },
        {
          kind: 'taker_coinjoin',
          index: 12,
          status: 'pending',
          wait_seconds: 0,
          started_at: null,
          finished_at: null,
          error: null,
          mixdepth: 4,
          amount: 0,
          amount_fraction: null,
          counterparty_count: 1,
          destination: 'different-external-address',
          txid: null,
          duration_seconds: null,
          target_cj_count: null,
          idle_timeout_seconds: null,
          cj_served: null,
          attempt_count: 0,
        },
      ],
      created_at: '2009-01-03T10:35:51.466560+00:00',
      updated_at: '2009-01-03T10:35:52.775780+00:00',
      error: null,
      stale: false,
    }

    const schedule = toSchedule(response, [])

    expect(schedule.completed.length).toBe(0)
    expect(schedule.entries.length).toBe(13)

    expect(schedule.active?.index).toBe(0)
    expect(schedule.active?.transactionId).toBeUndefined()
    expect(schedule.active?.internal).toBe(true)
    expect(schedule.active?.isSweep).toBe(true)
    expect(schedule.active?.jarIndex).toBe(0)
    expect(schedule.active?.numberOfRequestedCounterparties).toBe(21)
    expect(schedule.active?.status).toEqual({
      value: 'running',
      pending: false,
      running: true,
      awaitingConfirmation: false,
      completed: false,
      failed: false,
      cancelled: false,
      skipped: false,
    })

    expect(schedule.summary.externalDestinations).toEqual([
      {
        address: 'different-external-address',
      },
    ])

    expect(schedule.summary.status).toEqual({
      value: 'running',
      pending: false,
      running: true,
      completed: false,
      failed: false,
      cancelled: false,
    })
    expect(schedule.summary.stale).toBe(false)
    expect(toSchedule({ ...response, stale: true }, []).summary.stale).toBe(true)
    expect(toSchedule({ ...response, stale: undefined }, []).summary.stale).toBe(false)
  })

  it('derives current state while waiting for transaction confirmation', () => {
    const response: TumblerPlanResponse = {
      plan_id: 'any',
      wallet_name: 'wallet.jmdat',
      status: 'running',
      destinations: ['bcrt1q6rz28mcfaxtmd6v789l9rrlrusdprr9pz3cppk'],
      current_phase: 0,
      phases: [
        {
          kind: 'taker_coinjoin',
          index: 0,
          status: 'completed',
          wait_seconds: 20.8818214051562,
          started_at: '2009-01-03T10:35:52.775747+00:00',
          finished_at: null,
          error: null,
          mixdepth: 0,
          amount: 0,
          amount_fraction: null,
          counterparty_count: 42,
          destination: 'INTERNAL',
          txid: '8'.repeat(64),
          duration_seconds: null,
          target_cj_count: null,
          idle_timeout_seconds: null,
          cj_served: null,
          attempt_count: 0,
        },
      ],
      created_at: '2009-01-03T10:35:51.466560+00:00',
      updated_at: '2009-01-03T10:35:52.775780+00:00',
      error: null,
      stale: false,
    }

    const schedule = toSchedule(response, [])
    expect(schedule.completed.length).toBe(1)

    expect(schedule.active?.index).toBe(0)
    expect(schedule.active?.transactionId).toBe('8'.repeat(64))
    expect(schedule.active?.internal).toBe(true)
    expect(schedule.active?.isSweep).toBe(true)
    expect(schedule.active?.jarIndex).toBe(0)
    expect(schedule.active?.numberOfRequestedCounterparties).toBe(42)
    expect(schedule.active?.status).toEqual({
      value: 'completed',
      pending: false,
      running: false,
      awaitingConfirmation: false,
      completed: true,
      failed: false,
      cancelled: false,
      skipped: false,
    })

    expect(schedule.summary.derivedStatus).toEqual({
      value: 'waiting_for_confirmation',
      terminated: false,
    })
    expect(schedule.summary.status).toEqual({
      value: 'running',
      pending: false,
      running: true,
      completed: false,
      failed: false,
      cancelled: false,
    })
  })

  describe('phase awaiting confirmation', () => {
    it('keeps the phase active and not terminated while the plan is running', () => {
      const schedule = toSchedule(awaitingConfirmationPlan('running'), [])

      expect(schedule.active?.index).toBe(0)
      expect(schedule.active?.status).toEqual({
        value: 'awaiting_confirmation',
        pending: false,
        running: false,
        awaitingConfirmation: true,
        completed: false,
        failed: false,
        cancelled: false,
        skipped: false,
      })
      expect(schedule.active?.derivedStatus.terminated).toBe(false)
      expect(schedule.summary.derivedStatus).toEqual({
        value: 'waiting_for_confirmation',
        terminated: false,
      })
    })

    it.each(['cancelled', 'failed'])('marks the phase as terminated when the plan is %s', (planStatus) => {
      const schedule = toSchedule(awaitingConfirmationPlan(planStatus), [])

      expect(schedule.active).toBeUndefined()
      expect(schedule.entries[0].status.awaitingConfirmation).toBe(true)
      expect(schedule.entries[0].derivedStatus.terminated).toBe(true)
      expect(schedule.entries[0].transactionId).toBe('8'.repeat(64))
    })

    it('keeps the phase not terminated when the plan can be resumed', () => {
      const schedule = toSchedule({ ...awaitingConfirmationPlan('pending'), stale: true }, [])

      expect(schedule.entries[0].status.awaitingConfirmation).toBe(true)
      expect(schedule.entries[0].derivedStatus.terminated).toBe(false)
    })
  })

  it('derives current state while waiting before the next transaction', () => {
    const response: TumblerPlanResponse = {
      plan_id: 'any',
      wallet_name: 'wallet.jmdat',
      status: 'running',
      destinations: ['bcrt1q6rz28mcfaxtmd6v789l9rrlrusdprr9pz3cppk'],
      current_phase: 1,
      phases: [
        {
          kind: 'taker_coinjoin',
          index: 0,
          status: 'completed',
          wait_seconds: 20.8818214051562,
          started_at: '2009-01-03T10:35:52.775747+00:00',
          finished_at: '2009-01-03T10:36:17.645587+00:00',
          error: null,
          mixdepth: 0,
          amount: 0,
          amount_fraction: null,
          counterparty_count: 1,
          destination: 'INTERNAL',
          txid: null,
          duration_seconds: null,
          target_cj_count: null,
          idle_timeout_seconds: null,
          cj_served: null,
          attempt_count: 0,
        },
        {
          kind: 'maker_session',
          index: 1,
          status: 'pending',
          wait_seconds: 3.005975326668475,
          started_at: null,
          finished_at: null,
          error: null,
          mixdepth: null,
          amount: null,
          amount_fraction: null,
          counterparty_count: null,
          destination: null,
          txid: null,
          duration_seconds: 42,
          target_cj_count: null,
          idle_timeout_seconds: 60,
          cj_served: 0,
          attempt_count: 0,
        },
      ],
      created_at: '2009-01-03T10:35:51.466560+00:00',
      updated_at: '2009-01-03T10:35:52.775780+00:00',
      error: null,
      stale: false,
    }

    const schedule = toSchedule(response, [])

    expect(schedule.completed.length).toBe(1)
    expect(schedule.summary.derivedStatus).toEqual({
      value: 'waiting_before_next',
      terminated: false,
    })
    expect(schedule.active?.index).toBe(1)
    expect(schedule.active?.durationSeconds).toBe(42)
  })

  it('derives completed state', () => {
    const response: TumblerPlanResponse = {
      plan_id: 'any',
      wallet_name: 'wallet.jmdat',
      status: 'completed',
      destinations: ['final-destination'],
      current_phase: 4,
      phases: [
        {
          kind: 'taker_coinjoin',
          index: 0,
          status: 'completed',
          wait_seconds: 33.060614864497204,
          started_at: '2009-01-03T10:37:22.070815+00:00',
          finished_at: '2009-01-03T10:38:23.012313+00:00',
          error: null,
          mixdepth: 2,
          amount: 0,
          amount_fraction: null,
          counterparty_count: 1,
          destination: 'INTERNAL',
          txid: '0c75c7593508f7a3535be252e06ac4274caaab3a26e44d170938a40c2057ba31',
          duration_seconds: null,
          target_cj_count: null,
          idle_timeout_seconds: null,
          cj_served: null,
          attempt_count: 0,
        },
        {
          kind: 'taker_coinjoin',
          index: 1,
          status: 'completed',
          wait_seconds: 9.086152239558118,
          started_at: '2009-01-03T10:45:56.185757+00:00',
          finished_at: '2009-01-03T10:46:56.547960+00:00',
          error: null,
          mixdepth: 0,
          amount: 0,
          amount_fraction: null,
          counterparty_count: 1,
          destination: 'INTERNAL',
          txid: '91b49b8a01a68ffb1638ee52579b83bab29ac3035efc20c4eb90133355c072f4',
          duration_seconds: null,
          target_cj_count: null,
          idle_timeout_seconds: null,
          cj_served: null,
          attempt_count: 0,
        },
        {
          kind: 'taker_coinjoin',
          index: 2,
          status: 'completed',
          wait_seconds: 7.629039450908496,
          started_at: '2009-01-03T10:47:35.670512+00:00',
          finished_at: '2009-01-03T10:48:33.074154+00:00',
          error: null,
          mixdepth: 1,
          amount: null,
          amount_fraction: 0.5535,
          counterparty_count: 1,
          destination: 'INTERNAL',
          txid: '556bafc2f01c363b5b40f0920a983d509860abc809562577c3cf45394ef705ca',
          duration_seconds: null,
          target_cj_count: null,
          idle_timeout_seconds: null,
          cj_served: null,
          attempt_count: 0,
        },
        {
          kind: 'taker_coinjoin',
          index: 9,
          status: 'completed',
          wait_seconds: 0,
          started_at: '2009-01-03T11:13:31.800857+00:00',
          finished_at: '2009-01-03T11:14:35.691720+00:00',
          error: null,
          mixdepth: 4,
          amount: 0,
          amount_fraction: null,
          counterparty_count: 1,
          destination: 'final-destination',
          txid: '1f95d0ff8b43645777b60bc23544b955be7e4d8984bb66856747f1fe5674df00',
          duration_seconds: null,
          target_cj_count: null,
          idle_timeout_seconds: null,
          cj_served: null,
          attempt_count: 0,
        },
      ],
      created_at: '2009-01-03T10:37:19.808342+00:00',
      updated_at: '2009-01-03T11:14:35.709755+00:00',
      error: null,
      stale: false,
    }

    const schedule = toSchedule(response, [])

    expect(schedule.completed.length).toBe(4)
    expect(schedule.summary.derivedStatus).toEqual({
      value: 'completed',
      terminated: true,
    })
    expect(schedule.active).toBeUndefined()

    expect(schedule.summary.externalDestinations).toEqual([
      {
        address: 'final-destination',
        transactionId: '1f95d0ff8b43645777b60bc23544b955be7e4d8984bb66856747f1fe5674df00',
      },
    ])
  })
})

describe('formatDuration', () => {
  // Minimal stand-in for i18next: renders the key with its interpolated values,
  // so each assertion shows both which key was picked and what was passed to it.
  // Keys are sorted so the assertions stay focused on which translation key was
  // selected and with what values -- i18next treats option key order as
  // irrelevant, so reordering the object literal must not break these tests.
  const t = ((key: string, values: Record<string, string> = {}) =>
    `${key}(${Object.entries(values)
      .toSorted(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join(',')})`) as unknown as Parameters<typeof formatDuration>[1]

  it('renders seconds below a minute', () => {
    expect(formatDuration(0, t)).toBe('global.duration_seconds(seconds=0)')
    expect(formatDuration(45, t)).toBe('global.duration_seconds(seconds=45)')
  })

  it('clamps negative input to zero', () => {
    expect(formatDuration(-10, t)).toBe('global.duration_seconds(seconds=0)')
  })

  it('rounds fractional seconds up', () => {
    expect(formatDuration(20.88, t)).toBe('global.duration_seconds(seconds=21)')
  })

  it('renders minutes, dropping seconds when they are zero', () => {
    expect(formatDuration(60, t)).toBe('global.duration_minutes(minutes=1)')
    expect(formatDuration(125, t)).toBe('global.duration_minutes_seconds(minutes=2,seconds=5)')
  })

  it('drops seconds from an hour upwards', () => {
    expect(formatDuration(3600, t)).toBe('global.duration_hours(hours=1)')
    // 2h 30m 15s -> the trailing 15s is not shown
    expect(formatDuration(9015, t)).toBe('global.duration_hours_minutes(hours=2,minutes=30)')
  })

  it('drops minutes from a day upwards', () => {
    expect(formatDuration(86400, t)).toBe('global.duration_days(days=1)')
    expect(formatDuration(90000, t)).toBe('global.duration_days_hours(days=1,hours=1)')
  })

  it('renders the long wait from the issue as days instead of thousands of minutes', () => {
    // 9,119m 3s -- previously rendered as "9,119m 3s"
    const seconds = 9119 * 60 + 3
    expect(formatDuration(seconds, t)).toBe('global.duration_days_hours(days=6,hours=7)')
  })
})
