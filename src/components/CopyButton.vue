<template>
  <v-btn
    icon
    :size="size"
    :variant="variant"
    :disabled="disabled || !text"
    :aria-label="label"
    @click="handleCopy">
    <v-icon :icon="icon" :size="iconSize"></v-icon>
    <v-tooltip activator="parent" location="top">{{ label }}</v-tooltip>
  </v-btn>
</template>

<script>
/**
 * CopyButton Component
 *
 * Icon button with tooltip that copies a text value to the clipboard via useClipboard.
 * The parent decides how to report the outcome (normally the shared snackbar): the
 * events carry useClipboard's standard messages, which the parent may replace.
 *
 * The button is the root element, so attributes the caller adds (class, flat, color,
 * data-testid, ...) reach the v-btn, and v-show works.
 *
 * @component
 * @example
 * <!-- Compact, in a list row (File Hash, password entries, TOTP) -->
 * <CopyButton
 *   :text="hash"
 *   label="Copy SHA-256"
 *   @copied="(msg) => showSnackbar(msg, 'success')"
 *   @error="(msg) => showSnackbar(msg, 'error')" />
 *
 * @example
 * <!-- Full size, next to a text field (Password Generator, TextInputWithActions) -->
 * <CopyButton :text="password" size="default" variant="elevated" flat icon-size="default" />
 *
 * @example
 * <!-- Another icon, custom message -->
 * <CopyButton :text="entry.username" icon="mdi-account" label="Copy username"
 *   @copied="emit('copy-success', 'Username copied')" />
 */
import { useClipboard } from '@/composables/useClipboard';

export default {
  name: 'CopyButton',
  props: {
    /**
     * Value to copy; the button is disabled while it is empty
     */
    text: {
      type: String,
      default: ''
    },
    /**
     * Tooltip and accessible name
     */
    label: {
      type: String,
      default: 'Copy to clipboard'
    },
    /**
     * Icon name
     */
    icon: {
      type: String,
      default: 'mdi-content-copy'
    },
    /**
     * Button size (x-small, small, default, large)
     */
    size: {
      type: String,
      default: 'small'
    },
    /**
     * Button variant (text, flat, elevated, tonal, outlined, plain)
     */
    variant: {
      type: String,
      default: 'text'
    },
    /**
     * Icon size in pixels, or a Vuetify size name such as 'default'
     */
    iconSize: {
      type: [String, Number],
      default: 18
    },
    /**
     * Disable the button even when there is text (e.g. while a value is being generated)
     */
    disabled: {
      type: Boolean,
      default: false
    }
  },
  emits: ['copied', 'error'],
  setup(props, { emit }) {
    const { copyToClipboard } = useClipboard();

    const handleCopy = async () => {
      await copyToClipboard(
        props.text,
        (message) => emit('copied', message),
        (message) => emit('error', message)
      );
    };

    return { handleCopy };
  }
};
</script>
