import { useEffect, useMemo } from 'react'
import type { SessionResponse } from '@joinmarket-webui/joinmarket-api-ts/jm'
import { useMutationState, useQuery } from '@tanstack/react-query'
import * as JAM from '@/constants/jam'
import type { RescanInfo } from '@/context/JamSessionInfoContext'
import { useApiClient } from '@/hooks/useApiClient'
import { useIsWithin } from '@/hooks/useIsWithin'
import { rescanStatusQueryOptions, START_RESCAN_MUTATION_KEY } from '@/hooks/useRescan'
import { factorToPercentage, type WalletFileName } from '@/lib/utils'

// only `JamSessionInfoContextProvider` may call this: every caller would start its own polling and effects
export const useRescanInfo = ({
  walletFileName: activeWalletFileName,
  jmSession,
  refetchSession: refetchSessionData,
}: {
  walletFileName: WalletFileName | undefined
  jmSession: SessionResponse | undefined
  refetchSession: () => Promise<unknown>
}): RescanInfo => {
  const client = useApiClient()

  const { data: rescanStatus, refetch: refetchRescanStatus } = useQuery({
    ...rescanStatusQueryOptions({ client, walletFileName: activeWalletFileName ?? ('' as WalletFileName) }),
    enabled: !!activeWalletFileName,
  })

  // both report the same backend state, but are fetched at different times
  const rescanStatusesDisagree =
    jmSession !== undefined && rescanStatus !== undefined && (jmSession.rescanning === true) !== rescanStatus.rescanning

  useEffect(
    function refetchRescanStatusesOnDisagreement() {
      // e.g. the session reports a rescan started elsewhere, or still reports a rescan that has finished
      if (!rescanStatusesDisagree) return
      refetchSessionData().catch(() => {
        // empty on purpose
      })
      refetchRescanStatus().catch(() => {
        // empty on purpose
      })
    },
    [rescanStatusesDisagree, refetchSessionData, refetchRescanStatus],
  )

  const lastRescanStartedAt = useMutationState({
    filters: { mutationKey: START_RESCAN_MUTATION_KEY, status: 'success' },
    select: (mutation) => mutation.state.submittedAt,
  }).at(-1)
  const rescanStartedRecently = useIsWithin(lastRescanStartedAt, JAM.JAM_RESCAN_MIN_DISPLAY_DURATION)

  const rescanInfo = useMemo<RescanInfo>(() => {
    // the session only fills in until the rescan status is known
    const isRescanning = rescanStatus?.rescanning ?? jmSession?.rescanning === true
    const progress = rescanStatus?.rescanning === true ? (rescanStatus.progress ?? undefined) : undefined
    return {
      rescanning: isRescanning || rescanStartedRecently,
      progress,
      progressInPercentage: progress === undefined ? undefined : factorToPercentage(progress).toFixed(1),
    }
  }, [rescanStatus, jmSession?.rescanning, rescanStartedRecently])

  return rescanInfo
}
