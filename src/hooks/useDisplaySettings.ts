import { useCallback } from 'react'
import { useJamSettingsStore } from '@/store/jamSettingsStore'

export function useDisplaySettings() {
  const { currencyUnit, privateMode, addressChunking } = useJamSettingsStore((store) => store.state)
  const update = useJamSettingsStore((store) => store.update)

  const toggleCurrencyUnit = useCallback(
    () => update({ currencyUnit: currencyUnit === 'sats' ? 'btc' : 'sats' }),
    [currencyUnit, update],
  )
  const togglePrivacyMode = useCallback(() => update({ privateMode: !privateMode }), [privateMode, update])
  const toggleAddressChunking = useCallback(
    () => update({ addressChunking: !addressChunking }),
    [addressChunking, update],
  )

  const toggleDisplayMode = useCallback(() => {
    if (privateMode) {
      update({
        privateMode: false,
        currencyUnit: 'sats',
      })
    } else if (currencyUnit === 'sats') {
      update({
        privateMode: false,
        currencyUnit: 'btc',
      })
    } else {
      update({
        privateMode: true,
      })
    }
  }, [privateMode, currencyUnit, update])

  return {
    currency: currencyUnit,
    isPrivate: privateMode,
    addressChunkingEnabled: addressChunking,
    toggleCurrencyUnit,
    togglePrivacyMode,
    toggleDisplayMode,
    toggleAddressChunking,
  }
}
