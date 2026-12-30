import { createStore, useStore } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { isDevMode } from '@/constants/debugFeatures'
import type { Currency } from '@/types/global'

type PreviewFeatures = {
  'tx-history'?: boolean
  // add more entries on demand
  // 'myCoolNewFeature'?: boolean
}

type ExpertFeatures = {
  'custom-earn-fee-values'?: boolean
  // add more entries on demand
  // 'myCoolNewExportFeature'?: boolean
}

export type JamSettings = {
  developerMode: boolean
  previewFeatures: PreviewFeatures | undefined
  expertFeatures: ExpertFeatures | undefined
  privateMode: boolean
  addressChunking: boolean
  currencyUnit: Currency
  cheatsheetForceOpenAt?: number
}

export interface JamSettingsStoreState {
  state: JamSettings
  update: (val: Partial<JamSettings>) => void
  clear: () => void
}

const initial: JamSettings = {
  developerMode: isDevMode(),
  previewFeatures: isDevMode() ? {} : undefined,
  expertFeatures: isDevMode() ? {} : undefined,
  privateMode: false,
  addressChunking: true,
  currencyUnit: 'sats',
  cheatsheetForceOpenAt: undefined,
}

export const jamSettingsStore = createStore<JamSettingsStoreState>()(
  persist(
    (set) => ({
      state: initial,
      update: (val) => set((state) => ({ state: { ...state.state, ...val } })),
      clear: () => set({ state: initial }),
    }),
    {
      name: 'jam-settings-store',
      storage: createJSONStorage(() => localStorage),
    },
  ),
)

// the selector must return a primitive or an existing reference (a new object or array on every call loops endlessly)
export const useJamSettingsStore = <T>(selector: (store: JamSettingsStoreState) => T): T =>
  useStore(jamSettingsStore, selector)

export const useDeveloperMode = () => {
  const isDeveloperMode = useJamSettingsStore((store) => store.state.developerMode)
  return { enabled: isDeveloperMode }
}

export const usePreviewFeatures = () => {
  return useJamSettingsStore((store) => store.state.previewFeatures)
}

export const usePreviewFeatureEnabled = (name: keyof PreviewFeatures) => {
  return useJamSettingsStore((store) => store.state.previewFeatures?.[name])
}

export const useExpertFeatures = () => {
  return useJamSettingsStore((store) => store.state.expertFeatures)
}

export const useExpertFeatureEnabled = (name: keyof ExpertFeatures) => {
  return useJamSettingsStore((store) => store.state.expertFeatures?.[name])
}
