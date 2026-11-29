<template>
  <div class="totp-display" v-if="secret">
    <div class="d-flex align-center">
      <!-- TOTP Code Display -->
      <span
        class="totp-code text-h6 font-weight-bold mr-2"
        :class="{ 'text-error': timeRemaining <= 5 }"
      >
        {{ formattedCode }}
      </span>

      <!-- Countdown Progress Circle -->
      <v-progress-circular
        :model-value="(timeRemaining / 30) * 100"
        :size="28"
        :width="3"
        :color="timeRemaining <= 5 ? 'error' : 'primary'"
        class="mr-2"
      >
        <span class="text-caption">{{ timeRemaining }}</span>
      </v-progress-circular>

      <!-- Copy Button (nothing to copy while the code is the placeholder) -->
      <CopyButton
        :text="copyableCode"
        label="Copy 2FA code"
        :disabled="!isValid || isGenerating"
        @copied="emit('copy-success', '2FA code copied')"
        @error="(msg) => emit('copy-error', msg)"
      />
    </div>

    <!-- Error Message -->
    <div v-if="error" class="text-caption text-error mt-1">
      {{ error }}
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, toRef } from 'vue';
import { useTotp } from '@/composables/useTotp';
import CopyButton from '@/components/CopyButton.vue';

const props = defineProps({
  secret: {
    type: String,
    default: ''
  }
});

const emit = defineEmits(['copy-success', 'copy-error']);

// Create a reactive ref from the prop for useTotp
const secretRef = toRef(props, 'secret');

// Use the TOTP composable
const {
  code,
  timeRemaining,
  isGenerating,
  isValid,
  error,
  start,
  stop
} = useTotp(secretRef);

// Format code with space in middle for readability (123 456)
const formattedCode = computed(() => {
  if (code.value.length === 6) {
    return `${code.value.slice(0, 3)} ${code.value.slice(3)}`;
  }
  return code.value;
});

// The code to copy, or '' while it is the '------' placeholder
const copyableCode = computed(() => (code.value === '------' ? '' : code.value));

// Watch for secret changes to start/stop timer
watch(
  () => props.secret,
  (newSecret) => {
    if (newSecret) {
      start();
    } else {
      stop();
    }
  },
  { immediate: false }
);

// Start timer on mount if secret is provided
onMounted(() => {
  if (props.secret) {
    start();
  }
});

// Stop timer on unmount
onBeforeUnmount(() => {
  stop();
});
</script>

<style scoped>
.totp-display {
  min-height: 36px;
}

.totp-code {
  font-family: 'Courier New', Courier, monospace;
  letter-spacing: 2px;
  transition: color 0.3s ease;
}
</style>
