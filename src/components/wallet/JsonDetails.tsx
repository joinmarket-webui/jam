import { useJamDisplayContext } from '@/context/JamDisplayContext'

interface JsonDetailsProps<T extends object> {
  value: T
  /** fields that are replaced with a placeholder when balances are hidden */
  amountKeys: readonly (keyof T & string)[]
}

export const JsonDetails = <T extends object>({ value, amountKeys }: JsonDetailsProps<T>) => {
  const { isPrivate, hiddenAmountPlaceholder } = useJamDisplayContext()
  const hiddenKeys = new Set<string>(isPrivate ? amountKeys : [])

  return (
    <pre>
      {JSON.stringify(
        value,
        (key, it: unknown) => (hiddenKeys.has(key) && typeof it === 'number' ? hiddenAmountPlaceholder : it),
        2,
      )}
    </pre>
  )
}
