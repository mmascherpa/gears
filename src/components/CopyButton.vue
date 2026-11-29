<template>
  <v-tooltip :text="label" location="top">
    <template v-slot:activator="{ props: tooltipProps }">
      <v-btn
        v-bind="tooltipProps"
        icon
        :size="size"
        variant="text"
        :disabled="!text"
        :aria-label="label"
        :data-testid="testId"
        @click="handleCopy">
        <v-icon icon="mdi-content-copy" :size="iconSize"></v-icon>
      </v-btn>
    </template>
  </v-tooltip>
</template>

<script>
/**
 * CopyButton Component
 *
 * Icon button with tooltip that copies a value to the clipboard via useClipboard.
 * The parent decides how to report the outcome (normally the shared snackbar).
 *
 * @component
 * @example
 * <CopyButton
 *   :text="hash"
 *   label="Copy SHA-256"
 *   @copied="(msg) => showSnackbar(msg, 'success')"
 *   @error="(msg) => showSnackbar(msg, 'error')" />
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
     * Button size (x-small, small, default, large)
     */
    size: {
      type: String,
      default: 'small'
    },
    /**
     * Icon size in pixels
     */
    iconSize: {
      type: [String, Number],
      default: 18
    },
    /**
     * data-testid for E2E tests
     */
    testId: {
      type: String,
      default: undefined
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
