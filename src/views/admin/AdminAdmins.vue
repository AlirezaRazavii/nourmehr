<script setup>
import { ref, onMounted, computed, watch, onUnmounted } from 'vue'
import { adminApi } from '../../services/adminApi'

const loading = ref(true)
const users = ref([])
const permissionList = ref([])
const searchQuery = ref('')
const showModal = ref(false)
const selectedUser = ref(null)
const editPermissions = ref([])
const saving = ref(false)

const page = ref(1)
const pageSize = 20
const total = ref(0)
const totalPages = ref(1)
const onlyAdmins = ref(false)

/* ⭐ جستجو و صفحه‌بندی «سمت سرور».
   قبلاً getUsers() بدون پارامتر صدا زده می‌شد → فقط ۲۰ کاربر اول می‌آمد و
   جستجو هم روی همان ۲۰ نفر انجام می‌شد؛ برای همین بقیهٔ کاربران هرگز
   دیده نمی‌شدند و با جستجوی اسم هم پیدا نمی‌شدند. */
const fetchData = async () => {
  loading.value = true
  try {
    const params = { page: page.value, limit: pageSize }
    const q = searchQuery.value.trim()
    if (q) params.search = q
    if (onlyAdmins.value) params.role = 'admin'
    const [usersRes, permRes] = await Promise.all([
      adminApi.getUsers(params),
      permissionList.value.length ? Promise.resolve(null) : adminApi.getPermissionList()
    ])
    if (usersRes.success) {
      users.value = usersRes.data || []
      total.value = usersRes.total ?? users.value.length
      totalPages.value = usersRes.totalPages || Math.max(1, Math.ceil(total.value / pageSize))
    }
    if (permRes && permRes.success) permissionList.value = permRes.data
  } catch (err) {
    console.error('خطا در دریافت اطلاعات:', err)
    alert('خطا در دریافت اطلاعات: ' + (err.response?.data?.message || err.message))
  } finally {
    loading.value = false
  }
}

const goToPage = (p) => {
  const t = Math.min(Math.max(1, p), totalPages.value)
  if (t === page.value) return
  page.value = t
  fetchData()
}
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
const rangeStart = computed(() => (total.value === 0 ? 0 : (page.value - 1) * pageSize + 1))
const rangeEnd = computed(() => Math.min(page.value * pageSize, total.value))

const displayName = (u) => {
  const n = String(u?.name || '').trim()
  if (n) return n
  const a = Array.isArray(u?.addresses) ? u.addresses.find((x) => x?.fullName) : null
  return a?.fullName || 'بدون نام'
}

let searchTimer = null
watch(searchQuery, () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { page.value = 1; fetchData() }, 400)
})
watch(onlyAdmins, () => { page.value = 1; fetchData() })
onUnmounted(() => clearTimeout(searchTimer))

onMounted(fetchData)

// فیلتر سمت سرور انجام شده؛ دیگر فیلتر کلاینت لازم نیست
const filteredUsers = computed(() => users.value)

const openModal = (user) => {
  selectedUser.value = user
  editPermissions.value = Array.isArray(user.permissions) ? [...user.permissions] : []
  showModal.value = true
}

const togglePermission = (key) => {
  const idx = editPermissions.value.indexOf(key)
  if (idx === -1) editPermissions.value.push(key)
  else editPermissions.value.splice(idx, 1)
}

const savePermissions = async () => {
  if (!selectedUser.value) return
  saving.value = true
  try {
    const id = selectedUser.value._id
    const res = await adminApi.updateUserPermissions(id, editPermissions.value)
    if (!res.success) throw new Error(res.message)
    const idx = users.value.findIndex(u => u._id === id)
    if (idx !== -1) {
      users.value[idx] = { ...users.value[idx], permissions: res.data.permissions, role: res.data.role }
    }
    showModal.value = false
  } catch (err) {
    alert('خطا: ' + (err.response?.data?.message || err.message))
  } finally {
    saving.value = false
  }
}

const permLabel = (key) => permissionList.value.find(p => p.key === key)?.label || key
</script>

<template>
  <div class="admin-admins">
    <div class="page-header">
      <div>
        <h1 class="page-title">مدیریت ادمین‌ها</h1>
        <p class="page-subtitle">تعیین سطح دسترسی کاربران به بخش‌های پنل مدیریت</p>
      </div>
    </div>

    <div class="search-box">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>
      <input v-model="searchQuery" type="text" placeholder="جستجوی نام، ایمیل یا شماره..." />
    </div>

    <label class="only-admins">
      <input type="checkbox" v-model="onlyAdmins" />
      <span>فقط ادمین‌ها</span>
    </label>

    <div v-if="loading" class="loading-state">
      <div class="spinner"></div>
      <span>در حال بارگذاری...</span>
    </div>

    <div v-else class="users-list">
      <div v-for="user in filteredUsers" :key="user._id" class="user-card">
        <div class="user-avatar">{{ displayName(user).charAt(0) }}</div>
        <div class="user-info">
          <span class="user-name">
            {{ displayName(user) }}
            <span v-if="user.isSuperAdmin" class="super-badge">مدیر کل</span>
            <span v-else-if="user.role === 'admin'" class="admin-badge">ادمین</span>
          </span>
          <span class="user-email">{{ user.email }}</span>
          <div v-if="!user.isSuperAdmin && user.permissions?.length" class="perms-preview">
            <span v-for="p in user.permissions" :key="p" class="perm-chip">{{ permLabel(p) }}</span>
          </div>
          <span v-else-if="user.isSuperAdmin" class="perms-note">دسترسی کامل به همه بخش‌ها</span>
          <span v-else class="perms-note muted">بدون دسترسی مدیریتی</span>
        </div>
        <button v-if="!user.isSuperAdmin" class="edit-btn" @click="openModal(user)">تنظیم دسترسی</button>
        <span v-else class="locked-note">🔒 قابل تغییر نیست</span>
      </div>

      <div v-if="filteredUsers.length === 0" class="empty-state">
        <span class="empty-icon">👥</span>
        <span>کاربری یافت نشد</span>
      </div>

      <!-- صفحه‌بندی -->
      <div v-if="total > pageSize" class="pagination-bar">
        <span class="pagination-info">
          نمایش {{ rangeStart.toLocaleString('fa-IR') }} تا {{ rangeEnd.toLocaleString('fa-IR') }} از {{ total.toLocaleString('fa-IR') }} کاربر
        </span>
        <div class="pagination-btns">
          <button class="page-btn" :disabled="page <= 1 || loading" @click="goToPage(page - 1)">قبلی</button>
          <template v-for="(p, idx) in visiblePages" :key="idx">
            <span v-if="p === '...'" class="page-dots">…</span>
            <button v-else class="page-btn" :class="{ active: p === page }" :disabled="loading" @click="goToPage(p)">
              {{ p.toLocaleString('fa-IR') }}
            </button>
          </template>
          <button class="page-btn" :disabled="page >= totalPages || loading" @click="goToPage(page + 1)">بعدی</button>
        </div>
      </div>
    </div>

    <!-- مودال تنظیم دسترسی -->
    <Transition name="modal">
      <div v-if="showModal && selectedUser" class="modal-overlay" @click.self="showModal = false">
        <div class="modal-content">
          <div class="modal-header">
            <div>
              <h2>تنظیم دسترسی</h2>
              <p class="modal-subtitle">{{ selectedUser.name }} — {{ selectedUser.email }}</p>
            </div>
            <button class="modal-close" @click="showModal = false">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
          <div class="modal-body">
            <p class="hint">بخش‌هایی که این کاربر می‌تواند مدیریت کند را انتخاب کنید. با انتخاب حداقل یک دسترسی، کاربر به ادمین تبدیل می‌شود.</p>
            <div class="perms-grid">
              <label v-for="perm in permissionList" :key="perm.key" class="perm-item" :class="{ checked: editPermissions.includes(perm.key) }">
                <input type="checkbox" :checked="editPermissions.includes(perm.key)" @change="togglePermission(perm.key)" />
                <span>{{ perm.label }}</span>
              </label>
            </div>
          </div>
          <div class="modal-footer">
            <button class="cancel-btn" @click="showModal = false">انصراف</button>
            <button class="save-btn" :disabled="saving" @click="savePermissions">{{ saving ? 'در حال ذخیره...' : 'ذخیره دسترسی‌ها' }}</button>
          </div>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.only-admins { display: inline-flex; align-items: center; gap: 8px; margin-bottom: 14px; font-size: 0.85rem; cursor: pointer; opacity: 0.8; }
.only-admins input { width: 16px; height: 16px; accent-color: var(--nm-gold); cursor: pointer; }
.pagination-bar { display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; margin-top: 16px; padding: 12px 16px; border-radius: 12px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); }
.pagination-info { font-size: 0.82rem; opacity: 0.65; }
.pagination-btns { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.page-btn { min-width: 34px; padding: 6px 10px; border-radius: 8px; border: 1px solid var(--nm-line-strong); background: var(--nm-admin-panel); color: var(--nm-text); font: inherit; font-size: 0.82rem; cursor: pointer; }
.page-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--nm-text) 10%, transparent); }
.page-btn.active { background: color-mix(in srgb, var(--nm-gold) 20%, transparent); border-color: color-mix(in srgb, var(--nm-gold) 50%, transparent); color: var(--nm-gold-light); }
.page-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.page-dots { padding: 0 4px; opacity: 0.4; }
.admin-admins { display: flex; flex-direction: column; gap: 20px; }
.page-title { font-size: 1.5rem; font-weight: 700; margin: 0; }
.page-subtitle { font-size: 0.9rem; opacity: 0.5; margin: 4px 0 0; }

.search-box { display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-radius: 10px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); color: var(--nm-text); max-width: 400px; }
.search-box svg { opacity: 0.4; flex-shrink: 0; }
.search-box input { flex: 1; background: none; border: none; color: var(--nm-text); font-size: 0.9rem; outline: none; font-family: inherit; }
.search-box input::placeholder { color: var(--nm-text-faint); }

.loading-state { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 60px 0; color: var(--nm-text-dim); }
.spinner { width: 36px; height: 36px; border: 3px solid color-mix(in srgb, var(--nm-gold) 20%, transparent); border-top-color: var(--nm-gold); border-radius: 50%; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.users-list { display: flex; flex-direction: column; gap: 12px; }
.user-card { display: flex; align-items: center; gap: 16px; padding: 18px; border-radius: 16px; background: var(--nm-admin-glass); border: 1px solid var(--nm-line-soft); }
.user-avatar { width: 48px; height: 48px; border-radius: 50%; background: var(--nm-gold-gradient); display: flex; align-items: center; justify-content: center; font-size: 1.1rem; font-weight: 700; color: var(--nm-text-on-gold); flex-shrink: 0; }
.user-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.user-name { font-size: 1rem; font-weight: 600; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.super-badge { padding: 2px 10px; border-radius: 999px; font-size: 0.72rem; background: color-mix(in srgb, var(--nm-gold) 20%, transparent); color: var(--nm-gold-light); }
.admin-badge { padding: 2px 10px; border-radius: 999px; font-size: 0.72rem; background: var(--nm-status-info-bg); color: var(--nm-blue); }
.user-email { font-size: 0.85rem; opacity: 0.6; }
.perms-preview { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 4px; }
.perm-chip { padding: 3px 10px; border-radius: 999px; font-size: 0.72rem; background: color-mix(in srgb, var(--nm-text) 6%, transparent); color: var(--nm-text); }
.perms-note { font-size: 0.8rem; color: var(--nm-gold-light); margin-top: 4px; }
.perms-note.muted { color: var(--nm-text-faint); }
.edit-btn { padding: 8px 18px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--nm-gold) 40%, transparent); background: color-mix(in srgb, var(--nm-gold) 10%, transparent); color: var(--nm-gold-light); font-size: 0.85rem; cursor: pointer; font-family: inherit; flex-shrink: 0; }
.edit-btn:hover { background: color-mix(in srgb, var(--nm-gold) 20%, transparent); }
.locked-note { font-size: 0.8rem; opacity: 0.5; flex-shrink: 0; }

.empty-state { text-align: center; padding: 60px; color: var(--nm-text-faint); display: flex; flex-direction: column; align-items: center; gap: 8px; }
.empty-icon { font-size: 2.5rem; }

.modal-overlay { position: fixed; inset: 0; background: var(--nm-overlay); display: flex; align-items: center; justify-content: center; z-index: 2000; padding: 20px; }
.modal-content { width: 100%; max-width: 560px; max-height: 85vh; overflow-y: auto; border-radius: 20px; background: var(--nm-admin-modal); border: 1px solid var(--nm-line); }
.modal-header { display: flex; justify-content: space-between; align-items: flex-start; padding: 20px 24px; border-bottom: 1px solid var(--nm-line-soft); }
.modal-header h2 { font-size: 1.2rem; margin: 0; }
.modal-subtitle { font-size: 0.85rem; opacity: 0.6; margin: 4px 0 0; }
.modal-close { width: 36px; height: 36px; border-radius: 50%; border: none; background: transparent; color: var(--nm-text); cursor: pointer; display: flex; align-items: center; justify-content: center; }
.modal-close:hover { background: color-mix(in srgb, var(--nm-text) 10%, transparent); }
.modal-body { padding: 24px; }
.hint { font-size: 0.85rem; opacity: 0.6; margin: 0 0 16px; line-height: 1.7; }
.perms-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
.perm-item { display: flex; align-items: center; gap: 10px; padding: 12px 14px; border-radius: 12px; background: var(--nm-admin-panel); border: 1px solid var(--nm-line); cursor: pointer; transition: all 0.2s ease; }
.perm-item:hover { border-color: color-mix(in srgb, var(--nm-gold) 30%, transparent); }
.perm-item.checked { background: color-mix(in srgb, var(--nm-gold) 12%, transparent); border-color: color-mix(in srgb, var(--nm-gold) 40%, transparent); color: var(--nm-gold-light); }
.perm-item input { accent-color: var(--nm-gold); width: 16px; height: 16px; cursor: pointer; }
.perm-item span { font-size: 0.9rem; }
.modal-footer { display: flex; justify-content: flex-end; gap: 12px; padding: 16px 24px; border-top: 1px solid var(--nm-line-soft); }
.cancel-btn { padding: 10px 20px; border-radius: 999px; border: 1px solid var(--nm-line-strong); background: transparent; color: var(--nm-text); cursor: pointer; font-family: inherit; font-size: 0.9rem; }
.cancel-btn:hover { background: color-mix(in srgb, var(--nm-text) 6%, transparent); }
.save-btn { padding: 10px 24px; border-radius: 999px; border: none; background: var(--nm-gold-gradient); color: var(--nm-text-on-gold); font-weight: 600; cursor: pointer; font-family: inherit; font-size: 0.9rem; }
.save-btn:hover:not(:disabled) { transform: translateY(-2px); }
.save-btn:disabled { opacity: 0.5; cursor: not-allowed; }

.modal-enter-active, .modal-leave-active { transition: all 0.3s ease; }
.modal-enter-from, .modal-leave-to { opacity: 0; transform: scale(0.95); }

@media (max-width: 600px) {
  .perms-grid { grid-template-columns: 1fr; }
  .user-card { flex-wrap: wrap; }
}
</style>
