<script setup>
import { ref } from 'vue'

const props = defineProps({
  show: Boolean,
  title: { type: String, default: 'تایید' },
  message: { type: String, default: '' },
  confirmText: { type: String, default: 'بله، مطمئنم' },
  cancelText: { type: String, default: 'انصراف' },
  type: { type: String, default: 'warning' } // warning, danger, info
})

const emit = defineEmits(['confirm', 'cancel'])

const visible = ref(props.show)
</script>

<template>
  <Transition name="fade">
    <div v-if="show" class="confirm-overlay" @click.self="emit('cancel')">
      <div class="confirm-dialog glass" :class="type">
        <div class="confirm-icon">
          <!-- Warning Icon -->
          <svg v-if="type === 'warning'" viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="var(--nm-status-warning)" stroke-width="1.5">
            <path d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
          </svg>
          <!-- Danger Icon -->
          <svg v-else-if="type === 'danger'" viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="var(--nm-status-danger)" stroke-width="1.5">
            <circle cx="12" cy="12" r="10"/><path d="M12 8v4m0 4h.01"/>
          </svg>
          <!-- Info Icon -->
          <svg v-else viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="var(--nm-status-info)" stroke-width="1.5">
            <circle cx="12" cy="12" r="10"/><path d="M12 16v-4m0-4h.01"/>
          </svg>
        </div>

        <h3 class="confirm-title">{{ title }}</h3>
        <p class="confirm-message">{{ message }}</p>

        <div class="confirm-actions">
          <button class="confirm-btn cancel" @click="emit('cancel')">
            {{ cancelText }}
          </button>
          <button class="confirm-btn" :class="type" @click="emit('confirm')">
            {{ confirmText }}
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.confirm-overlay {
  position: fixed; inset: 0; background: var(--nm-overlay);
  display: flex; align-items: center; justify-content: center;
  z-index: 4000; padding: 20px; backdrop-filter: blur(4px);
}

.confirm-dialog {
  width: 100%; max-width: 420px; border-radius: 20px;
  padding: 32px 28px; text-align: center;
  background: var(--nm-bg-glass); border: 1px solid var(--nm-line);
  box-shadow: var(--nm-shadow);
}

.confirm-icon { margin-bottom: 16px; }

.confirm-title {
  font-size: 1.3rem; font-weight: 700; margin: 0 0 12px;
  color: var(--nm-text);
}

.confirm-message {
  font-size: 0.95rem; color: var(--nm-text-dim);
  line-height: 1.7; margin: 0 0 24px;
}

.confirm-actions {
  display: flex; gap: 12px; justify-content: center;
}

.confirm-btn {
  padding: 12px 28px; border-radius: 12px; border: none;
  font-size: 0.95rem; font-weight: 600; cursor: pointer;
  transition: all 0.2s ease; font-family: inherit; min-width: 120px;
}

.confirm-btn.cancel {
  background: var(--nm-bg-input); color: var(--nm-text-dim);
  border: 1px solid var(--nm-line);
}
.confirm-btn.cancel:hover { background: var(--nm-bg-hover); }

.confirm-btn.warning {
  background: var(--nm-warning-btn-gradient); color: var(--nm-on-accent-text);
}
.confirm-btn.warning:hover { transform: translateY(-1px); box-shadow: 0 4px 15px color-mix(in srgb, var(--nm-status-warning) 40%, transparent); }

.confirm-btn.danger {
  background: var(--nm-danger-btn-gradient); color: var(--nm-on-accent-text);
}
.confirm-btn.danger:hover { transform: translateY(-1px); box-shadow: 0 4px 15px color-mix(in srgb, var(--nm-status-danger) 40%, transparent); }

.confirm-btn.info {
  background: var(--nm-info-btn-gradient); color: var(--nm-on-accent-text);
}

.fade-enter-from, .fade-leave-to { opacity: 0; }
.fade-enter-active, .fade-leave-active { transition: opacity 0.2s ease; }
</style>