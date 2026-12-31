<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { storeToRefs } from 'pinia'
import { useRouter } from 'vue-router'
import { useNotifications } from '../../stores/notifications'
import { NOTIF_TABS, notifMeta } from '../../utils/notifications'
import { timeAgo, formatDateTime } from '../../utils/relativeTime'

const router = useRouter()
const notifStore = useNotifications()
const {
  list, total, page, limit, totalPages, filters,
  listLoading, listError, unreadCount, counts, totalAll,
} = storeToRefs(notifStore)

const toFa = (n) => Number(n || 0).toLocaleString('fa-IR')

/* ───────── تب‌ها ───────── */
const tabs = computed(() => [
  { key: '', label: 'همه', count: unreadCount.value || 0 },
  ...NOTIF_TABS.map((t) => ({ key: t.key, label: t.label, count: counts.value?.[t.key] || 0 })),
])

const setTab = (key) => {
  if (filters.value.type === key) return
  notifStore.setFilter({ type: key })
}

/* ───────── جستجو (با تأخیر) ───────── */
const searchInput = ref(filters.value.q || '')
let searchTimer = null
watch(searchInput, (value) => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    const next = value.trim()
    if ((filters.value.q || '') === next) return
    notifStore.setFilter({ q: next })
  }, 350)
})

const clearSearch = () => {
  searchInput.value = ''
}

const toggleUnreadOnly = () => {
  notifStore.setFilter({ unread: !filters.value.unread })
}

/* ───────── عملیات ───────── */
const refresh = () => notifStore.fetchList()

const markAll = () => notifStore.markAllAsRead()

const openNotification = (n) => {
  if (!n.isRead) notifStore.markAsRead(n._id)
  if (n.link) router.push(n.link)
}

const toggleRead = (n) => {
  if (n.isRead) notifStore.markAsUnread(n._id)
  else notifStore.markAsRead(n._id)
}

/* حذف تک‌مرحله‌ای با تأیید دوباره‌کلیک */
const confirmDeleteId = ref(null)
let confirmDeleteTimer = null
const askDelete = (id) => {
  if (confirmDeleteId.value === id) {
    clearTimeout(confirmDeleteTimer)
    confirmDeleteId.value = null
    notifStore.deleteNotification(id)
    return
  }
  confirmDeleteId.value = id
  clearTimeout(confirmDeleteTimer)
  confirmDeleteTimer = setTimeout(() => { confirmDeleteId.value = null }, 3000)
}

/* حذف همهٔ خوانده‌شده‌ها با تأیید دوباره‌کلیک */
const readCount = computed(() => Math.max(0, (totalAll.value || 0) - (unreadCount.value || 0)))
const confirmClearRead = ref(false)
let confirmClearTimer = null
const askClearRead = async () => {
  if (!readCount.value) return
  if (!confirmClearRead.value) {
    confirmClearRead.value = true
    clearTimeout(confirmClearTimer)
    confirmClearTimer = setTimeout(() => { confirmClearRead.value = false }, 3500)
    return
  }
  clearTimeout(confirmClearTimer)
  confirmClearRead.value = false
  await notifStore.clearRead()
  if (page.value !== 1) notifStore.goToPage(1)
}

/* ───────── صفحه‌بندی ───────── */
const visiblePages = computed(() => {
  const t = totalPages.value
  const c = page.value
  if (t <= 7) return Array.from({ length: t }, (_, i) => i + 1)
  const list = [1]
  if (c > 3) list.push('...')
  for (let i = Math.max(2, c - 1); i <= Math.min(t - 1, c + 1); i++) list.push(i)
  if (c < t - 2) list.push('...')
  list.push(t)
  return list
})

const rangeStart = computed(() => (total.value === 0 ? 0 : (page.value - 1) * limit.value + 1))
const rangeEnd = computed(() => Math.min(page.value * limit.value, total.value))

/* ───────── چرخه عمر و به‌روزرسانی خودکار ───────── */
let pollTimer = null
let clockTimer = null
const clockTick = ref(Date.now())
onMounted(() => {
  notifStore.initList()
  pollTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible' && !listLoading.value) {
      notifStore.fetchList({ silent: true })
    }
  }, 60000)
  clockTimer = window.setInterval(() => { clockTick.value = Date.now() }, 30000)
})

onUnmounted(() => {
  clearTimeout(searchTimer)
  clearTimeout(confirmDeleteTimer)
  clearTimeout(confirmClearTimer)
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null }
  if (clockTimer) { clearInterval(clockTimer); clockTimer = null }
})
</script>

<template>
  <div class="admin-notifications">
    <div class="page-header">
      <div>
        <h1 class="page-title">اعلان‌ها</h1>
        <p class="page-subtitle">سفارش‌ها، تیکت‌ها، دیدگاه‌ها و ثبت‌نام‌های جدید — همه در یک‌جا</p>
      </div>
      <div class="header-actions">
        <button type="button" class="ghost-btn" :disabled="listLoading" @click="refresh">
          <svg :class="{ spin: listLoading }" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 12a9 9 0 1 1-2.64-6.36 M21 3v6h-6" />
          </svg>
          به‌روزرسانی
        </button>
        <button v-if="unreadCount > 0" type="button" class="gold-btn" @click="markAll">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M2 12l5 5L14 7 M13 17l2 2 7-9" />
          </svg>
          خواندن همه
        </button>
      </div>
    </div>

    <div class="panel">
      <!-- تب‌ها -->
      <div class="tabs-wrap">
        <div class="tabs">
          <button
            v-for="tab in tabs"
            :key="tab.key || 'all'"
            type="button"
            class="tab"
            :class="{ active: filters.type === tab.key }"
            @click="setTab(tab.key)"
          >
            {{ tab.label }}
            <span v-if="tab.count > 0" class="tab-count">{{ toFa(tab.count) }}</span>
          </button>
        </div>
      </div>

      <!-- نوار ابزار -->
      <div class="toolbar">
        <div class="search-box">
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input v-model="searchInput" type="text" placeholder="جستجو در عنوان یا متن اعلان‌ها..." />
          <button v-if="searchInput" type="button" class="search-clear" aria-label="پاک کردن جستجو" @click="clearSearch">✕</button>
        </div>

        <button type="button" class="filter-chip" :class="{ on: filters.unread }" @click="toggleUnreadOnly">
          <span class="chip-dot"></span>
          فقط خوانده‌نشده‌ها
          <span v-if="unreadCount > 0" class="chip-count">{{ toFa(unreadCount) }}</span>
        </button>

        <span class="result-count">{{ toFa(total) }} اعلان</span>
      </div>

      <!-- حالت‌ها -->
      <div v-if="listLoading && !list.length" class="state-box">
        <span class="spinner"></span>
        <span>در حال بارگذاری اعلان‌ها...</span>
      </div>

      <div v-else-if="listError && !list.length" class="state-box error">
        <p>{{ listError }}</p>
        <button type="button" class="gold-btn small" @click="refresh">تلاش مجدد</button>
      </div>

      <div v-else-if="!list.length" class="state-box empty">
        <span class="empty-ico">
          <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9 M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
        </span>
        <p class="empty-title">اعلانی یافت نشد</p>
        <span class="empty-hint">
          {{ filters.q || filters.type || filters.unread ? 'با فیلترها یا جستجوی فعلی اعلانی مطابقت ندارد.' : 'هنوز رویدادی ثبت نشده است؛ با ثبت سفارش، تیکت، دیدگاه یا ثبت‌نام، اعلان‌ها اینجا نمایش داده می‌شوند.' }}
        </span>
      </div>

      <!-- لیست -->
      <div v-else class="notif-rows" :class="{ refreshing: listLoading }">
        <article
          v-for="n in list"
          :key="n._id"
          class="notif-row"
          :class="{ unread: !n.isRead, clickable: !!n.link }"
          @click="n.link && openNotification(n)"
        >
          <span class="row-ico" :style="{ color: notifMeta(n.type).color, background: notifMeta(n.type).bg }">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path :d="notifMeta(n.type).icon" />
            </svg>
          </span>

          <div class="row-main">
            <div class="row-head">
              <span v-if="!n.isRead" class="unread-dot" aria-label="خوانده‌نشده"></span>
              <span class="row-title">{{ n.title }}</span>
              <span class="row-type" :style="{ color: notifMeta(n.type).color, background: notifMeta(n.type).bg }">
                {{ notifMeta(n.type).singular }}
              </span>
              <span class="row-time" :title="formatDateTime(n.createdAt)">{{ timeAgo(n.createdAt, clockTick + notifStore.serverOffset) }}</span>
            </div>
            <p class="row-message">{{ n.message }}</p>
            <span class="row-date">{{ formatDateTime(n.createdAt) }}</span>
          </div>

          <div class="row-actions" @click.stop>
            <button
              v-if="n.link"
              type="button"
              class="row-btn open"
              title="مشاهده"
              @click="openNotification(n)"
            >
              <span>مشاهده</span>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>

            <button
              type="button"
              class="row-btn icon"
              :title="n.isRead ? 'علامت‌گذاری به‌عنوان خوانده‌نشده' : 'علامت‌گذاری به‌عنوان خوانده‌شده'"
              :aria-label="n.isRead ? 'خوانده‌نشده' : 'خوانده‌شده'"
              @click="toggleRead(n)"
            >
              <svg v-if="n.isRead" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M8.5 12.5l2.5 2.5 4.5-5" />
              </svg>
              <svg v-else viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <circle cx="12" cy="12" r="3" fill="currentColor" stroke="none" />
              </svg>
            </button>

            <button
              type="button"
              class="row-btn icon danger"
              :class="{ confirming: confirmDeleteId === n._id }"
              :title="confirmDeleteId === n._id ? 'برای حذف دوباره کلیک کنید' : 'حذف اعلان'"
              :aria-label="'حذف اعلان'"
              @click="askDelete(n._id)"
            >
              <span v-if="confirmDeleteId === n._id" class="confirm-text">حذف؟</span>
              <svg v-else viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6 M10 11v6 M14 11v6" />
              </svg>
            </button>
          </div>
        </article>
      </div>

      <!-- صفحه‌بندی -->
      <div v-if="total > limit" class="pagination">
        <span class="page-range">نمایش {{ toFa(rangeStart) }} تا {{ toFa(rangeEnd) }} از {{ toFa(total) }}</span>
        <div class="pager">
          <button type="button" class="page-btn" :disabled="page <= 1" @click="notifStore.goToPage(page - 1)">قبلی</button>
          <template v-for="(p, i) in visiblePages" :key="i">
            <span v-if="p === '...'" class="page-dots">…</span>
            <button
              v-else
              type="button"
              class="page-btn num"
              :class="{ active: p === page }"
              @click="notifStore.goToPage(p)"
            >{{ toFa(p) }}</button>
          </template>
          <button type="button" class="page-btn" :disabled="page >= totalPages" @click="notifStore.goToPage(page + 1)">بعدی</button>
        </div>
      </div>
    </div>

    <!-- حذف خوانده‌شده‌ها -->
    <div class="footer-row">
      <button
        type="button"
        class="ghost-btn danger"
        :class="{ confirming: confirmClearRead }"
        :disabled="readCount === 0"
        @click="askClearRead"
      >
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M3 6h18 M8 6V4h8v2 M19 6l-1 14H6L5 6" />
        </svg>
        {{ confirmClearRead ? 'برای تأیید دوباره کلیک کنید' : `حذف اعلان‌های خوانده‌شده${readCount ? ' (' + toFa(readCount) + ')' : ''}` }}
      </button>
      <span class="footer-hint">همهٔ اعلان‌ها با صفحه‌بندی قابل مشاهده‌اند؛ حذف فقط روی اعلان‌های خوانده‌شده انجام می‌شود.</span>
    </div>
  </div>
</template>

<style scoped>
.admin-notifications {
  display: flex;
  flex-direction: column;
  gap: 18px;
  max-width: 1100px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
}
.page-title { font-size: 1.5rem; font-weight: 700; margin: 0; }
.page-subtitle { font-size: 0.9rem; opacity: 0.5; margin: 4px 0 0; }
.header-actions { display: flex; gap: 10px; flex-wrap: wrap; }

.gold-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 10px 18px;
  border-radius: 10px;
  border: none;
  background: var(--nm-gold-gradient);
  color: var(--nm-text-on-gold);
  font-family: inherit;
  font-size: 0.86rem;
  font-weight: 700;
  cursor: pointer;
  transition: filter 0.18s ease, transform 0.12s ease;
}
.gold-btn:hover { filter: brightness(1.07); }
.gold-btn:active { transform: scale(0.97); }
.gold-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.gold-btn.small { padding: 8px 14px; font-size: 0.8rem; }

.ghost-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 10px 16px;
  border-radius: 10px;
  border: 1px solid var(--nm-line-strong);
  background: transparent;
  color: var(--nm-text);
  font-family: inherit;
  font-size: 0.86rem;
  cursor: pointer;
  transition: border-color 0.18s ease, background-color 0.18s ease, color 0.18s ease;
}
.ghost-btn:hover { border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); color: var(--nm-text); }
.ghost-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.ghost-btn.danger { color: var(--nm-danger); border-color: color-mix(in srgb, var(--nm-status-danger) 28%, transparent); }
.ghost-btn.danger:hover { background: var(--nm-danger-soft); border-color: color-mix(in srgb, var(--nm-status-danger) 50%, transparent); color: var(--nm-danger); }
.ghost-btn.danger.confirming { background: color-mix(in srgb, var(--nm-status-danger) 18%, transparent); border-color: color-mix(in srgb, var(--nm-status-danger) 60%, transparent); color: var(--nm-danger); }
.spin { animation: spin 0.9s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.panel {
  border-radius: 18px;
  background: var(--nm-admin-glass);
  border: 1px solid var(--nm-line-soft);
  overflow: hidden;
}

/* ───── تب‌ها ───── */
.tabs-wrap { padding: 14px 16px 0; border-bottom: 1px solid var(--nm-line-soft); }
.tabs { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; }
.tabs::-webkit-scrollbar { display: none; }
.tab {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 10px 16px;
  border-radius: 10px 10px 0 0;
  border: none;
  background: transparent;
  color: var(--nm-text-dim);
  font-family: inherit;
  font-size: 0.86rem;
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.18s ease, background-color 0.18s ease;
  border-bottom: 2px solid transparent;
}
.tab:hover { color: var(--nm-text); background: var(--nm-admin-panel); filter: none; }
.tab.active { color: var(--nm-gold-light); background: color-mix(in srgb, var(--nm-gold) 8%, transparent); border-bottom-color: var(--nm-gold); font-weight: 700; }
.tab-count {
  min-width: 19px;
  height: 19px;
  padding: 0 5px;
  border-radius: 999px;
  background: var(--nm-status-danger);
  color: var(--nm-on-accent-text);
  font-size: 0.66rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.tab.active .tab-count { background: var(--nm-gold); color: var(--nm-text-on-gold); }

/* ───── نوار ابزار ───── */
.toolbar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 14px 16px;
  border-bottom: 1px solid var(--nm-line-soft);
}
.search-box {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  min-width: 220px;
  max-width: 420px;
  padding: 9px 12px;
  border-radius: 10px;
  background: var(--nm-admin-panel);
  border: 1px solid var(--nm-line);
  color: var(--nm-text-dim);
}
.search-box:focus-within { border-color: color-mix(in srgb, var(--nm-gold) 45%, transparent); }
.search-box input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--nm-text);
  font-family: inherit;
  font-size: 0.86rem;
}
.search-box input::placeholder { color: var(--nm-text-faint); }
.search-clear {
  padding: 2px 4px;
  border: none;
  background: transparent;
  color: var(--nm-text-dim);
  font-size: 0.72rem;
  cursor: pointer;
}
.search-clear:hover { color: var(--nm-text); filter: none; }

.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 9px 14px;
  border-radius: 999px;
  border: 1px solid var(--nm-line);
  background: transparent;
  color: var(--nm-text-dim);
  font-family: inherit;
  font-size: 0.82rem;
  cursor: pointer;
  transition: border-color 0.18s ease, background-color 0.18s ease, color 0.18s ease;
}
.filter-chip:hover { border-color: color-mix(in srgb, var(--nm-gold) 40%, transparent); color: var(--nm-text); filter: none; }
.filter-chip.on { border-color: color-mix(in srgb, var(--nm-gold) 55%, transparent); background: color-mix(in srgb, var(--nm-gold) 12%, transparent); color: var(--nm-gold-light); }
.chip-dot { width: 7px; height: 7px; border-radius: 50%; background: color-mix(in srgb, var(--nm-text) 30%, transparent); }
.filter-chip.on .chip-dot { background: var(--nm-status-danger); box-shadow: 0 0 0 3px color-mix(in srgb, var(--nm-status-danger) 18%, transparent); }
.chip-count { font-size: 0.72rem; font-weight: 700; opacity: 0.85; }
.result-count { margin-inline-start: auto; font-size: 0.78rem; color: var(--nm-text-faint); white-space: nowrap; }

/* ───── حالت‌ها ───── */
.state-box {
  padding: 52px 20px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  text-align: center;
  color: var(--nm-text-dim);
  font-size: 0.86rem;
}
.state-box.error p { margin: 0; color: var(--nm-danger); }
.spinner {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  border: 2.5px solid color-mix(in srgb, var(--nm-gold) 22%, transparent);
  border-top-color: var(--nm-gold);
  animation: spin 0.8s linear infinite;
}
.empty-ico {
  width: 58px;
  height: 58px;
  border-radius: 18px;
  display: grid;
  place-items: center;
  color: var(--nm-gold-light);
  background: color-mix(in srgb, var(--nm-gold) 8%, transparent);
  border: 1px solid color-mix(in srgb, var(--nm-gold) 18%, transparent);
}
.empty-title { margin: 4px 0 0; font-size: 0.95rem; font-weight: 700; color: var(--nm-text); }
.empty-hint { max-width: 380px; line-height: 1.9; font-size: 0.8rem; }

/* ───── لیست اعلان‌ها ───── */
.notif-rows { display: flex; flex-direction: column; }
.notif-rows.refreshing { opacity: 0.65; transition: opacity 0.2s ease; }

.notif-row {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 15px 16px;
  border-bottom: 1px solid var(--nm-line-soft);
  transition: background-color 0.16s ease;
  position: relative;
}
.notif-row:last-child { border-bottom: none; }
.notif-row.unread { background: color-mix(in srgb, var(--nm-gold) 5.5%, transparent); }
.notif-row.unread::before {
  content: '';
  position: absolute;
  inset-inline-start: 0;
  top: 12px;
  bottom: 12px;
  width: 3px;
  border-radius: 3px;
  background: var(--nm-gold);
}
.notif-row.clickable { cursor: pointer; }
.notif-row.clickable:hover { background: var(--nm-admin-panel); }
.notif-row.unread.clickable:hover { background: color-mix(in srgb, var(--nm-gold) 9%, transparent); }

.row-ico {
  width: 38px;
  height: 38px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}
.row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.row-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.unread-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--nm-status-danger);
  box-shadow: 0 0 0 3px var(--nm-status-danger-bg);
  flex-shrink: 0;
}
.row-title { font-size: 0.92rem; font-weight: 700; color: var(--nm-text); }
.row-type {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 700;
  white-space: nowrap;
}
.row-time { margin-inline-start: auto; font-size: 0.72rem; color: var(--nm-text-faint); white-space: nowrap; }
.row-message {
  margin: 0;
  font-size: 0.84rem;
  line-height: 1.85;
  color: var(--nm-text-dim);
  overflow-wrap: anywhere;
}
.row-date { font-size: 0.7rem; color: var(--nm-text-faint); }

.row-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
.row-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 34px;
  padding: 0 10px;
  border-radius: 9px;
  border: 1px solid var(--nm-line);
  background: transparent;
  color: var(--nm-text-dim);
  font-family: inherit;
  font-size: 0.76rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease, transform 0.12s ease;
  white-space: nowrap;
}
.row-btn:hover { background: color-mix(in srgb, var(--nm-text) 7%, transparent); color: var(--nm-text); border-color: var(--nm-line-strong); filter: none; }
.row-btn:active { transform: scale(0.96); }
.row-btn.icon { width: 34px; padding: 0; }
.row-btn.open { border-color: color-mix(in srgb, var(--nm-gold) 35%, transparent); color: var(--nm-gold-light); background: color-mix(in srgb, var(--nm-gold) 8%, transparent); }
.row-btn.open:hover { background: color-mix(in srgb, var(--nm-gold) 18%, transparent); border-color: color-mix(in srgb, var(--nm-gold) 55%, transparent); color: var(--nm-gold-hover); }
.row-btn.danger:hover { border-color: color-mix(in srgb, var(--nm-status-danger) 45%, transparent); color: var(--nm-danger); background: var(--nm-danger-soft); }
.row-btn.danger.confirming { width: auto; padding: 0 10px; border-color: color-mix(in srgb, var(--nm-status-danger) 60%, transparent); background: color-mix(in srgb, var(--nm-status-danger) 18%, transparent); color: var(--nm-danger); }
.confirm-text { font-size: 0.74rem; font-weight: 700; }

/* ───── صفحه‌بندی ───── */
.pagination {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 13px 16px;
  border-top: 1px solid var(--nm-line-soft);
}
.page-range { font-size: 0.78rem; color: var(--nm-text-dim); }
.pager { display: flex; align-items: center; gap: 5px; }
.page-btn {
  min-width: 34px;
  height: 34px;
  padding: 0 11px;
  border-radius: 9px;
  border: 1px solid var(--nm-line);
  background: transparent;
  color: var(--nm-text-dim);
  font-family: inherit;
  font-size: 0.78rem;
  cursor: pointer;
  transition: background-color 0.16s ease, border-color 0.16s ease, color 0.16s ease;
}
.page-btn:hover:not(:disabled) { border-color: color-mix(in srgb, var(--nm-gold) 45%, transparent); color: var(--nm-gold-light); filter: none; }
.page-btn:disabled { opacity: 0.35; cursor: not-allowed; }
.page-btn.active { background: color-mix(in srgb, var(--nm-gold) 18%, transparent); border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); color: var(--nm-gold-light); font-weight: 700; }
.page-dots { padding: 0 4px; color: var(--nm-text-faint); }

.footer-row { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.footer-hint { font-size: 0.74rem; color: var(--nm-text-faint); line-height: 1.8; }

@media (max-width: 720px) {
  .notif-row { flex-wrap: wrap; padding: 13px 12px; gap: 10px; }
  .row-main { flex-basis: calc(100% - 52px); }
  .row-actions { margin-inline-start: 52px; width: calc(100% - 52px); }
  .row-btn.open { flex: 1; }
  .row-time { margin-inline-start: 0; flex-basis: 100%; order: 5; }
  .result-count { margin-inline-start: 0; flex-basis: 100%; }
  .toolbar { gap: 8px; }
  .search-box { max-width: none; flex-basis: 100%; }
}
</style>
