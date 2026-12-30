import { describe, it, expect } from 'vitest'
import { parseBip21Uri, toBip21Uri } from './bip21'

// Valid mainnet P2WPKH address for testing
const VALID_ADDRESS = 'bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq'
// Valid testnet address
const VALID_TESTNET_ADDRESS = 'tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx'
// Valid mainnet P2TR (bech32m) address for testing
const VALID_TAPROOT_ADDRESS = 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr'

describe('parseBip21Uri', () => {
  describe('raw addresses', () => {
    it('parses a valid mainnet address', () => {
      const result = parseBip21Uri(VALID_ADDRESS)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: false })
    })

    it('parses a valid testnet address', () => {
      const result = parseBip21Uri(VALID_TESTNET_ADDRESS)
      expect(result).toEqual({ address: VALID_TESTNET_ADDRESS, fromUri: false })
    })

    it('trims whitespace around address', () => {
      const result = parseBip21Uri(`  ${VALID_ADDRESS}  `)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: false })
    })

    it('returns undefined for invalid address', () => {
      expect(parseBip21Uri('notavalidaddress')).toBeUndefined()
    })

    it('returns undefined for empty string', () => {
      expect(parseBip21Uri('')).toBeUndefined()
    })
  })

  describe('BIP21 URIs', () => {
    it('parses bitcoin: URI with address only', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true })
    })

    it('parses bitcoin: URI with amount', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=0.5`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true, amount: 50_000_000 })
    })

    it('parses bitcoin: URI with 1 BTC amount', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=1`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true, amount: 100_000_000 })
    })

    it('parses bitcoin: URI with small amount (1 sat)', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=0.00000001`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true, amount: 1 })
    })

    it('parses bitcoin: URI with amount without integer part', () => {
      expect(parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=.5`)).toEqual({
        address: VALID_ADDRESS,
        fromUri: true,
        amount: 50_000_000,
      })
      expect(parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=.0001`)).toEqual({
        address: VALID_ADDRESS,
        fromUri: true,
        amount: 10_000,
      })
    })

    it('handles case-insensitive scheme', () => {
      const result = parseBip21Uri(`BiTcOiN:${VALID_ADDRESS}?amount=0.1`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true, amount: 10_000_000 })
    })

    it('ignores extra non-req- query parameters', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=0.01&label=test&message=hello`)
      expect(result).toEqual({
        address: VALID_ADDRESS,
        fromUri: true,
        amount: 1_000_000,
        label: 'test',
        message: 'hello',
      })
    })

    describe('required (req-) parameters', () => {
      it('rejects a URI carrying an unsupported req- parameter', () => {
        expect(parseBip21Uri(`bitcoin:${VALID_ADDRESS}?req-somethingyoudontunderstand=50`)).toBeUndefined()
      })

      it('rejects even when the rest of the URI is valid', () => {
        expect(
          parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=0.01&label=test&req-somethingyoudontunderstand=50`),
        ).toBeUndefined()
      })

      it('rejects a URI carrying several req- parameters', () => {
        expect(
          parseBip21Uri(`bitcoin:${VALID_ADDRESS}?req-somethingyoudontunderstand=50&req-somethingelseyoudontget=999`),
        ).toBeUndefined()
      })

      it('rejects req- regardless of case, as used in QR code URIs', () => {
        expect(parseBip21Uri(`BITCOIN:${VALID_ADDRESS.toUpperCase()}?AMOUNT=0.01&REQ-FOO=1`)).toBeUndefined()
      })

      it('accepts the same parameters without the req- prefix', () => {
        expect(
          parseBip21Uri(`bitcoin:${VALID_ADDRESS}?somethingyoudontunderstand=50&somethingelseyoudontget=999`),
        ).toEqual({ address: VALID_ADDRESS, fromUri: true })
      })

      it('does not treat a parameter merely containing "req-" as required', () => {
        expect(parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=0.01&notreq-foo=1`)).toEqual({
          address: VALID_ADDRESS,
          fromUri: true,
          amount: 1_000_000,
        })
      })
    })

    // see "Invalid URIs" in https://github.com/bitcoin/bips/blob/master/bip-0321.mediawiki
    describe('repeated parameters', () => {
      it('rejects a URI carrying the amount twice', () => {
        expect(parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=42&amount=10`)).toBeUndefined()
      })

      it('rejects a URI carrying the amount twice, even with the same value', () => {
        expect(parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=42&amount=42`)).toBeUndefined()
      })

      it('rejects a repeated amount regardless of case', () => {
        expect(parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=0.001&AMOUNT=1`)).toBeUndefined()
      })

      it('rejects a URI carrying the label twice', () => {
        expect(parseBip21Uri(`bitcoin:${VALID_ADDRESS}?label=Luke-Jr&label=Matt`)).toBeUndefined()
      })

      it('rejects a URI carrying the message twice', () => {
        expect(parseBip21Uri(`bitcoin:${VALID_ADDRESS}?message=a&message=b`)).toBeUndefined()
      })

      it('accepts repeated unknown parameters', () => {
        expect(parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=0.01&foo=1&foo=2`)).toEqual({
          address: VALID_ADDRESS,
          fromUri: true,
          amount: 1_000_000,
        })
      })
    })

    it('returns undefined for invalid address in URI', () => {
      expect(parseBip21Uri('bitcoin:invalidaddress')).toBeUndefined()
    })

    it('returns undefined for empty address in URI', () => {
      expect(parseBip21Uri('bitcoin:?amount=1')).toBeUndefined()
    })

    it('ignores zero amount', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=0`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true })
    })

    it('ignores negative amount', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=-1`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true })
    })

    it('ignores non-numeric amount', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=abc`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true })
    })

    it('ignores a bare decimal point and signed amounts without integer part', () => {
      expect(parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=.`)).toEqual({ address: VALID_ADDRESS, fromUri: true })
      expect(parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=-.5`)).toEqual({ address: VALID_ADDRESS, fromUri: true })
    })

    it('returns undefined for non-bitcoin URI scheme', () => {
      expect(parseBip21Uri(`lnurl:${VALID_ADDRESS}`)).toBeUndefined()
    })

    it('keeps the query string when it contains an unencoded question mark', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=0.5&message=a?b`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true, amount: 50_000_000, message: 'a?b' })
    })
  })

  describe('uppercase URIs (as encoded in QR codes)', () => {
    it('parses an uppercase URI and lowercases the address', () => {
      const result = parseBip21Uri(`BITCOIN:${VALID_ADDRESS.toUpperCase()}?AMOUNT=0.001`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true, amount: 100_000 })
    })

    it('parses an uppercase taproot address', () => {
      const result = parseBip21Uri(`BITCOIN:${VALID_TAPROOT_ADDRESS.toUpperCase()}`)
      expect(result).toEqual({ address: VALID_TAPROOT_ADDRESS, fromUri: true })
    })

    it('parses an uppercase raw address without URI scheme', () => {
      const result = parseBip21Uri(VALID_TAPROOT_ADDRESS.toUpperCase())
      expect(result).toEqual({ address: VALID_TAPROOT_ADDRESS, fromUri: false })
    })

    it('reads parameter names case-insensitively', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?AMOUNT=0.01&Label=test&MESSAGE=hello`)
      expect(result).toEqual({
        address: VALID_ADDRESS,
        fromUri: true,
        amount: 1_000_000,
        label: 'test',
        message: 'hello',
      })
    })
  })

  describe('label parameter', () => {
    it('parses label from BIP21 URI', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?label=Donation`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true, label: 'Donation' })
    })

    it('parses label with amount', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=0.01&label=Payment`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true, amount: 1_000_000, label: 'Payment' })
    })

    it('ignores empty label', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?label=`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true })
    })

    it('decodes URL-encoded label', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?label=My%20Wallet`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true, label: 'My Wallet' })
    })

    it('does not include label for raw address', () => {
      const result = parseBip21Uri(VALID_ADDRESS)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: false })
      expect(result).not.toHaveProperty('label')
    })
  })

  describe('message parameter', () => {
    it('parses message from BIP21 URI', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?message=Invoice%20%231234`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true, message: 'Invoice #1234' })
    })

    it('parses message with amount and label', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?amount=0.05&label=Shop&message=Order%20789`)
      expect(result).toEqual({
        address: VALID_ADDRESS,
        fromUri: true,
        amount: 5_000_000,
        label: 'Shop',
        message: 'Order 789',
      })
    })

    it('ignores empty message', () => {
      const result = parseBip21Uri(`bitcoin:${VALID_ADDRESS}?message=`)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: true })
    })

    it('does not include message for raw address', () => {
      const result = parseBip21Uri(VALID_ADDRESS)
      expect(result).toEqual({ address: VALID_ADDRESS, fromUri: false })
      expect(result).not.toHaveProperty('message')
    })
  })
})

describe('toBip21Uri', () => {
  it('omits the amount parameter when no amount is requested', () => {
    expect(toBip21Uri({ address: VALID_ADDRESS })).toBe(`bitcoin:${VALID_ADDRESS}`)
  })

  it('omits the amount parameter for a zero amount', () => {
    expect(toBip21Uri({ address: VALID_ADDRESS, amount: 0 })).toBe(`bitcoin:${VALID_ADDRESS}`)
  })

  it('appends the amount in BTC', () => {
    expect(toBip21Uri({ address: VALID_ADDRESS, amount: 50_000 })).toBe(`bitcoin:${VALID_ADDRESS}?amount=0.00050000`)
  })

  it('renders one whole BTC', () => {
    expect(toBip21Uri({ address: VALID_ADDRESS, amount: 100_000_000 })).toBe(
      `bitcoin:${VALID_ADDRESS}?amount=1.00000000`,
    )
  })

  // A naive `String(sats / 1e8)` switches to scientific notation below 1e-6 BTC
  // and yields an amount no wallet - including our own parser - accepts.
  it('renders small amounts in plain decimal notation', () => {
    expect(toBip21Uri({ address: VALID_ADDRESS, amount: 1 })).toBe(`bitcoin:${VALID_ADDRESS}?amount=0.00000001`)
    expect(toBip21Uri({ address: VALID_ADDRESS, amount: 99 })).toBe(`bitcoin:${VALID_ADDRESS}?amount=0.00000099`)
  })

  it('round-trips through parseBip21Uri', () => {
    const uri = toBip21Uri({ address: VALID_ADDRESS, amount: 50_000 })
    expect(parseBip21Uri(uri)).toEqual({ address: VALID_ADDRESS, amount: 50_000, fromUri: true })
  })

  it('round-trips a small amount through parseBip21Uri', () => {
    const uri = toBip21Uri({ address: VALID_ADDRESS, amount: 1 })
    expect(parseBip21Uri(uri)).toEqual({ address: VALID_ADDRESS, amount: 1, fromUri: true })
  })
})
