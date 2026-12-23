import * as matchers from '@testing-library/jest-dom/matchers'
import { cleanup } from '@testing-library/react'
import { ReadableStream, TransformStream, WritableStream } from 'node:stream/web'
import { expect, afterEach } from 'vitest'

// VM pools don't expose Web Streams to jsdom, but msw needs them
const nodeStreams = { ReadableStream, TransformStream, WritableStream }
for (const [name, value] of Object.entries(nodeStreams)) {
  if (Object.getOwnPropertyDescriptor(globalThis, name) === undefined) {
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true })
  }
}

expect.extend(matchers)

afterEach(() => {
  cleanup()
})
