import { expect, type Locator, type Page } from '@playwright/test'
import {
  checkNgBackendSession,
  fetchNgBackendSession,
  fundAddressViaBitcoinCore,
  initializeFundingWallet,
  mineBlocksViaBitcoinCore,
} from './regtest-client'

/**
 * UI steps shared by the e2e suites (smoke and regression).
 */

/**
 * Auto-dismiss splashscreen, post-login tour, and cheatsheet popup.
 */
export async function dismissOverlays(page: Page): Promise<void> {
  await page.addInitScript(() => {
    try {
      window.localStorage.setItem('jam:v2:onboarding:dismissed', '1')
      window.localStorage.setItem('jam:v2:post-login-tour:dismissed', '1')
      window.localStorage.setItem(
        'jam-settings-store',
        JSON.stringify({
          // Zustand persists the store's `state` property inside its own `state` envelope.
          state: {
            state: {
              developerMode: false,
              privateMode: false,
              addressChunking: false,
              currencyUnit: 'sats',
              cheatsheetForceOpenAt: Date.now() + 1000 * 60 * 60 * 24 * 365,
            },
          },
          version: 0,
        }),
      )
    } catch {
      // ignore
    }
  })
}

/**
 * Wait for the backend to be reachable via the Jam proxy and open Jam.
 */
export async function waitForBackendAndOpenJam(page: Page): Promise<void> {
  let isReady = false
  const maxRetries = 30
  for (let i = 0; i < maxRetries; i++) {
    isReady = await checkNgBackendSession('http://localhost:3000')
    if (isReady) break
    await page.waitForTimeout(2000)
  }

  expect(isReady, 'JoinMarket NG backend session endpoint must be reachable via Jam proxy').toBe(true)
  await initializeFundingWallet()

  await page.goto('/')
  await expect(page).toHaveTitle(/Jam/i)
}

/**
 * Create a disposable wallet and complete the onboarding flow (incl. seed verification).
 */
export async function createWalletViaUi(page: Page, walletName: string, walletPassword: string): Promise<void> {
  await page.goto('/create-wallet')

  const skipIntroButton = page.getByRole('button', { name: /skip intro/i })
  if (await skipIntroButton.isVisible({ timeout: 2000 }).catch(() => false)) {
    await skipIntroButton.click()
  }

  // Fill wallet creation details
  const walletNameInput = page.locator('#create-wallet-name')
  await expect(walletNameInput).toBeVisible({ timeout: 15_000 })
  await walletNameInput.fill(walletName)

  const passwordInput = page.locator('input[name="password"]')
  await passwordInput.fill(walletPassword)

  const confirmPasswordInput = page.locator('input[name="confirmPassword"]')
  await confirmPasswordInput.fill(walletPassword)

  // Submit creation form
  const createButton = page.getByRole('button', { name: /^create$/i })
  await expect(createButton).toBeEnabled()
  await createButton.click()

  // Step 2: Confirmation screen with seed phrase
  // Passwords and seed phrases are excluded from logs and screenshots
  const revealSwitch = page.locator('#switch-reveal-seed')
  await expect(revealSwitch).toBeVisible({ timeout: 45_000 })
  await revealSwitch.click()

  // Read generated mnemonic words in order to complete verification
  const wordElements = page.locator('.grid.grid-cols-2 .truncate')
  const wordCount = await wordElements.count()
  expect(wordCount, 'Mnemonic phrase must contain at least 12 words').toBeGreaterThanOrEqual(12)

  const mnemonicWords: string[] = []
  for (let i = 0; i < wordCount; i++) {
    const rawWord = await wordElements.nth(i).textContent()
    mnemonicWords.push((rawWord ?? '').trim())
  }

  const confirmBackupSwitch = page.locator('#switch-confirm-backup')
  await expect(confirmBackupSwitch).toBeEnabled()
  await confirmBackupSwitch.click()

  // Click Next
  const nextButton = page.getByRole('button', { name: /^next$/i })
  await expect(nextButton).toBeEnabled()
  await nextButton.click()

  // Step 3: Verify Mnemonic phrase by clicking shuffled words
  await expect(page.getByText(/verify recovery seed|verify mnemonic/i)).toBeVisible({ timeout: 15_000 })

  for (const word of mnemonicWords) {
    const wordButton = page.getByRole('button', { name: word, exact: true }).first()
    await expect(wordButton).toBeVisible()
    await wordButton.click()
  }

  // Complete wallet setup and fund wallet button
  const finishButton = page.getByRole('button', { name: /fund wallet|confirm/i })
  await expect(finishButton).toBeEnabled()
  await finishButton.click()

  // Ensure we reach the main wallet view
  await expect(page.getByText(walletName).first()).toBeVisible({ timeout: 45_000 })
  await expect(page.locator('[data-tour-id="wallet-jars"]')).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('Apricot')).toBeVisible()
}

/**
 * Lock the active wallet via the navbar (confirming the dialog if one appears).
 */
export async function lockWalletViaUi(page: Page): Promise<void> {
  // Dismiss Cheatsheet or any overlay if present
  const cheatsheetCloseButton = page.locator('div[class*="backdrop-blur-xs"] button[title="Close"]')
  if (await cheatsheetCloseButton.isVisible({ timeout: 2000 }).catch(() => false)) {
    await cheatsheetCloseButton.click()
  }

  // Find and click the lock button in navbar
  const lockButton = page.getByRole('button', { name: /lock wallet/i })
  await expect(lockButton).toBeVisible({ timeout: 15_000 })
  await lockButton.click()

  // Confirm lock if modal appears
  const confirmLockModal = page.getByRole('dialog')
  if (await confirmLockModal.isVisible({ timeout: 2000 }).catch(() => false)) {
    const confirmLockButton = confirmLockModal.getByRole('button', { name: /lock|confirm/i })
    await confirmLockButton.click()
  }

  // Verify reached locked / login screen
  await expect(page).toHaveURL(/.*login/, { timeout: 20_000 })
}

/**
 * Open the lock confirmation dialog from the settings page. The navbar offers no lock button while a service is
 * running, so the settings page is the only way to lock the wallet then.
 */
export async function openLockWalletDialogViaSettings(page: Page): Promise<Locator> {
  await page.goto('/settings')
  await page
    .getByRole('main')
    .getByRole('button', { name: /lock wallet/i })
    .click()
  const dialog = page.getByRole('dialog', { name: 'Lock Wallet' })
  await expect(dialog).toBeVisible({ timeout: 15_000 })
  return dialog
}

/**
 * Lock the active wallet and verify the logout in the UI as well as in the backend.
 */
export async function lockWalletAndVerifyLogout(page: Page): Promise<void> {
  await lockWalletViaUi(page)

  await expect(page.getByText(/locked successfully/i)).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('#login-password')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('button', { name: /lock wallet/i })).toBeHidden()

  await expect
    .poll(
      async () => {
        const session = await fetchNgBackendSession()
        return session.session
      },
      { message: 'Backend must not have an active wallet session after locking', timeout: 15_000 },
    )
    .toBe(false)
}

/**
 * Best effort cleanup after a failed test: lock a wallet left unlocked, so that subsequent runs can use the backend.
 * Locks via the settings page, which works even while a service runs that cannot be stopped (the navbar offers no lock
 * button then); locking stops all services.
 */
export async function lockWalletIfActive(page: Page): Promise<void> {
  const session = await fetchNgBackendSession().catch(() => undefined)
  if (session?.session !== true) return
  try {
    await page.goto('/settings')
    await page
      .getByRole('main')
      .getByRole('button', { name: /lock wallet/i })
      .click()
    // a confirmation is only asked for while a service is running
    const dialog = page.getByRole('dialog', { name: 'Lock Wallet' })
    const confirmationAsked = await dialog.waitFor({ state: 'visible', timeout: 5000 }).then(
      () => true,
      () => false,
    )
    if (confirmationAsked) {
      await dialog.getByRole('button', { name: 'Lock', exact: true }).click()
    }
    await expect(page).toHaveURL(/.*login/, { timeout: 60_000 })
  } catch (error: unknown) {
    console.warn(`Could not lock wallet '${session.wallet_name}' after failed test`, error)
  }
}

/**
 * Reveal a new receive address of the active wallet and return it.
 */
export async function revealReceiveAddressViaUi(page: Page): Promise<string> {
  await page.goto('/receive')
  await expect(page.getByRole('heading', { name: 'Receive', exact: true })).toBeVisible({ timeout: 20_000 })

  // Click "Reveal address"
  const revealAddressButton = page.getByRole('button', { name: /reveal address/i })
  await expect(revealAddressButton).toBeVisible()
  await revealAddressButton.click()

  // Wait for address to render in the DOM
  const addressElement = page.getByRole('main').getByText(/^bcrt1[0-9a-z]{38,59}$/i)
  await expect(addressElement).toBeVisible({ timeout: 30_000 })

  // Extract exact displayed address text without spaces
  const rawAddress = await addressElement.textContent()
  const displayedAddressText = (rawAddress ?? '').replaceAll(/\s+/g, '').trim()
  expect(displayedAddressText).toMatch(/^bcrt1[0-9a-z]{38,59}$/i)
  return displayedAddressText
}

/**
 * Fund the first jar via a revealed receive address and wait for the confirmed balance.
 */
export async function fundWalletViaUi(
  page: Page,
  walletName: string,
  amountBtc: string,
  amountSats: number,
): Promise<{ address: string; txid: string }> {
  const displayedAddressText = await revealReceiveAddressViaUi(page)

  // Fund the exact displayed address from Bitcoin Core regtest wallet
  const fundingTxid = await fundAddressViaBitcoinCore(displayedAddressText, amountBtc)
  expect(fundingTxid).toHaveLength(64)

  // Mine confirmation block
  await mineBlocksViaBitcoinCore(1)

  // Navigate to main wallet view to verify updated jar balance
  await page.goto('/')
  await expect(page.getByText(walletName).first()).toBeVisible({ timeout: 20_000 })

  // Poll for the balance to reflect the funded amount in UI
  const fundedJar = page.locator('[data-tour-id="wallet-jars"]').getByRole('button', { name: /Apricot/ })
  await expect(fundedJar.getByTestId('sats-amount').first()).toHaveAttribute('data-raw-value', String(amountSats), {
    timeout: 60_000,
  })

  return { address: displayedAddressText, txid: fundingTxid }
}

/**
 * Fill and confirm a collaborative send from the first jar with the minimum number of collaborators.
 */
export async function submitCollaborativeSend(
  page: Page,
  { address, amountSats }: { address: string; amountSats: number },
): Promise<void> {
  await page.goto('/send')
  await expect(page.getByRole('heading', { name: 'Send', exact: true })).toBeVisible({ timeout: 20_000 })

  const sourceJar = page.getByRole('button', { name: /Apricot/ })
  await expect(sourceJar.getByRole('radio')).toBeEnabled({ timeout: 30_000 })
  await sourceJar.click()

  await page.locator('#send-destination').fill(address)
  await page.locator('#send-amount').fill(String(amountSats))

  await page.getByRole('button', { name: /sending options/i }).click()
  const collabSwitch = page.locator('#switch-is-collaborative-transaction')
  if ((await collabSwitch.getAttribute('aria-checked')) !== 'true') {
    await collabSwitch.click()
  }
  await expect(collabSwitch).toHaveAttribute('aria-checked', 'true')

  // use the minimum number of collaborators the backend allows
  const collaboratorsSlider = page.locator('#send-num-collaborators').getByRole('slider')
  await collaboratorsSlider.focus()
  await collaboratorsSlider.press('Home')

  await page.getByRole('radio', { name: /sats.*vbyte/i }).click()
  await page.locator('#txFeeInSatsPerVbyte').fill('2')

  await page.locator('button[type="submit"]').click()
  const confirmDialog = page.getByRole('dialog')
  await expect(confirmDialog).toBeVisible({ timeout: 15_000 })
  await confirmDialog.getByRole('button', { name: /^confirm$/i }).click()
}

export const takerStatusCard = (page: Page): Locator =>
  page.locator('[data-slot="card"]').filter({ hasText: 'Taker status' })

const COINJOIN_RUNNING_ALERT = 'A collaborative transaction is currently in progress.'
const MAKER_RUNNING_ALERT = 'Offering sats to earn more sats...'

type SessionWithOffers = { nickname?: string | null; offer_list?: { oid: number | string }[] | null }

/**
 * Wait for a session response of the page that reports the nickname and offers of the maker. They are only reported to
 * authenticated requests, i.e. the ones of the page.
 */
export async function waitForSessionWithOffers(
  page: Page,
  timeout: number,
): Promise<{ nickname: string; offers: { oid: number | string }[] }> {
  const response = await page.waitForResponse(
    async (response) => {
      if (!response.url().endsWith('/api/v1/session') || !response.ok()) return false
      // a thrown error would reject the wait, e.g. for a body that is no longer available after a navigation
      try {
        const body = (await response.json()) as SessionWithOffers
        return !!body.nickname && (body.offer_list?.length ?? 0) > 0
      } catch {
        return false
      }
    },
    { timeout },
  )
  const body = (await response.json()) as SessionWithOffers
  return { nickname: body.nickname!, offers: body.offer_list! }
}

/**
 * Start the maker on the earn page with the default offer and wait until the backend reports it as running.
 */
export async function startMakerViaUi(page: Page): Promise<void> {
  await page.goto('/earn')
  const startButton = page.getByRole('main').getByRole('button', { name: 'Start', exact: true })
  await expect(startButton).toBeEnabled({ timeout: 60_000 })
  await startButton.click()

  // the maker connects to the directory and publishes its onion service via tor, which takes a while
  await expect(page.getByRole('main').getByText(MAKER_RUNNING_ALERT)).toBeVisible({ timeout: 180_000 })
  await expect
    .poll(
      async () => {
        const session = await fetchNgBackendSession()
        return session.maker_running
      },
      {
        message: 'Backend must report the maker as running',
        timeout: 30_000,
      },
    )
    .toBe(true)
}

/**
 * Stop the running maker on the earn page and wait until the backend reports it as stopped.
 */
export async function stopMakerViaUi(page: Page): Promise<void> {
  await page.goto('/earn')
  const stopButton = page.getByRole('main').getByRole('button', { name: 'Stop', exact: true })
  await expect(stopButton).toBeVisible({ timeout: 60_000 })
  await stopButton.click()

  await expect(page.getByText('Service successfully stopped.')).toBeVisible({ timeout: 120_000 })
  await expect
    .poll(
      async () => {
        const session = await fetchNgBackendSession()
        return session.maker_running
      },
      {
        message: 'Backend must not report the maker as running after stopping it',
        timeout: 60_000,
      },
    )
    .toBe(false)
}

/**
 * Plan a scheduled sweep of the complete wallet to the given destinations and start it.
 */
export async function startSweepViaUi(page: Page, destinations: string[]): Promise<void> {
  await page.goto('/sweep')
  const inputs = page.getByPlaceholder('Enter destination address...')
  await expect(inputs).toHaveCount(destinations.length, { timeout: 30_000 })
  for (const [index, destination] of destinations.entries()) {
    await inputs.nth(index).fill(destination)
  }

  await page.getByRole('button', { name: 'Preview', exact: true }).click()
  const startButton = page.getByRole('main').getByRole('button', { name: 'Start', exact: true })
  await expect(startButton).toBeEnabled({ timeout: 60_000 })
  await startButton.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm', exact: true }).click()

  // the stop button is only offered once the schedule is running
  await expect(page.getByRole('main').getByRole('button', { name: 'Stop', exact: true })).toBeVisible({
    timeout: 90_000,
  })
}

/**
 * Stop the running scheduled sweep and wait until the backend reports no collaborative transaction.
 */
export async function stopSweepViaUi(page: Page): Promise<void> {
  await page.goto('/sweep')
  const stopButton = page.getByRole('main').getByRole('button', { name: 'Stop', exact: true })
  await expect(stopButton).toBeVisible({ timeout: 30_000 })
  await stopButton.click()
  await page.getByRole('dialog').getByRole('button', { name: 'Stop', exact: true }).click()

  await expect(page.getByText('Scheduled sweep cancelled.')).toBeVisible({ timeout: 120_000 })
  await expect
    .poll(
      async () => {
        const session = await fetchNgBackendSession()
        return session.coinjoin_in_process
      },
      { message: 'Backend must not run a collaborative transaction after stopping the sweep', timeout: 120_000 },
    )
    .toBe(false)
}

/**
 * Whether the send page reports a running collaborative transaction (e.g. of a scheduled sweep).
 */
export async function expectSendPageCoinjoinRunningAlert(page: Page, visible: boolean): Promise<void> {
  await page.goto('/send')
  await expect(page.getByRole('heading', { name: 'Send', exact: true })).toBeVisible({ timeout: 20_000 })
  const alert = page.getByText(COINJOIN_RUNNING_ALERT)
  await (visible ? expect(alert).toBeVisible({ timeout: 30_000 }) : expect(alert).toBeHidden({ timeout: 30_000 }))
}

/**
 * Rescan the last day of blocks and wait until the rescan has finished.
 */
export async function rescanViaUi(page: Page): Promise<void> {
  await page.goto('/settings/rescan')
  await page.getByRole('button', { name: /^Last .* blocks \(~24 hours\)$/ }).click()
  await page.getByRole('button', { name: 'Rescan timechain', exact: true }).click()

  await expect(page.getByText('Rescan started successfully.')).toBeVisible({ timeout: 30_000 })
  // a quick rescan is still shown for a minimum duration
  const rescanAlert = page.getByText(/^Rescanning in progress/)
  await expect(rescanAlert.first()).toBeVisible({ timeout: 30_000 })
  await expect(rescanAlert).toHaveCount(0, { timeout: 180_000 })
}
