<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTheme } from '../composables/useTheme'

const props = defineProps({
  size: { type: [Number, String], default: 38 },
  radius: { type: [Number, String], default: 10 }
})

const { t } = useI18n()
const { theme, toggle } = useTheme()

const toPx = (value) => (typeof value === 'number' ? `${value}px` : value)
const rootStyle = computed(() => ({
  '--tt-size': toPx(props.size),
  '--tt-radius': toPx(props.radius)
}))
const label = computed(() => (theme.value === 'dark' ? t('theme_light') : t('theme_dark')))
const title = computed(() => t('theme_toggle_label'))
</script>

<template>
  <button
    class="theme-toggle"
    type="button"
    :style="rootStyle"
    :title="title"
    :aria-label="label"
    @click="toggle"
  >
    <svg
      v-if="theme === 'dark'"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4.2" />
      <path d="M12 2.5v2.2M12 19.3v2.2M4.2 4.2l1.6 1.6M18.2 18.2l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.2 19.8l1.6-1.6M18.2 5.8l1.6-1.6" />
    </svg>
    <svg
      v-else
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5a8.5 8.5 0 1 0 10.7 10.7z" />
    </svg>
  </button>
</template>

<style scoped>
.theme-toggle {
  width: var(--tt-size, 38px);
  height: var(--tt-size, 38px);
  padding: 0;
  border-radius: var(--tt-radius, 10px);
  border: 1px solid var(--nm-line-gold);
  background: transparent;
  color: var(--nm-gold);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
  box-shadow: none;
  transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease, transform 0.2s ease;
}
.theme-toggle:hover {
  background: var(--nm-gold-soft);
  border-color: var(--nm-gold);
  color: var(--nm-gold);
  filter: none;
}
.theme-toggle:active {
  transform: scale(0.96);
}
.theme-toggle:focus-visible {
  outline: 2px solid var(--nm-gold);
  outline-offset: 2px;
}
.theme-toggle svg {
  display: block;
  width: 18px;
  height: 18px;
}
@media (prefers-reduced-motion: reduce) {
  .theme-toggle { transition: none; }
  .theme-toggle:active { transform: none; }
}
</style>
