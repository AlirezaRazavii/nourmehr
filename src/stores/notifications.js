import { defineStore } from 'pinia';
import { adminApi } from '../services/adminApi';

const defaultFilters = () => ({ type: '', unread: false, q: '' });

export const useNotifications = defineStore('notifications', {
  state: () => ({
    // دراپ‌داون زنگوله (آخرین اعلان‌ها)
    recent: [],
    recentLoading: false,
    recentError: null,

    // شمارنده‌ها (برای بج زنگوله و تب‌ها)
    unreadCount: 0,
    counts: {},
    totalAll: 0,
    // اختلاف ساعت سرور با ساعت دستگاه کاربر (برای محاسبهٔ درست «چند وقت پیش»)
    serverOffset: 0,

    // صفحهٔ اعلان‌ها
    list: [],
    total: 0,
    page: 1,
    limit: 15,
    totalPages: 1,
    filters: defaultFilters(),
    listLoading: false,
    listError: null,
    listLoaded: false,

    // شمارنده‌های داخلی برای جلوگیری از هم‌پوشانی درخواست‌ها
    _recentSeq: 0,
    _listSeq: 0,
  }),

  actions: {
    applyMeta(res) {
      if (!res) return;
      if (typeof res.unreadCount === 'number') this.unreadCount = res.unreadCount;
      if (res.counts && typeof res.counts === 'object') this.counts = res.counts;
      if (typeof res.totalAll === 'number') this.totalAll = res.totalAll;
      if (typeof res.serverTime === 'number') this.serverOffset = res.serverTime - Date.now();
    },

    async fetchRecent({ silent = false } = {}) {
      const seq = ++this._recentSeq;
      if (!silent) this.recentLoading = true;
      this.recentError = null;
      try {
        const res = await adminApi.getNotifications({ limit: 8 });
        if (seq !== this._recentSeq) return;
        if (res?.success) {
          this.recent = res.data || [];
          this.applyMeta(res);
        } else {
          this.recentError = res?.message || 'خطا در دریافت اعلان‌ها';
        }
      } catch (err) {
        if (seq !== this._recentSeq) return;
        this.recentError = err.response?.data?.message || err.message || 'خطا در دریافت اعلان‌ها';
      } finally {
        if (seq === this._recentSeq) this.recentLoading = false;
      }
    },

    async fetchList({ silent = false } = {}) {
      const seq = ++this._listSeq;
      if (!silent) this.listLoading = true;
      this.listError = null;
      try {
        const params = { page: this.page, limit: this.limit };
        if (this.filters.type) params.type = this.filters.type;
        if (this.filters.unread) params.unread = '1';
        if (this.filters.q && this.filters.q.trim()) params.q = this.filters.q.trim();
        const res = await adminApi.getNotifications(params);
        if (seq !== this._listSeq) return;
        if (res?.success) {
          this.list = res.data || [];
          this.total = res.total || 0;
          this.totalPages = res.totalPages || 1;
          if (typeof res.page === 'number') this.page = res.page;
          this.listLoaded = true;
          this.applyMeta(res);
        } else {
          this.listError = res?.message || 'خطا در دریافت اعلان‌ها';
        }
      } catch (err) {
        if (seq !== this._listSeq) return;
        this.listError = err.response?.data?.message || err.message || 'خطا در دریافت اعلان‌ها';
      } finally {
        if (seq === this._listSeq) this.listLoading = false;
      }
    },

    async initList() {
      this.filters = defaultFilters();
      this.page = 1;
      return this.fetchList();
    },

    setFilter(patch = {}) {
      this.filters = { ...this.filters, ...patch };
      this.page = 1;
      return this.fetchList();
    },

    goToPage(p) {
      const target = Math.min(Math.max(1, p), this.totalPages || 1);
      if (target === this.page) return Promise.resolve();
      this.page = target;
      return this.fetchList();
    },

    _find(id) {
      return this.recent.find((n) => n._id === id) || this.list.find((n) => n._id === id);
    },

    _patchLocal(id, patch) {
      const inRecent = this.recent.find((n) => n._id === id);
      if (inRecent) Object.assign(inRecent, patch);
      const inList = this.list.find((n) => n._id === id);
      if (inList) Object.assign(inList, patch);
    },

    _bumpCount(type, delta) {
      this.unreadCount = Math.max(0, this.unreadCount + delta);
      const current = Number(this.counts?.[type] || 0);
      this.counts = { ...this.counts, [type]: Math.max(0, current + delta) };
    },

    async markAsRead(id) {
      const target = this._find(id);
      if (!target || target.isRead) return true;
      const type = target.type;
      this._patchLocal(id, { isRead: true, readAt: new Date().toISOString() });
      this._bumpCount(type, -1);
      try {
        const res = await adminApi.markNotificationRead(id);
        if (res && typeof res.unreadCount === 'number') this.unreadCount = res.unreadCount;
        if (this.filters.unread && this.listLoaded) this.fetchList({ silent: true });
        return true;
      } catch (err) {
        this._patchLocal(id, { isRead: false, readAt: null });
        this._bumpCount(type, 1);
        console.error('Error marking notification as read:', err);
        return false;
      }
    },

    async markAsUnread(id) {
      const target = this._find(id);
      if (!target || !target.isRead) return true;
      const type = target.type;
      this._patchLocal(id, { isRead: false, readAt: null });
      this._bumpCount(type, 1);
      try {
        const res = await adminApi.markNotificationUnread(id);
        if (res && typeof res.unreadCount === 'number') this.unreadCount = res.unreadCount;
        return true;
      } catch (err) {
        this._patchLocal(id, { isRead: true, readAt: new Date().toISOString() });
        this._bumpCount(type, -1);
        console.error('Error marking notification as unread:', err);
        return false;
      }
    },

    async markAllAsRead() {
      if (!this.unreadCount) return true;
      const prevUnread = this.unreadCount;
      const prevCounts = { ...this.counts };
      const now = new Date().toISOString();
      this.recent.forEach((n) => { n.isRead = true; n.readAt = now; });
      this.list.forEach((n) => { n.isRead = true; n.readAt = now; });
      this.unreadCount = 0;
      const zero = {};
      Object.keys(this.counts).forEach((key) => { zero[key] = 0; });
      this.counts = zero;
      try {
        await adminApi.markAllNotificationsRead();
        if (this.filters.unread && this.listLoaded) this.fetchList({ silent: true });
        return true;
      } catch (err) {
        this.unreadCount = prevUnread;
        this.counts = prevCounts;
        // همگام‌سازی مجدد با سرور
        this.fetchRecent({ silent: true });
        if (this.listLoaded) this.fetchList({ silent: true });
        console.error('Error marking all notifications as read:', err);
        return false;
      }
    },

    async deleteNotification(id) {
      const target = this._find(id);
      try {
        const res = await adminApi.deleteNotification(id);
        this.recent = this.recent.filter((n) => n._id !== id);
        this.list = this.list.filter((n) => n._id !== id);
        if (this.total > 0) this.total -= 1;
        if (this.totalAll > 0) this.totalAll -= 1;
        if (target && !target.isRead) {
          this._bumpCount(target.type, -1);
        }
        if (res && typeof res.unreadCount === 'number') this.unreadCount = res.unreadCount;
        // اگر صفحهٔ جاری خالی شد ولی اعلان بیشتری هست، صفحه را جبران کن
        if (this.listLoaded && !this.list.length && this.total > 0) {
          const targetPage = Math.min(this.page, Math.max(1, Math.ceil(this.total / this.limit)));
          this.page = targetPage;
          await this.fetchList({ silent: true });
        }
        return true;
      } catch (err) {
        console.error('Error deleting notification:', err);
        return false;
      }
    },

    async clearRead() {
      try {
        await adminApi.clearReadNotifications();
        this.recent = this.recent.filter((n) => !n.isRead);
        this.list = this.list.filter((n) => !n.isRead);
        this.page = 1;
        await Promise.all([
          this.fetchRecent({ silent: true }),
          this.listLoaded ? this.fetchList() : Promise.resolve(),
        ]);
        return true;
      } catch (err) {
        console.error('Error clearing read notifications:', err);
        return false;
      }
    },
  },
});
