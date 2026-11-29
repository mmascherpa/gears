import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import CopyButton from '@/components/CopyButton.vue'

describe('CopyButton.vue', () => {
  let vuetify

  beforeEach(() => {
    vuetify = createVuetify({ components, directives })
    navigator.clipboard.writeText = vi.fn(() => Promise.resolve())
  })

  const createWrapper = (props = {}) => mount(CopyButton, {
    props: { text: 'abc123', ...props },
    global: { plugins: [vuetify] },
  })

  it('copies its text and emits copied', async () => {
    const wrapper = createWrapper()
    await wrapper.find('button').trigger('click')
    await flushPromises()

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('abc123')
    expect(wrapper.emitted('copied')).toEqual([['✓ Copied to clipboard!']])
  })

  it('emits error when the clipboard refuses', async () => {
    navigator.clipboard.writeText = vi.fn(() => Promise.reject(new Error('denied')))
    const wrapper = createWrapper()
    await wrapper.find('button').trigger('click')
    await flushPromises()

    expect(wrapper.emitted('error')).toEqual([['❌ Failed to copy to clipboard']])
    expect(wrapper.emitted('copied')).toBeUndefined()
  })

  it('uses the label as accessible name', () => {
    const wrapper = createWrapper({ label: 'Copy SHA-256' })
    expect(wrapper.find('button').attributes('aria-label')).toBe('Copy SHA-256')
  })

  it('is disabled while there is nothing to copy', () => {
    const wrapper = createWrapper({ text: '' })
    expect(wrapper.find('button').attributes('disabled')).toBeDefined()
  })

  it('sets the test id', () => {
    const wrapper = createWrapper({ testId: 'copy-me' })
    expect(wrapper.find('[data-testid="copy-me"]').exists()).toBe(true)
  })
})
