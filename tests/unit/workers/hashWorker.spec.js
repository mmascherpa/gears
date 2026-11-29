import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'

const ABC_SHA256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'

describe('hashWorker', () => {
  let posted

  beforeAll(async () => {
    // The worker assigns self.onmessage and replies with self.postMessage
    vi.stubGlobal('self', globalThis)
    globalThis.postMessage = (message) => posted.push(message)
    await import('@/workers/hashWorker.js')
  })

  beforeEach(() => {
    posted = []
  })

  const send = (data) => globalThis.onmessage({ data })

  it('hashes each file, reporting progress, then posts DONE', async () => {
    await send(['HASH', [new Blob(['abc']), new Blob([])], ['sha256']])

    expect(posted).toEqual([
      ['PROGRESS', 0, 3, 3],
      ['HASH', 0, { sha256: ABC_SHA256 }],
      ['PROGRESS', 1, 0, 0],
      ['HASH', 1, { sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855' }],
      ['DONE'],
    ])
  })

  it('reports a file that cannot be read and carries on', async () => {
    const unreadable = { size: 5, slice: () => ({ arrayBuffer: () => Promise.reject(new Error('NotReadableError')) }) }
    await send(['HASH', [unreadable, new Blob(['abc'])], ['sha256']])

    expect(posted).toContainEqual(['ERROR', 'NotReadableError', 'HASH', 0])
    expect(posted).toContainEqual(['HASH', 1, { sha256: ABC_SHA256 }])
    expect(posted.at(-1)).toEqual(['DONE'])
  })

  it('rejects unknown actions', async () => {
    await send(['ENCRYPT', [], []])
    expect(posted).toEqual([['ERROR', 'Unknown action: ENCRYPT', 'ENCRYPT', -1]])
  })
})
