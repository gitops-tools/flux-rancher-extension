<script setup lang="ts">
import { computed } from 'vue';
import { escapeHtml } from '@shell/utils/string';
import { useTranslation } from '../utils/i18n';
import { Json, Verification } from '../utils/flux';

// `value` is the sortable string the table passes; the row carries the full detail.
const props = defineProps<{ row: Json; value?: string }>();

const t = useTranslation();
const info = computed<Verification | undefined>(() => props.row?.fluxVerification);
const verified = computed(() => info.value?.state === 'verified');
const visible = computed(() => !!info.value && info.value.state !== 'none');

const label = computed(() => (info.value ? t(`flux.verification.${ info.value.state }`) : ''));

/** Tooltip lines. The tooltip renders sanitised HTML, so every value is escaped first. */
const lines = computed(() => {
  const v = info.value;

  if (!v) {
    return [];
  }

  return [
    label.value,
    v.message,
    v.method ? t('flux.verification.method', { method: v.method }) : '',
    v.fingerprint ? t('flux.verification.fingerprint', { fingerprint: v.fingerprint }) : ''
  ].filter(Boolean);
});

const tooltip = computed(() => ({
  content:  lines.value.map((l) => escapeHtml(l)).join('<br>').replace(/\n\s*/g, '<br>'),
  triggers: ['hover', 'touch', 'focus']
}));

const ariaLabel = computed(() => lines.value.join('. '));
</script>

<template>
  <span
    v-if="visible"
    v-clean-tooltip="tooltip"
    class="flux-verified"
    role="img"
    tabindex="0"
    :aria-label="ariaLabel"
  >
    <i
      class="icon"
      :class="verified ? 'icon-checkmark text-success' : 'icon-warning text-error'"
    />
  </span>
  <span
    v-else
    class="text-muted"
  >&mdash;</span>
</template>
