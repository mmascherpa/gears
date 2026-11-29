import { describe, it, expect, vi } from 'vitest'
import { createHash } from 'node:crypto'
import {
  HASH_ALGORITHMS,
  DEFAULT_CHUNK_SIZE,
  detectAlgorithm,
  findIdenticalFiles,
  formatChecksumList,
  getAlgorithm,
  hashBlob,
  hashBytes,
  hashText,
  normalizeHash,
  orderAlgorithmIds,
  parseChecksumList,
  verifyChecksums,
} from '@/utils/hashing'

const ALL = ['md5', 'sha1', 'sha256', 'sha512']
const NODE_NAMES = { md5: 'md5', sha1: 'sha1', sha256: 'sha256', sha512: 'sha512' }
const nodeDigest = (id, bytes) => createHash(NODE_NAMES[id]).update(bytes).digest('hex')

// FIPS 180-4 / RFC 1321 known answers
const VECTORS = {
  '': {
    md5: 'd41d8cd98f00b204e9800998ecf8427e',
    sha1: 'da39a3ee5e6b4b0d3255bfef95601890afd80709',
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    sha512: 'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e',
  },
  abc: {
    md5: '900150983cd24fb0d6963f7d28e17f72',
    sha1: 'a9993e364706816aba3e25717850c26c9cd0d89d',
    sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    sha512: 'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
  },
}

describe('hashing utilities', () => {
  describe('HASH_ALGORITHMS', () => {
    it('lists MD5, SHA-1, SHA-256 and SHA-512 in display order', () => {
      expect(HASH_ALGORITHMS.map((a) => a.id)).toEqual(ALL)
    })

    it('marks only MD5 and SHA-1 as legacy', () => {
      expect(HASH_ALGORITHMS.filter((a) => a.legacy).map((a) => a.id)).toEqual(['md5', 'sha1'])
    })

    it('uses the conventional checksum file names', () => {
      expect(HASH_ALGORITHMS.map((a) => a.sumsFile)).toEqual(['MD5SUMS', 'SHA1SUMS', 'SHA256SUMS', 'SHA512SUMS'])
    })

    it('has hex lengths that match real digests', () => {
      for (const algorithm of HASH_ALGORITHMS) {
        expect(VECTORS.abc[algorithm.id]).toHaveLength(algorithm.hexLength)
      }
    })
  })

  describe('getAlgorithm / orderAlgorithmIds', () => {
    it('finds an algorithm by id', () => {
      expect(getAlgorithm('sha256').label).toBe('SHA-256')
      expect(getAlgorithm('nope')).toBeUndefined()
    })

    it('orders ids, drops unknown ones and duplicates', () => {
      expect(orderAlgorithmIds(['sha512', 'bogus', 'md5', 'md5'])).toEqual(['md5', 'sha512'])
    })
  })

  describe('hashText / hashBytes', () => {
    for (const [input, expected] of Object.entries(VECTORS)) {
      it(`matches the known answers for "${input}"`, async () => {
        expect(await hashText(input, ALL)).toEqual(expected)
      })
    }

    it('encodes text as UTF-8', async () => {
      const text = 'Grüße, 世界 🔐'
      const hashes = await hashText(text, ['sha256'])
      expect(hashes.sha256).toBe(nodeDigest('sha256', Buffer.from(text, 'utf-8')))
    })

    it('returns only the requested algorithms', async () => {
      expect(Object.keys(await hashBytes(new Uint8Array([1, 2, 3]), ['sha1']))).toEqual(['sha1'])
    })

    it('rejects an empty algorithm list', async () => {
      await expect(hashText('abc', [])).rejects.toThrow('Select at least one hash algorithm')
    })
  })

  describe('hashBlob', () => {
    const bytes = (n) => Uint8Array.from({ length: n }, (_, i) => (i * 131 + 17) % 251)

    it('uses 4 MB chunks by default', () => {
      expect(DEFAULT_CHUNK_SIZE).toBe(4 * 1024 * 1024)
    })

    for (const size of [0, 1, 63, 64, 65, 128, 129, 1000]) {
      it(`matches a one-shot digest for ${size} bytes across 64-byte chunks`, async () => {
        const data = bytes(size)
        const hashes = await hashBlob(new Blob([data]), ALL, { chunkSize: 64 })
        for (const id of ALL) {
          expect(hashes[id]).toBe(nodeDigest(id, data))
        }
      })
    }

    it('reports progress after each chunk, ending at the total', async () => {
      const onProgress = vi.fn()
      await hashBlob(new Blob([bytes(250)]), ['sha256'], { chunkSize: 100, onProgress })
      expect(onProgress.mock.calls).toEqual([[100, 250], [200, 250], [250, 250]])
    })

    it('reports progress once for an empty file', async () => {
      const onProgress = vi.fn()
      await hashBlob(new Blob([]), ['sha256'], { onProgress })
      expect(onProgress.mock.calls).toEqual([[0, 0]])
    })
  })

  describe('normalizeHash', () => {
    it('lowercases and strips whitespace, colons and dashes', () => {
      expect(normalizeHash('  AB:CD-ef 01\n')).toBe('abcdef01')
    })

    it('returns an empty string for non-hex input', () => {
      expect(normalizeHash('not a hash')).toBe('')
      expect(normalizeHash('')).toBe('')
      expect(normalizeHash(null)).toBe('')
    })
  })

  describe('detectAlgorithm', () => {
    it('detects the algorithm from the digest length', () => {
      for (const id of ALL) {
        expect(detectAlgorithm(VECTORS.abc[id])).toBe(id)
      }
    })

    it('returns null for unsupported lengths', () => {
      expect(detectAlgorithm('abc')).toBeNull()
      expect(detectAlgorithm('a'.repeat(96))).toBeNull()
      expect(detectAlgorithm(undefined)).toBeNull()
    })
  })

  describe('parseChecksumList', () => {
    const sha = VECTORS.abc.sha256

    it('parses a bare hash in any case', () => {
      expect(parseChecksumList(sha.toUpperCase())).toEqual({
        entries: [{ hash: sha, algorithm: 'sha256', fileName: null }],
        invalidLines: 0,
      })
    })

    it('parses a bare hash written with colons or spaces', () => {
      const grouped = sha.match(/.{2}/g).join(':')
      expect(parseChecksumList(grouped).entries[0]).toEqual({ hash: sha, algorithm: 'sha256', fileName: null })
    })

    it('parses GNU text and binary mode lines', () => {
      const { entries } = parseChecksumList(`${sha}  file one.iso\n${VECTORS.abc.md5} *dir/two.bin`)
      expect(entries).toEqual([
        { hash: sha, algorithm: 'sha256', fileName: 'file one.iso' },
        { hash: VECTORS.abc.md5, algorithm: 'md5', fileName: 'dir/two.bin' },
      ])
    })

    it('parses BSD tagged lines', () => {
      const { entries } = parseChecksumList(`SHA256 (my file.iso) = ${sha}\nSHA512 (b) = ${VECTORS.abc.sha512}`)
      expect(entries).toEqual([
        { hash: sha, algorithm: 'sha256', fileName: 'my file.iso' },
        { hash: VECTORS.abc.sha512, algorithm: 'sha512', fileName: 'b' },
      ])
    })

    it('unescapes GNU escaped names', () => {
      const { entries } = parseChecksumList(`\\${sha}  a\\nb\\\\c`)
      expect(entries[0].fileName).toBe('a\nb\\c')
    })

    it('skips blank lines and comments, and handles CRLF', () => {
      const { entries, invalidLines } = parseChecksumList(`# comment\r\n\r\n${sha}  a.iso\r\n`)
      expect(entries).toEqual([{ hash: sha, algorithm: 'sha256', fileName: 'a.iso' }])
      expect(invalidLines).toBe(0)
    })

    it('keeps a hex value of unsupported length with no algorithm', () => {
      expect(parseChecksumList('abcdef').entries).toEqual([{ hash: 'abcdef', algorithm: null, fileName: null }])
    })

    it('counts lines that are not hashes', () => {
      expect(parseChecksumList('hello world\nnope')).toEqual({ entries: [], invalidLines: 2 })
    })

    it('handles empty input', () => {
      expect(parseChecksumList('')).toEqual({ entries: [], invalidLines: 0 })
      expect(parseChecksumList(undefined)).toEqual({ entries: [], invalidLines: 0 })
    })
  })

  describe('formatChecksumList', () => {
    it('writes GNU lines with two spaces and a trailing newline', () => {
      expect(formatChecksumList([{ fileName: 'a.txt', hash: 'aa' }, { fileName: 'b c', hash: 'bb' }]))
        .toBe('aa  a.txt\nbb  b c\n')
    })

    it('escapes names with backslashes or newlines like coreutils', () => {
      expect(formatChecksumList([{ fileName: 'a\nb\\c', hash: 'aa' }])).toBe('\\aa  a\\nb\\\\c\n')
    })

    it('round-trips through parseChecksumList', () => {
      const rows = [
        { fileName: 'plain.iso', hash: VECTORS.abc.sha256 },
        { fileName: 'odd\nname\\x', hash: VECTORS[''].sha256 },
      ]
      const { entries } = parseChecksumList(formatChecksumList(rows))
      expect(entries.map(({ fileName, hash }) => ({ fileName, hash }))).toEqual(rows)
    })

    it('returns an empty string for no rows', () => {
      expect(formatChecksumList([])).toBe('')
    })
  })

  describe('verifyChecksums', () => {
    const sha = VECTORS.abc.sha256
    const other = VECTORS[''].sha256
    const results = [
      { name: 'a.iso', hashes: { sha256: sha } },
      { name: 'b.iso', hashes: { sha256: other } },
    ]
    const entry = (hash, fileName = null) => ({ hash, algorithm: detectAlgorithm(hash), fileName })

    it('matches a bare hash against any result', () => {
      expect(verifyChecksums([entry(sha)], results)).toEqual([
        { entry: entry(sha), status: 'match', matchedNames: ['a.iso'], checkedNames: ['a.iso', 'b.iso'] },
      ])
    })

    it('reports a mismatch when no result has the hash', () => {
      const [check] = verifyChecksums([entry('f'.repeat(64))], results)
      expect(check.status).toBe('mismatch')
      expect(check.checkedNames).toEqual(['a.iso', 'b.iso'])
    })

    it('checks a named entry only against that file, by base name', () => {
      const [match, mismatch] = verifyChecksums([entry(sha, './dir/a.iso'), entry(sha, 'b.iso')], results)
      expect(match.status).toBe('match')
      expect(mismatch).toMatchObject({ status: 'mismatch', matchedNames: [], checkedNames: ['b.iso'] })
    })

    it('reports a listed file that was not hashed', () => {
      expect(verifyChecksums([entry(sha, 'c.iso')], results)[0].status).toBe('not-hashed')
    })

    it('waits when the algorithm has not been computed', () => {
      expect(verifyChecksums([entry(VECTORS.abc.md5)], results)[0].status).toBe('pending')
      expect(verifyChecksums([entry(sha)], [])[0].status).toBe('pending')
    })

    it('flags hashes of unsupported length', () => {
      expect(verifyChecksums([entry('abcdef')], results)[0].status).toBe('unknown-algorithm')
    })
  })

  describe('findIdenticalFiles', () => {
    it('groups files with the same hash', () => {
      const groups = findIdenticalFiles([
        { name: 'a', hashes: { sha256: 'x' } },
        { name: 'b', hashes: { sha256: 'y' } },
        { name: 'c', hashes: { sha256: 'x' } },
      ])
      expect(groups).toEqual([['a', 'c']])
    })

    it('uses the strongest algorithm every file has', () => {
      const groups = findIdenticalFiles([
        { name: 'a', hashes: { md5: 'same', sha512: 'one' } },
        { name: 'b', hashes: { md5: 'same', sha512: 'two' } },
      ])
      expect(groups).toEqual([])
    })

    it('ignores files that are not hashed yet', () => {
      expect(findIdenticalFiles([{ name: 'a', hashes: { sha256: 'x' } }, { name: 'b', hashes: {} }])).toEqual([])
    })

    it('returns nothing when files share no algorithm', () => {
      expect(findIdenticalFiles([{ name: 'a', hashes: { md5: 'x' } }, { name: 'b', hashes: { sha1: 'x' } }])).toEqual([])
    })
  })
})
