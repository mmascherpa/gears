import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h, withDirectives, vShow } from 'vue'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { md2 } from 'vuetify/blueprints'
import { VBtn, VIcon, VToolbar } from 'vuetify/components'
import CopyButton from '@/components/CopyButton.vue'

describe('CopyButton.vue', () => {
  let vuetify

  beforeEach(() => {
    // Same blueprint and VBtn defaults as src/main.js, so rendered classes match the app
    vuetify = createVuetify({
      components,
      directives,
      blueprint: md2,
      defaults: { VBtn: { variant: 'elevated', elevation: 2 } },
    })
    navigator.clipboard.writeText = vi.fn(() => Promise.resolve())
  })

  const mountWith = (render) => mount(defineComponent({ render }), {
    global: { plugins: [vuetify] },
  })

  const createWrapper = (props = {}, attrs = {}) => mountWith(() => h(CopyButton, { text: 'abc123', ...props, ...attrs }))

  describe('behaviour', () => {
    it('copies its text and emits copied', async () => {
      const onCopied = vi.fn()
      const wrapper = createWrapper({ onCopied })
      await wrapper.find('button').trigger('click')
      await flushPromises()

      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('abc123')
      expect(onCopied).toHaveBeenCalledWith('✓ Copied to clipboard!')
    })

    it('emits error when the clipboard refuses', async () => {
      navigator.clipboard.writeText = vi.fn(() => Promise.reject(new Error('denied')))
      const onCopied = vi.fn()
      const onError = vi.fn()
      const wrapper = createWrapper({ onCopied, onError })
      await wrapper.find('button').trigger('click')
      await flushPromises()

      expect(onError).toHaveBeenCalledWith('❌ Failed to copy to clipboard')
      expect(onCopied).not.toHaveBeenCalled()
    })

    it('uses the label as accessible name', () => {
      expect(createWrapper({ label: 'Copy SHA-256' }).find('button').attributes('aria-label')).toBe('Copy SHA-256')
    })

    it('is disabled while there is nothing to copy', () => {
      expect(createWrapper({ text: '' }).find('button').attributes('disabled')).toBeDefined()
    })

    it('can be disabled while there is text', () => {
      expect(createWrapper({ disabled: true }).find('button').attributes('disabled')).toBeDefined()
    })
  })

  describe('as a building block', () => {
    it('passes class, data-testid and v-btn props such as flat and color to the button', () => {
      const button = createWrapper({}, { class: 'ml-2', 'data-testid': 'copy-me', flat: true, color: 'secondary' }).find('button')
      expect(button.classes()).toEqual(expect.arrayContaining(['ml-2', 'v-btn--flat', 'text-secondary']))
      expect(button.attributes('data-testid')).toBe('copy-me')
    })

    it('is hidden by v-show', () => {
      const wrapper = mountWith(() => withDirectives(h(CopyButton, { text: 'x' }), [[vShow, false]]))
      expect(wrapper.find('button').attributes('style')).toContain('display: none')
    })

    it('runs an extra click listener from the caller as well as copying', async () => {
      const onClick = vi.fn()
      const wrapper = createWrapper({}, { onClick })
      await wrapper.find('button').trigger('click')
      await flushPromises()
      expect(onClick).toHaveBeenCalledTimes(1)
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith('abc123')
    })
  })

  /**
   * Each formerly hand-built copy button, rendered with the props it used, in the
   * parent that changes its defaults (v-toolbar sets VBtn variant="text"), against
   * the CopyButton configuration that replaced it. The button and icon must render
   * identically. QrCodeGenerator is not listed: it copies an image with a labelled
   * block button, which is not this component's job.
   */
  describe('fits the existing hand-built copy buttons', () => {
    const SITES = [
      {
        site: 'TextInputWithActions (Base64, Encrypt, Decrypt)',
        legacy: { btn: { flat: true, icon: true }, icon: {} },
        replacement: { size: 'default', variant: 'elevated', iconSize: 'default', flat: true },
      },
      {
        site: 'PasswordGenerator',
        legacy: { btn: { flat: true, icon: true }, icon: {} },
        replacement: { size: 'default', variant: 'elevated', iconSize: 'default', flat: true },
      },
      {
        // In a v-toolbar, so the old button was variant="text"; CopyButton's default matches
        site: 'HexViewer (Copy as Hex)',
        legacy: { btn: { icon: true, size: 'small' }, icon: {} },
        replacement: { iconSize: 'default', label: 'Copy as Hex' },
        parent: (child) => h(VToolbar, { flat: true, color: 'primary', density: 'compact' }, () => child()),
      },
      {
        site: 'PasswordEntryCard (password)',
        legacy: { btn: { icon: true, size: 'small', variant: 'text' }, icon: { size: 18 } },
        replacement: { label: 'Copy password' },
      },
      {
        site: 'PasswordEntryCard (username)',
        legacy: { btn: { icon: true, size: 'small', variant: 'text' }, icon: { size: 18 }, iconName: 'mdi-account' },
        replacement: { label: 'Copy username', icon: 'mdi-account' },
      },
      {
        site: 'TotpDisplay',
        legacy: { btn: { icon: true, size: 'small', variant: 'text' }, icon: { size: 18 } },
        replacement: { label: 'Copy 2FA code' },
      },
    ]

    for (const { site, legacy, replacement, parent = (child) => child() } of SITES) {
      it(`renders like ${site}`, () => {
        const iconName = legacy.iconName || 'mdi-content-copy'
        const before = mountWith(() => parent(() => h(VBtn, legacy.btn, () => h(VIcon, { icon: iconName, ...legacy.icon }))))
        const after = mountWith(() => parent(() => h(CopyButton, { text: 'x', ...replacement })))

        const [oldBtn, newBtn] = [before.find('button'), after.find('button')]
        expect(newBtn.classes()).toEqual(oldBtn.classes())
        expect(newBtn.find('.v-icon').classes()).toEqual(oldBtn.find('.v-icon').classes())
        expect(newBtn.find('.v-icon').attributes('style')).toEqual(oldBtn.find('.v-icon').attributes('style'))
      })
    }
  })
})
