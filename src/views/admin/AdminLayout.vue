<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useAuth } from '../../stores/auth'
import { useNotifications } from '../../stores/notifications'
import { notifMeta } from '../../utils/notifications'
import { timeAgo, formatDateTime } from '../../utils/relativeTime'
import ThemeToggle from '../../components/ThemeToggle.vue'

const route = useRoute()
const authStore = useAuth()
const notifStore = useNotifications()
const { userName, user } = storeToRefs(authStore)
const { recent, recentLoading, recentError, unreadCount } = storeToRefs(notifStore)
const { logout } = authStore

const isSuperAdmin = computed(() => user.value?.isSuperAdmin === true)
const myPermissions = computed(() => user.value?.permissions || [])
const canSeeNotifications = computed(() => isSuperAdmin.value || myPermissions.value.includes('notifications'))

let notifTimer = null
let clockTimer = null
const clockTick = ref(Date.now())
onMounted(() => {
  if (!canSeeNotifications.value) return
  notifStore.fetchRecent()
  // آپدیت دوره‌ای اعلان‌ها هر ۱ دقیقه (فقط وقتی تب فعال است)
  notifTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible') notifStore.fetchRecent({ silent: true })
  }, 60000)
  clockTimer = window.setInterval(() => { clockTick.value = Date.now() }, 30000)
})
onUnmounted(() => {
  if (notifTimer) { clearInterval(notifTimer); notifTimer = null }
  if (clockTimer) { clearInterval(clockTimer); clockTimer = null }
})

const handleNotifClick = (notif) => {
  if (!notif.isRead) notifStore.markAsRead(notif._id)
  notifOpen.value = false
}

const markAllRead = () => {
  notifStore.markAllAsRead()
}


const sidebarOpen = ref(window.innerWidth > 1024)
const userDropdownOpen = ref(false)
const notifOpen = ref(false)
const expandedMenus = ref({})

watch(() => route.fullPath, () => {
  notifOpen.value = false
  userDropdownOpen.value = false
})

// بستن dropdown‌ها با کلیک بیرون از آن‌ها
const handleClickOutside = (e) => {
  if (!e.target.closest('.notif-wrapper')) notifOpen.value = false
  if (!e.target.closest('.user-wrapper')) userDropdownOpen.value = false
}

onMounted(() => document.addEventListener('click', handleClickOutside))
onUnmounted(() => document.removeEventListener('click', handleClickOutside))

let lastViewportWidth = window.innerWidth
const handleResize = () => {
  const w = window.innerWidth
  if (w === lastViewportWidth) return
  lastViewportWidth = w
  sidebarOpen.value = w > 1024
}
onMounted(() => window.addEventListener('resize', handleResize))
onUnmounted(() => window.removeEventListener('resize', handleResize))

watch(sidebarOpen, (open) => {
  if (typeof document === 'undefined') return
  const isMobile = window.innerWidth <= 1024
  document.body.style.overflow = open && isMobile ? 'hidden' : ''
})
onUnmounted(() => { if (typeof document !== 'undefined') document.body.style.overflow = '' })

const allMenuItems = [
  { path: '/admin/dashboard', name: 'داشبورد', perm: 'dashboard', icon: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z', children: null },
  { path: '/admin/notifications', name: 'اعلان‌ها', perm: 'notifications', icon: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9 M13.73 21a2 2 0 0 1-3.46 0', children: null },
  { path: '/admin/orders', name: 'سفارشات', perm: 'orders', icon: 'M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z', children: [
    { path: '/admin/orders', name: 'همه سفارشات' },
    { path: '/admin/orders?status=pending', name: 'در انتظار' },
    { path: '/admin/orders?status=processing', name: 'در حال پردازش' },
    { path: '/admin/orders?status=shipped', name: 'ارسال شده' },
    { path: '/admin/orders?status=delivered', name: 'تحویل داده شده' },
  ]},
  { path: '/admin/users', name: 'کاربران', perm: 'users', icon: 'M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2M16 3.13a4 4 0 0 1 0 7.75M23 21v-2a4 4 0 0 0-3-3.87M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z', children: null },
  { path: '/admin/payments', name: 'پرداخت‌ها', perm: 'payments', icon: 'M21 12V7H5a2 2 0 0 1 0-4h14v4M3 5v14a2 2 0 0 0 2 2h16v-5M18 12a2 2 0 0 0 0 4h4v-4Z', children: null },
  { path: '/admin/tickets', name: 'تیکت‌ها', perm: 'tickets', icon: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', children: null },
  { path: '/admin/reviews', name: 'مدیریت نظرات', perm: 'reviews', icon: 'M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z', children: null },
  { path: '/admin/discounts', name: 'تخفیف‌ها', perm: 'discounts', icon: 'M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6', children: null },
  { path: '/admin/products', name: 'محصولات', perm: 'products', icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4', children: [
    { path: '/admin/products', name: 'همه محصولات' },
    { path: '/admin/products?status=out_of_stock', name: 'اتمام موجودی' },
    { path: '/admin/products?status=active', name: 'فعال' },
  ]},
  { path: '/admin/categories', name: 'دسته‌بندی‌ها', perm: 'categories', icon: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z', children: null },
  { path: '/admin/collections', name: 'کالکشن‌ها', perm: 'collections', icon: 'M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4', children: null },
  { path: '/admin/campaigns', name: 'کمپین‌ها', perm: 'collections', icon: 'M12 8v4l3 3 M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', children: null },
  { path: '/admin/articles', name: 'مقالات', perm: 'blogs', icon: 'M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z', children: null },
  { path: '/admin/settings', name: 'تنظیمات', perm: 'settings', icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z', children: null },
  { path: '/admin/hero', name: 'مدیریت هیرو', perm: 'hero', icon: 'M4 5h16v14H4z M4 9h16 M9 5v4', children: null },
  { path: '/admin/popups', name: 'پاپ‌آپ‌ها و اعلان‌ها', perm: 'popups', icon: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9 M13.73 21a2 2 0 0 1-3.46 0', children: null },
  { path: '/admin/media', name: 'مدیریت رسانه', perm: 'media', icon: 'M3 5h18v14H3z M3 15l5-5 4 4 3-3 6 6', children: null },
  { path: '/admin/ordering', name: 'چیدمان محصولات', perm: 'ordering', icon: 'M4 6h16 M4 12h10 M4 18h7 M18 15l3 3-3 3', children: null },
  { path: '/admin/admins', name: 'مدیریت ادمین‌ها', perm: '__super__', icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M22 11l-3 3-1.5-1.5', children: null },
]


const menuItems = computed(() => {
  if (isSuperAdmin.value) {
    // مدیر کل همه را می‌بیند
    return allMenuItems
  }
  return allMenuItems.filter(item => {
    // آیتم مخصوص مدیر کل برای بقیه پنهان است
    if (item.perm === '__super__') return false
    // داشبورد همیشه برای همه ادمین‌ها باز است
    if (item.perm === 'dashboard') return true
    return myPermissions.value.includes(item.perm)
  })
})


const toggleMenu = (idx) => {
  expandedMenus.value[idx] = !expandedMenus.value[idx]
}

const closeSidebarOnMobile = () => {
  if (window.innerWidth <= 1024) sidebarOpen.value = false
}

const handleLogout = async () => {
  await logout()
  window.location.href = '/login'
}
</script>

<template>
  <div class="admin-layout">

    <!-- overlay فقط در موبایل و فقط وقتی sidebar باز است -->
    <Transition name="fade">
      <div v-if="sidebarOpen" class="sidebar-overlay" @click="sidebarOpen = false"></div>
    </Transition>

    <aside class="sidebar" :class="{ collapsed: !sidebarOpen }">
      <div class="sidebar-header">
        <div class="logo">
          <svg class="logo-icon" viewBox="0 0 24 24" width="28" height="28">
            <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5" fill="none" stroke="var(--nm-gold)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <span class="logo-text" v-if="sidebarOpen">NOURMEHR</span>
        </div>
      </div>

      <nav class="sidebar-nav">
        <template v-for="(item, idx) in menuItems" :key="item.path">
          <router-link
            v-if="!item.children"
            :to="item.path"
            class="nav-item"
            :class="{ active: route.path === item.path }"
            @click="closeSidebarOnMobile"
          >
            <svg class="nav-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path :d="item.icon"/>
            </svg>
            <span class="nav-text" v-if="sidebarOpen">{{ item.name }}</span>
            <span v-if="sidebarOpen && item.path === '/admin/notifications' && unreadCount > 0" class="nav-badge">{{ unreadCount > 99 ? '۹۹+' : unreadCount.toLocaleString('fa-IR') }}</span>
            <span v-if="!sidebarOpen && item.path === '/admin/notifications' && unreadCount > 0" class="nav-dot" aria-hidden="true"></span>
          </router-link>

          <div v-else class="nav-group">
            <button class="nav-item" :class="{ active: route.path.startsWith(item.path), open: expandedMenus[idx] }" @click="toggleMenu(idx)">
              <svg class="nav-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path :d="item.icon"/>
              </svg>
              <span class="nav-text" v-if="sidebarOpen">{{ item.name }}</span>
              <svg v-if="sidebarOpen" class="arrow-icon" :class="{ rotated: expandedMenus[idx] }" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M9 18l6-6-6-6"/>
              </svg>
            </button>
            <Transition name="sub">
              <div v-if="expandedMenus[idx] && sidebarOpen" class="sub-menu">
                <router-link
                  v-for="child in item.children"
                  :key="child.path"
                  :to="child.path"
                  class="sub-item"
                  :class="{ active: route.path === child.path }"
                  @click="closeSidebarOnMobile"
                >
                  {{ child.name }}
                </router-link>
              </div>
            </Transition>
          </div>
        </template>
      </nav>

      <div class="sidebar-footer">
        <a href="/" class="back-link" v-if="sidebarOpen">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M19 12H5M12 19l-7-7 7-7"/>
          </svg>
          <span>بازگشت به سایت</span>
        </a>
        <button class="logout-btn" @click="handleLogout">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>
          </svg>
          <span v-if="sidebarOpen">خروج</span>
        </button>
      </div>
    </aside>

    <div class="main-wrapper" :class="{ expanded: !sidebarOpen }">
      <header class="admin-header">
        <div class="header-left">
          <button class="sidebar-toggle" @click="sidebarOpen = !sidebarOpen">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M3 12h18M3 6h18M3 18h18"/>
            </svg>
          </button>
          <div class="breadcrumb">
            <span class="breadcrumb-parent">پنل مدیریت</span>
            <span class="breadcrumb-sep">/</span>
            <span class="breadcrumb-current">{{ $route.meta.title || 'داشبورد' }}</span>
          </div>
        </div>

        <div class="header-right">
          <ThemeToggle class="admin-theme-toggle" :size="40" />
          <div v-if="canSeeNotifications" class="notif-wrapper">
            <button
              class="icon-btn"
              type="button"
              :aria-expanded="notifOpen"
              aria-label="اعلان‌ها"
              @click.stop="notifOpen = !notifOpen; userDropdownOpen = false"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--nm-gold-light)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0"/>
              </svg>
              <span v-if="unreadCount > 0" class="badge">{{ unreadCount > 9 ? '۹+' : unreadCount.toLocaleString('fa-IR') }}</span>
            </button>
            <Transition name="dropdown">
              <div v-if="notifOpen" class="dropdown-panel notif-panel">
                <div class="notif-head">
                  <span class="notif-head-title">اعلان‌ها</span>
                  <span v-if="unreadCount > 0" class="notif-head-count">{{ unreadCount.toLocaleString('fa-IR') }} خوانده‌نشده</span>
                  <button v-if="unreadCount > 0" type="button" class="notif-readall" @click.stop="markAllRead">خواندن همه</button>
                </div>

                <div v-if="recentLoading && !recent.length" class="notif-state">در حال بارگذاری اعلان‌ها...</div>
                <div v-else-if="recentError && !recent.length" class="notif-state">
                  <span>{{ recentError }}</span>
                  <button type="button" class="notif-retry" @click.stop="notifStore.fetchRecent()">تلاش مجدد</button>
                </div>
                <div v-else-if="!recent.length" class="notif-state">هیچ اعلانی وجود ندارد</div>
                <div v-else class="notif-list">
                  <component
                    :is="notif.link ? 'router-link' : 'div'"
                    :to="notif.link || undefined"
                    v-for="notif in recent"
                    :key="notif._id"
                    class="notif-item"
                    :class="{ unread: !notif.isRead }"
                    @click="handleNotifClick(notif)"
                  >
                    <span class="notif-ico" :style="{ color: notifMeta(notif.type).color, background: notifMeta(notif.type).bg }">
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path :d="notifMeta(notif.type).icon" />
                      </svg>
                    </span>
                    <div class="notif-text">
                      <div class="notif-topline">
                        <span class="notif-title">{{ notif.title }}</span>
                        <span v-if="!notif.isRead" class="notif-unread-dot" aria-label="خوانده‌نشده"></span>
                        <span class="notif-time" :title="formatDateTime(notif.createdAt)">{{ timeAgo(notif.createdAt, clockTick + notifStore.serverOffset) }}</span>
                      </div>
                      <span class="notif-message">{{ notif.message }}</span>
                    </div>
                  </component>
                </div>

                <router-link to="/admin/notifications" class="notif-foot" @click="notifOpen = false">
                  مشاهده همهٔ اعلان‌ها
                </router-link>
              </div>
            </Transition>
          </div>

          <div class="user-wrapper">
            <button class="user-btn" @click.stop="userDropdownOpen = !userDropdownOpen; notifOpen = false">
              <div class="user-avatar">{{ (userName || 'A').charAt(0) }}</div>
              <span class="user-name">{{ userName || 'ادمین' }}</span>
              <svg class="arrow-icon" :class="{ rotated: userDropdownOpen }" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M6 9l6 6 6-6"/>
              </svg>
            </button>
            <Transition name="dropdown">
              <div v-if="userDropdownOpen" class="dropdown-panel">
                <div class="dropdown-header">{{ userName || 'ادمین' }}</div>
                <router-link to="/admin/settings" class="dropdown-item" @click="userDropdownOpen = false">پروفایل مدیریتی</router-link>
                <a href="/" class="dropdown-item" @click="userDropdownOpen = false">مشاهده سایت</a>
                <div class="dropdown-divider"></div>
                <button class="dropdown-item logout" @click="handleLogout">خروج</button>
              </div>
            </Transition>
          </div>
        </div>
      </header>

      <main class="content">
        <router-view v-slot="{ Component }">
          <Transition name="page" mode="out-in">
            <component :is="Component" />
          </Transition>
        </router-view>
      </main>
    </div>
  </div>
</template>

<style scoped>
*,
*::before,
*::after {
  box-sizing: border-box;
}

.admin-layout {
  display: flex;
  min-height: 100vh;
  max-width: 100vw;
  overflow-x: hidden;
  background: var(--nm-bg-admin);
  color: var(--nm-text);
  direction: rtl;
}

/* ─── Overlay ─── */
.sidebar-overlay {
  display: none;
  position: fixed;
  inset: 0;
  background: var(--nm-overlay);
  z-index: 1899;
  touch-action: none;
  overscroll-behavior: contain;
}

/* ─── Sidebar ─── */
.sidebar {
  width: 260px;
  flex-shrink: 0;
  background: var(--nm-admin-sidebar-bg);
  border-left: 1px solid var(--nm-line-soft);
  display: flex;
  flex-direction: column;
  position: fixed;
  top: 0;
  right: 0;
  height: 100vh;
  height: 100dvh;
  z-index: 1900;
  transition: transform 0.3s ease;
  overflow: hidden;
}

.sidebar.collapsed {
  transform: translateX(100%);
}

.sidebar-header {
  display: flex;
  align-items: center;
  padding: 20px;
  border-bottom: 1px solid var(--nm-line-soft);
  flex-shrink: 0;
}

.logo { display: flex; align-items: center; gap: 10px; color: var(--nm-text); text-decoration: none; overflow: hidden; }
.logo-icon { flex-shrink: 0; }
.logo-text { font-size: 1rem; font-weight: 700; letter-spacing: 0.15em; white-space: nowrap; }

.sidebar-nav {
  flex: 1;
  min-height: 0;
  padding: 16px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  touch-action: pan-y;
}

.nav-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: 10px;
  color: var(--nm-text-dim);
  cursor: pointer;
  transition: all 0.2s ease;
  border: 1px solid transparent;
  background: none;
  width: 100%;
  text-decoration: none;
  font-size: 0.9rem;
  white-space: nowrap;
  overflow: hidden;
}
.nav-item:hover { background: color-mix(in srgb, var(--nm-text) 6%, transparent); color: var(--nm-text); }
.nav-item.active { background: linear-gradient(135deg, color-mix(in srgb, var(--nm-gold) 20%, transparent), color-mix(in srgb, var(--nm-gold) 10%, transparent)); color: var(--nm-gold-light); border-color: color-mix(in srgb, var(--nm-gold) 30%, transparent); }
.nav-item.open { background: color-mix(in srgb, var(--nm-text) 6%, transparent); color: var(--nm-text); }

.nav-icon { flex-shrink: 0; }
.nav-text { flex: 1; text-align: right; overflow: hidden; text-overflow: ellipsis; }
.nav-badge {
  flex-shrink: 0;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--nm-status-danger);
  color: var(--nm-on-accent-text);
  font-size: 0.68rem;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.nav-dot {
  position: absolute;
  top: 8px;
  inset-inline-end: 8px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: var(--nm-status-danger);
  border: 2px solid var(--nm-admin-sidebar-bg);
}
.arrow-icon { transition: transform 0.3s ease; flex-shrink: 0; }
.arrow-icon.rotated { transform: rotate(180deg); }

.nav-group { display: flex; flex-direction: column; }
.sub-menu {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-right: 24px;
  margin-top: 2px;
  margin-bottom: 6px;
  padding-right: 12px;
  border-right: 1px solid var(--nm-line);
}
.sub-item {
  display: block;
  padding: 8px 12px;
  border-radius: 8px;
  color: var(--nm-text-dim);
  text-decoration: none;
  font-size: 0.85rem;
  transition: all 0.2s ease;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sub-item:hover { background: color-mix(in srgb, var(--nm-text) 6%, transparent); color: var(--nm-text); }
.sub-item.active { color: var(--nm-gold-light); background: color-mix(in srgb, var(--nm-gold) 10%, transparent); }

.sidebar-footer {
  padding: 16px 12px calc(16px + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid var(--nm-line-soft);
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex-shrink: 0;
}
.back-link {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 10px;
  color: var(--nm-text-dim);
  text-decoration: none;
  font-size: 0.85rem;
  transition: all 0.2s ease;
  white-space: nowrap;
}
.back-link:hover { background: color-mix(in srgb, var(--nm-text) 6%, transparent); color: var(--nm-text); }
.logout-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 10px;
  border: none;
  background: var(--nm-danger-soft);
  color: var(--nm-status-danger);
  font-size: 0.85rem;
  cursor: pointer;
  transition: all 0.2s ease;
  width: 100%;
  white-space: nowrap;
}
.logout-btn:hover { background: color-mix(in srgb, var(--nm-status-danger) 20%, transparent); }

/* ─── Main Wrapper ─── */
.main-wrapper {
  flex: 1;
  min-width: 0;                /* ✅ کلیدی‌ترین fix: جلوگیری از flex overflow */
  width: 0;                    /* ✅ همراه flex:1 باعث می‌شه عرض صحیح باشه */
  margin-right: 260px;
  display: flex;
  flex-direction: column;
  transition: margin-right 0.3s ease;
  min-height: 100vh;
  overflow-x: hidden;          /* ✅ محتوای عریض داخل صفحه نره بیرون */
  background: var(--nm-admin-main-bg);
}
.main-wrapper.expanded {
  margin-right: 0;
}

/* ─── Header ─── */
.admin-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px;
  height: 64px;
  min-height: 64px;
  background: var(--nm-admin-header-bg);
  border-bottom: 1px solid var(--nm-line-soft);
  position: sticky;
  top: 0;
  z-index: 100;
  gap: 12px;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;                /* ✅ */
  flex: 1;
  overflow: hidden;
}

.sidebar-toggle {
  display: none;
  width: 40px;
  height: 40px;
  flex-shrink: 0;
  border-radius: 10px;
  border: 1px solid var(--nm-line);
  background: transparent;
  color: var(--nm-text);
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.breadcrumb {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.85rem;
  color: var(--nm-text-dim);
  overflow: hidden;
  white-space: nowrap;
  min-width: 0;
}
.breadcrumb-parent { overflow: hidden; text-overflow: ellipsis; }
.breadcrumb-current { color: var(--nm-gold-light); font-weight: 500; overflow: hidden; text-overflow: ellipsis; }

.header-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
}

/* ─── Notif & User ─── */
.notif-wrapper { position: relative; }
.icon-btn {
  position: relative;
  width: 40px;
  height: 40px;
  border-radius: 10px;
  border: 1px solid var(--nm-line);
  background: transparent;
  color: var(--nm-text);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.2s ease;
  flex-shrink: 0;
}
.icon-btn:hover { background: color-mix(in srgb, var(--nm-text) 6%, transparent); border-color: var(--nm-line-strong); }
.badge {
  position: absolute;
  top: -4px;
  right: -4px;
  min-width: 18px;
  height: 18px;
  padding: 0 4px;
  border-radius: 999px;
  background: var(--nm-status-danger);
  color: var(--nm-on-accent-text);
  font-size: 0.65rem;
  font-weight: 600;
  display: flex;
  align-items: center;
  justify-content: center;
}

.user-wrapper { position: relative; }
.user-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px 6px 6px;
  border-radius: 10px;
  border: 1px solid var(--nm-line);
  background: transparent;
  color: var(--nm-text);
  cursor: pointer;
  transition: all 0.2s ease;
  white-space: nowrap;
}
.user-btn:hover { background: color-mix(in srgb, var(--nm-text) 6%, transparent); border-color: var(--nm-line-strong); }
.user-avatar {
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: var(--nm-gold-gradient);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--nm-text-on-gold);
  flex-shrink: 0;
}
.user-name { font-size: 0.85rem; }

/* ─── Dropdown Panel ─── */
.dropdown-panel {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  min-width: 200px;
  max-width: 280px;
  border-radius: 12px;
  padding: 8px;
  z-index: 1001;
  box-shadow: 0 8px 32px rgba(0,0,0,0.4);
  background: var(--nm-admin-dropdown);
  border: 1px solid var(--nm-line);
}
.dropdown-header {
  padding: 10px 12px;
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--nm-text-dim);
  border-bottom: 1px solid var(--nm-line-soft);
  margin-bottom: 6px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.dropdown-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border-radius: 8px;
  color: var(--nm-text);
  text-decoration: none;
  font-size: 0.875rem;
  transition: all 0.2s ease;
  border: none;
  background: none;
  cursor: pointer;
  text-align: right;
  white-space: nowrap;
}
.dropdown-item:hover { background: color-mix(in srgb, var(--nm-text) 8%, transparent); color: var(--nm-text); }
.dropdown-item.logout { color: var(--nm-status-danger); }
.dropdown-item.logout:hover { background: var(--nm-danger-soft); }
.dropdown-divider { height: 1px; margin: 6px 0; background: color-mix(in srgb, var(--nm-text) 6%, transparent); }

.notif-panel {
  width: 360px;
  max-width: min(380px, calc(100vw - 24px));
  padding: 0;
  overflow: hidden;
  border-radius: 16px;
  border-color: color-mix(in srgb, var(--nm-gold) 22%, transparent);
  background: var(--nm-drawer-bg);
  box-shadow: 0 18px 48px rgba(0,0,0,0.55);
}
.notif-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--nm-line-soft);
}
.notif-head-title { font-size: 0.9rem; font-weight: 700; color: var(--nm-text); }
.notif-head-count {
  font-size: 0.68rem;
  font-weight: 700;
  color: var(--nm-gold-light);
  background: color-mix(in srgb, var(--nm-gold) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--nm-gold) 28%, transparent);
  padding: 2px 8px;
  border-radius: 999px;
  white-space: nowrap;
}
.notif-readall {
  margin-inline-start: auto;
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--nm-gold) 28%, transparent);
  background: color-mix(in srgb, var(--nm-gold) 8%, transparent);
  color: var(--nm-gold-light);
  font-family: inherit;
  font-size: 0.72rem;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.18s ease;
}
.notif-readall:hover { background: color-mix(in srgb, var(--nm-gold) 18%, transparent); filter: none; }

.notif-list {
  max-height: 380px;
  overflow-y: auto;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.notif-list::-webkit-scrollbar { width: 4px; }
.notif-list::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--nm-gold) 30%, transparent); border-radius: 4px; }

.notif-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px;
  font-size: 0.82rem;
  color: var(--nm-text);
  border-radius: 10px;
  transition: background-color 0.16s ease;
  text-decoration: none;
  cursor: pointer;
  border: 1px solid transparent;
}
.notif-item.unread { background: color-mix(in srgb, var(--nm-gold) 7%, transparent); border-color: color-mix(in srgb, var(--nm-gold) 14%, transparent); }
.notif-item:hover { background: color-mix(in srgb, var(--nm-text) 7%, transparent); }
.notif-item.unread:hover { background: color-mix(in srgb, var(--nm-gold) 12%, transparent); }
.notif-ico {
  width: 32px;
  height: 32px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.notif-text {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-width: 0;
  gap: 4px;
}
.notif-topline { display: flex; align-items: center; gap: 6px; min-width: 0; }
.notif-title { font-weight: 700; color: var(--nm-text); font-size: 0.82rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.notif-unread-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--nm-status-danger); flex-shrink: 0; box-shadow: 0 0 0 3px var(--nm-status-danger-bg); }
.notif-time { margin-inline-start: auto; font-size: 0.68rem; color: var(--nm-text-faint); white-space: nowrap; flex-shrink: 0; }
.notif-message {
  font-size: 0.75rem;
  color: var(--nm-text-dim);
  line-height: 1.65;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.notif-state {
  padding: 26px 16px;
  text-align: center;
  color: var(--nm-text-dim);
  font-size: 0.82rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.notif-retry {
  padding: 6px 14px;
  border-radius: 8px;
  border: 1px solid color-mix(in srgb, var(--nm-gold) 35%, transparent);
  background: color-mix(in srgb, var(--nm-gold) 10%, transparent);
  color: var(--nm-gold-light);
  font-family: inherit;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
}
.notif-retry:hover { background: color-mix(in srgb, var(--nm-gold) 20%, transparent); filter: none; }
.notif-foot {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 10px;
  border-top: 1px solid var(--nm-line-soft);
  color: var(--nm-gold-light);
  font-size: 0.78rem;
  font-weight: 600;
  text-decoration: none;
  background: var(--nm-bg-subtle);
  transition: background-color 0.18s ease;
}
.notif-foot:hover { background: color-mix(in srgb, var(--nm-gold) 10%, transparent); color: var(--nm-gold-hover); }

/* ─── Content ─── */
.content {
  flex: 1;
  padding: 24px;
  min-height: calc(100vh - 64px);
  overflow-x: hidden;          /* ✅ */
}

/* ─── Animations ─── */
.page-enter-active, .page-leave-active { transition: all 0.25s ease; }
.page-enter-from { opacity: 0; transform: translateY(8px); }
.page-leave-to { opacity: 0; transform: translateY(-8px); }
.dropdown-enter-active, .dropdown-leave-active { transition: all 0.2s ease; }
.dropdown-enter-from, .dropdown-leave-to { opacity: 0; transform: translateY(-6px); }
.sub-enter-active, .sub-leave-active { transition: all 0.2s ease; }
.sub-enter-from, .sub-leave-to { opacity: 0; transform: translateY(-4px); }
.fade-enter-active, .fade-leave-active { transition: opacity 0.3s ease; }
.fade-enter-from, .fade-leave-to { opacity: 0; }

/* ─── Tablet (≤ 1024px) ─── */
@media (max-width: 1024px) {
  .sidebar-overlay { display: block; }   /* ✅ overlay فعال */
  .sidebar-toggle { display: flex; }

  .main-wrapper {
    margin-right: 0 !important;           /* ✅ هیچ margin در موبایل */
    width: 100%;
  }
}

/* ─── Mobile (≤ 768px) ─── */
@media (max-width: 768px) {
  .content { padding: 12px; }
  .admin-header { padding: 0 12px; height: 56px; min-height: 56px; }
  .user-name { display: none; }

  /* dropdown تمام‌عرض در موبایل */
  .dropdown-panel {
    position: fixed;
    top: 60px;
    left: 8px;
    right: 8px;
    max-width: none;
    min-width: unset;
  }
  .notif-panel { width: auto; max-width: none; }
}

/* ─── Small Mobile (≤ 480px) ─── */
@media (max-width: 480px) {
  .breadcrumb-parent,
  .breadcrumb-sep { display: none; }      /* فقط عنوان صفحه نشان داده می‌شه */
}
</style>