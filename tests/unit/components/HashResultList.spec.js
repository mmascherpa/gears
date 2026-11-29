import { describe, it, expect, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import HashResultList from '@/components/HashResultList.vue'
import CopyButton from '@/components/CopyButton.vue'

describe('HashResultList.vue', () => {
  let vuetify

  beforeEach(() => {
    vuetify = createVuetify({ components, directives })
  })

  const createWrapper = (props = {}) => mount(HashResultList, {
    props: { algorithms: ['sha256'], ...props },
    global: { plugins: [vuetify] },
  })

  it('shows one row per algorithm in display order', () => {
    const wrapper = createWrapper({ algorithms: ['sha512', 'md5'], testId: 'list' })
    const rows = wrapper.findAll('.hash-row')
    expect(rows.map((row) => row.find('.hash-label').text())).toEqual(['MD5', 'SHA-512'])
    expect(rows[0].attributes('data-testid')).toBe('list-md5')
  })

  it('shows computed digests and pending text for the rest', () => {
    const wrapper = createWrapper({ algorithms: ['md5', 'sha256'], hashes: { sha256: 'abc' }, pendingText: 'Cancelled' })
    const values = wrapper.findAll('.hash-value').map((v) => v.text())
    expect(values).toEqual(['Cancelled', 'abc'])
    expect(wrapper.findAll('[data-testid="hash-value"]')).toHaveLength(1)
  })

  it('colours legacy algorithms as warnings', () => {
    const wrapper = createWrapper({ algorithms: ['md5', 'sha256'] })
    const chips = wrapper.findAll('.hash-label')
    expect(chips[0].classes()).toContain('text-warning')
    expect(chips[1].classes()).toContain('text-primary')
  })

  it('marks matched and mismatched rows', () => {
    const wrapper = createWrapper({
      algorithms: ['md5', 'sha256'],
      hashes: { md5: 'a', sha256: 'b' },
      matched: ['sha256'],
      mismatched: ['md5'],
    })
    const [md5Row, shaRow] = wrapper.findAll('.hash-row')
    expect(md5Row.classes()).toContain('hash-row--mismatch')
    expect(shaRow.classes()).toContain('hash-row--match')
    expect(shaRow.find('[aria-label="Matches expected hash"]').exists()).toBe(true)
    expect(md5Row.find('[aria-label="Does not match expected hash"]').exists()).toBe(true)
  })

  it('gives each row a copy button for its digest and forwards its events', async () => {
    const wrapper = createWrapper({ hashes: { sha256: 'abc' } })
    const copy = wrapper.findComponent(CopyButton)
    expect(copy.props()).toMatchObject({ text: 'abc', label: 'Copy SHA-256' })

    copy.vm.$emit('copied', 'done')
    copy.vm.$emit('error', 'failed')
    expect(wrapper.emitted('copied')).toEqual([['done']])
    expect(wrapper.emitted('error')).toEqual([['failed']])
  })
})
