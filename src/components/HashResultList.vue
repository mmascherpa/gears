<template>
  <div class="hash-result-list" :data-testid="testId">
    <div
      v-for="algorithm in rows"
      :key="algorithm.id"
      class="hash-row"
      :class="rowClass(algorithm.id)"
      :data-testid="testId ? `${testId}-${algorithm.id}` : undefined">
      <v-chip
        size="small"
        label
        variant="tonal"
        :color="algorithm.legacy ? 'warning' : 'primary'"
        class="hash-label">
        {{ algorithm.label }}
      </v-chip>

      <code v-if="hashes[algorithm.id]" class="hash-value" data-testid="hash-value">{{ hashes[algorithm.id] }}</code>
      <span v-else class="hash-value text-medium-emphasis">{{ pendingText }}</span>

      <v-icon
        v-if="statusIcon(algorithm.id)"
        :icon="statusIcon(algorithm.id).icon"
        :color="statusIcon(algorithm.id).color"
        :aria-label="statusIcon(algorithm.id).label"
        size="small"
        class="ml-1"></v-icon>

      <CopyButton
        :text="hashes[algorithm.id] || ''"
        :label="`Copy ${algorithm.label}`"
        @copied="$emit('copied', $event)"
        @error="$emit('error', $event)" />
    </div>
  </div>
</template>

<script>
/**
 * HashResultList Component
 *
 * One row per hash algorithm: algorithm label (legacy algorithms in warning colour),
 * the digest in monospace, an optional match/mismatch mark and a copy button.
 * Used for both text and file results in the File Hash tool.
 *
 * @component
 * @example
 * <HashResultList
 *   :algorithms="['sha256', 'md5']"
 *   :hashes="{ sha256: 'ba78…', md5: '9001…' }"
 *   :matched="['sha256']"
 *   @copied="(msg) => showSnackbar(msg, 'success')" />
 */
import { computed } from 'vue';
import { getAlgorithm, orderAlgorithmIds } from '@/utils/hashing';
import CopyButton from './CopyButton.vue';

export default {
  name: 'HashResultList',
  components: {
    CopyButton
  },
  props: {
    /**
     * Algorithm ids to show, one row each
     */
    algorithms: {
      type: Array,
      required: true
    },
    /**
     * Computed digests: { algorithmId: hex }. Missing ids show pendingText.
     */
    hashes: {
      type: Object,
      default: () => ({})
    },
    /**
     * Algorithm ids whose digest matches an expected hash
     */
    matched: {
      type: Array,
      default: () => []
    },
    /**
     * Algorithm ids whose digest differs from an expected hash
     */
    mismatched: {
      type: Array,
      default: () => []
    },
    /**
     * Shown in place of a digest that is not computed yet
     */
    pendingText: {
      type: String,
      default: 'Computing…'
    },
    /**
     * data-testid prefix for the list and its rows
     */
    testId: {
      type: String,
      default: undefined
    }
  },
  emits: ['copied', 'error'],
  setup(props) {
    const rows = computed(() => orderAlgorithmIds(props.algorithms).map(getAlgorithm));

    const statusIcon = (id) => {
      if (props.matched.includes(id)) {
        return { icon: 'mdi-check-circle', color: 'success', label: 'Matches expected hash' };
      }
      if (props.mismatched.includes(id)) {
        return { icon: 'mdi-close-circle', color: 'error', label: 'Does not match expected hash' };
      }
      return null;
    };

    const rowClass = (id) => ({
      'hash-row--match': props.matched.includes(id),
      'hash-row--mismatch': props.mismatched.includes(id)
    });

    return { rows, rowClass, statusIcon };
  }
};
</script>

<style scoped>
.hash-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border-radius: 4px;
}

.hash-row--match {
  background: rgba(var(--v-theme-success), 0.12);
}

.hash-row--mismatch {
  background: rgba(var(--v-theme-error), 0.12);
}

.hash-label {
  flex: 0 0 76px;
  justify-content: center;
}

.hash-value {
  flex: 1 1 auto;
  min-width: 0;
  font-family: var(--font-mono);
  font-size: 0.875rem;
  word-break: break-all;
  background: none;
  padding: 0;
}
</style>
