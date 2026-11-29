import { describe, it, expect } from 'vitest'
import { encodeTextToBase64, decodeBase64ToText } from '@/utils/base64Text'

describe('base64Text', () => {
  describe('encodeTextToBase64', () => {
    it('encodes ASCII like btoa', () => {
      expect(encodeTextToBase64('Hello, World!')).toBe('SGVsbG8sIFdvcmxkIQ==')
    })

    it('encodes accented characters as UTF-8 (matches the base64 CLI)', () => {
      expect(encodeTextToBase64('é')).toBe('w6k=')
    })

    it('encodes characters outside Latin-1 instead of throwing', () => {
      expect(encodeTextToBase64('中文 🔒')).toBe(Buffer.from('中文 🔒', 'utf-8').toString('base64'))
    })

    it('handles input larger than one conversion chunk', () => {
      const text = 'ü'.repeat(100000)
      expect(encodeTextToBase64(text)).toBe(Buffer.from(text, 'utf-8').toString('base64'))
    })

    it('encodes the empty string', () => {
      expect(encodeTextToBase64('')).toBe('')
    })
  })

  describe('decodeBase64ToText', () => {
    it('decodes UTF-8 text', () => {
      expect(decodeBase64ToText('w6kg5Lit')).toBe('é 中')
    })

    it('round-trips arbitrary Unicode', () => {
      const text = '!@#$ é 中文 العربية 🔒\n\t'
      expect(decodeBase64ToText(encodeTextToBase64(text))).toBe(text)
    })

    it('falls back to one character per byte for non-UTF-8 data', () => {
      // 0xFF 0xFE is not valid UTF-8
      expect(decodeBase64ToText('//4=')).toBe('ÿþ')
    })

    it('throws for invalid Base64', () => {
      expect(() => decodeBase64ToText('not base64!!')).toThrow()
    })
  })
})
