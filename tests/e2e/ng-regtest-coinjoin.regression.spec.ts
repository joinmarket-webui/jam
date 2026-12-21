import { expect, test, type Request } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import {
  createWalletViaUi,
  dismissOverlays,
  expectSendPageCoinjoinRunningAlert,
  fundWalletViaUi,
  lockWalletAndVerifyLogout,
  lockWalletIfActive,
  openLockWalletDialogViaSettings,
  revealReceiveAddressViaUi,
  startMakerViaUi,
  startSweepViaUi,
  stopMakerViaUi,
  stopSweepViaUi,
  submitCollaborativeSend,
  takerStatusCard,
  waitForBackendAndOpenJam,
  waitForSessionWithOffers,
} from './jam-ui'
import {
  countOrderbookOffers,
  fetchNgBackendSession,
  fundAddressViaBitcoinCore,
  getNewAddressFromBitcoinCore,
  getRawTransactionDetails,
  mineBlocksViaBitcoinCore,
} from './regtest-client'

const EVIDENCE_DIR = path.resolve(import.meta.dirname, '../../test-evidence')

/**
 * Long running regression suite: needs makers, e.g. the isolated smoke environment started with makers
 * (`npm run e2e:regression:up`) or the full regtest environment (`npm run regtest:up`).
 */
test.describe('JoinMarket NG Regtest CoinJoin Regression Suite', () => {
  let walletName: string
  let walletPassword: string
  let previousTxid: string

  const FUNDING_AMOUNT_BTC = '0.001'
  const FUNDING_AMOUNT_SATS = 100_000
  const COINJOIN_AMOUNT_SATS = 30_000
  // more than the default minimum offer size (100k sats), in a single jar
  const MAKER_FUNDING_AMOUNT_BTC = '0.002'
  const MAKER_FUNDING_AMOUNT_SATS = 200_000

  test.beforeAll(async () => {
    fs.mkdirSync(EVIDENCE_DIR, { recursive: true })
    const uniqueSuffix = Date.now().toString(36)
    walletName = `regression_${uniqueSuffix}`
    walletPassword = `RegressionPass_${uniqueSuffix}_!99`
  })

  test.afterEach(async ({ page }, testInfo) => {
    if (testInfo.status !== testInfo.expectedStatus) {
      await lockWalletIfActive(page)
    }
  })

  test('Collaborative send completes and reports the taker status until acknowledged', async ({ page }) => {
    // the taker waits for offers of makers and the maker publishes its offer via tor, which both take a while
    test.setTimeout(600_000)

    await dismissOverlays(page)

    await test.step('A. Startup, backend and maker readiness verification', async () => {
      await waitForBackendAndOpenJam(page)

      const offerCount = await countOrderbookOffers()
      expect(
        offerCount,
        'Orderbook must contain offers - this suite needs makers (e.g. full regtest environment: `npm run regtest:up`)',
      ).toBeGreaterThan(0)
    })

    await test.step('B. Create and fund disposable wallet', async () => {
      await createWalletViaUi(page, walletName, walletPassword)
      await fundWalletViaUi(page, walletName, FUNDING_AMOUNT_BTC, FUNDING_AMOUNT_SATS)

      // the taker only spends coins with enough confirmations (`taker_utxo_age`)
      await mineBlocksViaBitcoinCore(5)
    })

    await test.step('C. Collaborative send completes and reports the taker status', async () => {
      const destinationAddress = await getNewAddressFromBitcoinCore()
      await submitCollaborativeSend(page, { address: destinationAddress, amountSats: COINJOIN_AMOUNT_SATS })

      // the status card reports the progress while the taker is running ...
      const statusCard = takerStatusCard(page)
      await expect(statusCard).toBeVisible({ timeout: 30_000 })
      await expect(statusCard.getByTestId('taker-status-text')).toHaveText(/\.\.\.$/, { timeout: 30_000 })
      await expect(statusCard.getByRole('button', { name: /^abort$/i })).toBeVisible()

      // ... and stays visible with the final outcome once the taker stopped
      const doneButton = statusCard.getByRole('button', { name: /^done$/i })
      await expect(doneButton).toBeVisible({ timeout: 300_000 })
      await expect(statusCard.getByRole('button', { name: /^abort$/i })).toBeHidden()
      await expect(statusCard.getByTestId('taker-status-text')).toHaveText(/^Completed( \(unverified\))?$/)

      await page.screenshot({
        path: path.join(EVIDENCE_DIR, 'regression-01-collaborative-send-completed.png'),
        fullPage: false,
      })

      // the reported transaction pays the destination
      const rawCardContent = (await statusCard.textContent()) ?? ''
      const txidMatch = rawCardContent.match(/[0-9a-f]{64}/)
      expect(txidMatch, 'Completed taker status must contain the transaction ID').not.toBeNull()
      const rawTx = await getRawTransactionDetails(txidMatch![0])
      const destinationOutput = rawTx.vout.find((out) => out.scriptPubKey?.address === destinationAddress)
      expect(Math.round((destinationOutput?.value || 0) * 100_000_000)).toBe(COINJOIN_AMOUNT_SATS)
      await mineBlocksViaBitcoinCore(1)

      // acknowledging the outcome hides the card and resets the form
      await doneButton.click()
      await expect(statusCard).toBeHidden()
      await expect(page.locator('#send-destination')).toHaveValue('')

      previousTxid = txidMatch![0]
    })

    await test.step('C2. A new collaborative send never reports the outcome of the previous run', async () => {
      // the change of the previous run must be confirmed before it can be spent by the taker
      await mineBlocksViaBitcoinCore(5)

      // record every taker status the backend reports after it accepted the new attempt
      let coinjoinAccepted = false
      const statusRequestsAfterAccept: Request[] = []
      page.on('response', (response) => {
        if (response.request().method() === 'POST' && response.url().endsWith('/taker/coinjoin')) {
          coinjoinAccepted = response.ok()
        }
      })
      page.on('request', (request) => {
        if (coinjoinAccepted && request.url().endsWith('/taker/status')) {
          statusRequestsAfterAccept.push(request)
        }
      })

      const destinationAddress = await getNewAddressFromBitcoinCore()
      await submitCollaborativeSend(page, { address: destinationAddress, amountSats: COINJOIN_AMOUNT_SATS })

      const statusCard = takerStatusCard(page)
      await expect(statusCard).toBeVisible({ timeout: 30_000 })
      await expect(statusCard).not.toContainText(previousTxid)

      // abort the new run (unless it already ended) to keep the suite short
      const abortButton = statusCard.getByRole('button', { name: /^abort$/i })
      const doneButton = statusCard.getByRole('button', { name: /^done$/i })
      await expect(abortButton.or(doneButton)).toBeVisible({ timeout: 30_000 })
      if (await abortButton.isVisible()) {
        await abortButton.click()
        await page
          .getByRole('dialog')
          .getByRole('button', { name: /^abort$/i })
          .click()
      }
      await expect(doneButton).toBeVisible({ timeout: 120_000 })
      await expect(statusCard).not.toContainText(previousTxid)

      expect(statusRequestsAfterAccept.length, 'Taker status must be fetched after the attempt').toBeGreaterThan(0)
      for (const request of statusRequestsAfterAccept) {
        const response = await request.response()
        const body = (await response?.json()) as { running: boolean; txid?: string | null } | undefined
        expect(body?.txid, 'Taker status must not report the transaction of the previous run').not.toBe(previousTxid)
      }

      await doneButton.click()
      await expect(statusCard).toBeHidden()
    })

    await test.step('C3. A scheduled sweep is reported as running and guards locking until it is stopped', async () => {
      // the coins of the previous runs must be confirmed before they can be spent by the taker
      await mineBlocksViaBitcoinCore(5)

      const destinations = [
        await getNewAddressFromBitcoinCore(),
        await getNewAddressFromBitcoinCore(),
        await getNewAddressFromBitcoinCore(),
      ]
      await startSweepViaUi(page, destinations)
      await expectSendPageCoinjoinRunningAlert(page, true)

      // the navbar offers no lock button while the sweep is running ...
      await expect(page.getByRole('button', { name: /lock wallet/i })).toBeHidden()

      // ... and locking it via the settings asks for confirmation and warns about the scheduler only
      const lockDialog = await openLockWalletDialogViaSettings(page)
      await expect(lockDialog.getByText('A scheduled sweep is currently in progress.', { exact: false })).toBeVisible()
      await expect(
        lockDialog.getByText('A collaborative transaction is currently in progress.', { exact: false }),
      ).toBeHidden()
      await expect(lockDialog.getByText('Earn is active.', { exact: false })).toBeHidden()

      // cancelling keeps the wallet unlocked and the sweep running
      await lockDialog.getByRole('button', { name: 'Cancel', exact: true }).click()
      await expect(lockDialog).toBeHidden()
      const session = await fetchNgBackendSession()
      expect(session.session, 'Cancelling the lock must keep the wallet unlocked').toBe(true)
      expect(session.coinjoin_in_process, 'Cancelling the lock must keep the sweep running').toBe(true)

      // stop right away to keep the suite short
      await stopSweepViaUi(page)
      await expectSendPageCoinjoinRunningAlert(page, false)
    })

    await test.step('C4. Earn starts a maker that is reported as running until it is stopped', async () => {
      // the default offer needs enough confirmed funds in a single jar
      const receiveAddress = await revealReceiveAddressViaUi(page)
      await fundAddressViaBitcoinCore(receiveAddress, MAKER_FUNDING_AMOUNT_BTC)
      await mineBlocksViaBitcoinCore(5)

      // the earn form refuses the offer until the backend reports the deposit
      await page.goto('/')
      const receivingJarBalance = page
        .locator('[data-tour-id="wallet-jars"]')
        .getByRole('button', { name: /Apricot/ })
        .getByTestId('sats-amount')
        .first()
      await expect
        .poll(async () => Number(await receivingJarBalance.getAttribute('data-raw-value')), {
          message: 'The receiving jar must hold the deposit before the maker is started',
          timeout: 60_000,
        })
        .toBeGreaterThanOrEqual(MAKER_FUNDING_AMOUNT_SATS)

      await startMakerViaUi(page)
      const { nickname, offers } = await waitForSessionWithOffers(page, 120_000)

      // the earn page reports the offer with the nickname of the maker ...
      await expect(page.getByRole('main').getByText(`${nickname}:${offers[0].oid}`)).toBeVisible({ timeout: 30_000 })
      await page.screenshot({ path: path.join(EVIDENCE_DIR, 'regression-02-maker-running.png'), fullPage: false })

      // ... the navbar offers no lock button while the maker is running ...
      await expect(page.getByRole('button', { name: /lock wallet/i })).toBeHidden()

      // ... and locking it via the settings asks for confirmation and warns about the maker only
      const lockDialog = await openLockWalletDialogViaSettings(page)
      await expect(lockDialog.getByText('Earn is active.', { exact: false })).toBeVisible()
      await expect(lockDialog.getByText('A scheduled sweep is currently in progress.', { exact: false })).toBeHidden()
      await expect(
        lockDialog.getByText('A collaborative transaction is currently in progress.', { exact: false }),
      ).toBeHidden()
      await lockDialog.getByRole('button', { name: 'Cancel', exact: true }).click()
      await expect(lockDialog).toBeHidden()
      const session = await fetchNgBackendSession()
      expect(session.session, 'Cancelling the lock must keep the wallet unlocked').toBe(true)
      expect(session.maker_running, 'Cancelling the lock must keep the maker running').toBe(true)

      await stopMakerViaUi(page)
      await expect(page.getByRole('main').getByRole('button', { name: 'Start', exact: true })).toBeVisible({
        timeout: 30_000,
      })
    })

    await test.step('D. Lock wallet and verify logout', async () => {
      await lockWalletAndVerifyLogout(page)

      await page.screenshot({
        path: path.join(EVIDENCE_DIR, 'regression-03-wallet-locked.png'),
        fullPage: false,
      })
    })
  })
})
