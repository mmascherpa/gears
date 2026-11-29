/**
 * Tests for TotpDisplay.vue: the copy button.
 * useTotp is replaced by refs the test controls, so the code and its state are
 * deterministic (code generation itself is covered by the useTotp and totp tests).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { ref } from 'vue';
import { createVuetify } from 'vuetify';
import * as components from 'vuetify/components';
import * as directives from 'vuetify/directives';
import TotpDisplay from '@/components/TotpDisplay.vue';

const totp = {};

vi.mock('@/composables/useTotp', () => ({
  useTotp: () => totp
}));

describe('TotpDisplay.vue', () => {
  let vuetify;

  beforeEach(() => {
    vuetify = createVuetify({ components, directives });
    Object.assign(totp, {
      code: ref('123456'),
      timeRemaining: ref(20),
      isGenerating: ref(false),
      isValid: ref(true),
      error: ref(null),
      start: vi.fn(),
      stop: vi.fn()
    });
    navigator.clipboard.writeText = vi.fn(() => Promise.resolve());
  });

  const createWrapper = () => mount(TotpDisplay, {
    props: { secret: 'JBSWY3DPEHPK3PXP' },
    global: { plugins: [vuetify] }
  });

  const copyButton = (wrapper) => wrapper.get('button[aria-label="Copy 2FA code"]');

  it('shows the code split in two groups', () => {
    expect(createWrapper().get('.totp-code').text()).toBe('123 456');
  });

  it('copies the code and emits copy-success', async () => {
    const wrapper = createWrapper();
    await copyButton(wrapper).trigger('click');
    await flushPromises();

    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('123456');
    expect(wrapper.emitted('copy-success')).toEqual([['2FA code copied']]);
  });

  it('emits copy-error with the message when the clipboard refuses', async () => {
    navigator.clipboard.writeText = vi.fn(() => Promise.reject(new Error('denied')));
    const wrapper = createWrapper();
    await copyButton(wrapper).trigger('click');
    await flushPromises();

    expect(wrapper.emitted('copy-error')).toEqual([['❌ Failed to copy to clipboard']]);
    expect(wrapper.emitted('copy-success')).toBeUndefined();
  });

  it('has nothing to copy while the code is the placeholder', () => {
    totp.code.value = '------';
    expect(copyButton(createWrapper()).attributes('disabled')).toBeDefined();
  });

  it('is disabled while the secret is invalid', () => {
    totp.isValid.value = false;
    expect(copyButton(createWrapper()).attributes('disabled')).toBeDefined();
  });

  it('is disabled while a code is being generated', () => {
    totp.isGenerating.value = true;
    expect(copyButton(createWrapper()).attributes('disabled')).toBeDefined();
  });

  it('is enabled for a valid code', () => {
    expect(copyButton(createWrapper()).attributes('disabled')).toBeUndefined();
  });
});
