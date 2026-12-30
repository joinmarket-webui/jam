import { sha256 } from '@noble/hashes/sha2.js'
import { concatBytes, hexToBytes } from '@noble/hashes/utils.js'
import { getAddressInfo, type Network } from 'bitcoin-address-validation'
import {
  type AccountBranch,
  type AccountMeta,
  type AccountSummary,
  type AddressMeta,
  type AddressSummary,
  type FidelityBondSummary,
  type Jar,
} from '@/context/JamWalletInfoContext'
import type { WalletInfoApiObject } from '@/hooks/useQueryDisplayWallet'
import type { Utxo } from '@/hooks/useQueryUtxos'
import type { JarIndex } from '@/types/global'
import { BALANCE_SUMMARY_EMPTY, toBalanceSummary } from './balanceSummary'
import * as fb from './fidelityBondUtils'

export const toAccountSummary = (walletInfo: WalletInfoApiObject): AccountSummary => {
  return (walletInfo.accounts ?? []).reduce((acc, __raw) => {
    if (__raw.account === undefined) {
      return acc
    }
    const branches = (__raw.branches || [])
      .filter((it) => it.branch !== undefined)
      .map((it) => {
        const [type, derivation] = it.branch.split('\t', 2)
        return {
          type,
          derivation,
          __raw: it,
        } as AccountBranch
      })

    const meta: AccountMeta = {
      jarIndex: Number.parseInt(__raw.account, 10),
      branches,
      __raw,
    }
    acc[meta.jarIndex] = meta
    return acc
  }, {} as AccountSummary)
}

export const toAddressSummary = (accountSummary: AccountSummary): AddressSummary => {
  return Object.values(accountSummary)
    .flatMap(
      (it) =>
        it.__raw.branches
          ?.flatMap((branch) => branch.entries || [])
          .flatMap((entry) => ({
            account: it,
            entry,
          })) || [],
    )
    .reduce((acc, { account, entry }) => {
      if (!entry.address || !entry.status) {
        return acc
      }

      const info = getAddressInfo(entry.address)

      const meta: AddressMeta = {
        jarIndex: account.jarIndex,
        address: entry.address,
        used: entry.status !== 'new' && entry.status !== 'reserved',
        status: entry.status,
        info: {
          bech32: info.bech32,
          network: info.network,
          type: info.type,
        },
        __raw: entry,
      }
      acc[meta.address] = meta
      return acc
    }, {} as AddressSummary)
}

export const toFidelityBondSummary = (utxos: Utxo[]): FidelityBondSummary => {
  const fbOutputs = utxos
    .filter((utxo) => fb.utxo.isFidelityBond(utxo))
    .toSorted((a, b) => {
      const aLocked = fb.utxo.isLocked(a)
      const bLocked = fb.utxo.isLocked(b)

      if (aLocked && bLocked) {
        return b.value - a.value
      }
      return aLocked ? -1 : 1
    })
  const numberOfUnfrozenFbOutputs = fbOutputs.filter((it) => it.frozen !== true).length

  return {
    fbOutputs,
    numberOfUnfrozenFbOutputs,
  }
}

type ByJarIndex<T> = {
  [key: JarIndex]: T
}
type UtxosByJarIndex = ByJarIndex<Utxo[]>
type JarTemplateByJarIndex = ByJarIndex<JarTemplate>

const EMPTY_UTXOS: Utxo[] = []

type JarTemplate = Pick<Jar, 'jarIndex' | 'name' | 'color'>
const jarTemplates: JarTemplate[] = [
  { jarIndex: 0, name: 'Apricot', color: '#e2b86a' },
  { jarIndex: 1, name: 'Blueberry', color: '#3b5ba9' },
  { jarIndex: 2, name: 'Cherry', color: '#c94f7c' },
  { jarIndex: 3, name: 'Date', color: '#a67c52' },
  { jarIndex: 4, name: 'Elderberry', color: '#7c3fa6' },
]

const jarTemplatesByJarIndex = jarTemplates.reduce((acc, jar) => {
  acc[jar.jarIndex] = jar
  return acc
}, {} as JarTemplateByJarIndex)

export const toJars = (utxos: Utxo[]): Jar[] => {
  const utxosByJarIndex = utxos.reduce((acc, utxo) => {
    const key: JarIndex = utxo.mixdepth
    acc[key] ||= []
    acc[key].push(utxo)
    return acc
  }, {} as UtxosByJarIndex)

  const jars: Jar[] = []
  for (const [jarIndexString, utxos] of Object.entries(utxosByJarIndex)) {
    const jarIndex = Number.parseInt(jarIndexString, 10)
    const balanceSummary = toBalanceSummary(utxos)

    const jarTemplate: JarTemplate | undefined = jarTemplatesByJarIndex[jarIndex]
    if (jarTemplate) {
      jars.push({
        ...jarTemplate,
        balanceSummary,
        utxos,
      })
    } else {
      jars.push({
        jarIndex,
        name: `Jar #${jarIndexString}`,
        color: '#808080',
        balanceSummary,
        utxos,
      })
    }
  }

  for (const jarTemplate of Object.values(jarTemplatesByJarIndex)) {
    const jarPresent = jars.some((it) => it.jarIndex === jarTemplate.jarIndex)
    if (!jarPresent) {
      jars.push({
        ...jarTemplate,
        balanceSummary: BALANCE_SUMMARY_EMPTY,
        utxos: EMPTY_UTXOS,
      })
    }
  }

  jars.sort((a, b) => a.jarIndex - b.jarIndex)
  return jars
}

export const detectNetwork = (addressSummary: AddressSummary, utxos: Utxo[]): Network | null => {
  const eligibleAddress = Object.values(addressSummary).find((it) => it.info !== undefined)
  if (eligibleAddress?.info !== undefined) {
    return eligibleAddress.info.network
  }
  const firstEligibleUtxo = utxos.find((it) => it.external !== true)
  if (firstEligibleUtxo) {
    try {
      return getAddressInfo(firstEligibleUtxo.address).network
    } catch (_ignoredOnPurpose: unknown) {
      console.warn(`Cannot detect network by utxo sample.`)
    }
  }

  return null
}

export const combinedUtxosHash = (utxos: Utxo[]): Uint8Array => {
  const utxoIds = utxos.map((it) => hexToBytes(it.utxo.split(':', 1)[0]))
  const combinedUtxoIds = concatBytes(...utxoIds)
  return sha256(combinedUtxoIds)
}
