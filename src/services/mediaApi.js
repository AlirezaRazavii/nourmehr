// src/services/mediaApi.js
import api from './api'

// کتابخانهٔ رسانه
export const getMedia = (params = {}) => api.get('/admin/media', { params })
export const getMediaStats = (refresh = false) =>
  api.get('/admin/media/stats', { params: refresh ? { refresh: 1 } : {} })
export const getMediaUsage = (key) => api.get('/admin/media/usage', { params: { key } })

// حذف به سطل زباله (سرور فایل‌های در‌استفاده را رد می‌کند)
export const deleteMedia = (keys, reason = 'manual') =>
  api.post('/admin/media/delete', { keys, reason })

// پاک‌سازی یتیم‌ها — dryRun فقط پیش‌نمایش می‌دهد
export const purgeOrphans = (payload = {}) => api.post('/admin/media/purge-orphans', payload)


// ---------------- سطل زباله ----------------
export const getTrash = (params = {}) => api.get('/admin/media/trash', { params })
export const restoreTrash = (keys) => api.post('/admin/media/trash/restore', { keys })
// payload: { keys: [...] } یا { all: true }
export const purgeTrash = (payload) => api.post('/admin/media/trash/purge', payload)
// تامبنیل سطل — فایل‌های سطل سرو عمومی ندارند و توکن در هدر است، پس blob می‌گیریم
export const getTrashThumb = (key) =>
  api.get('/admin/media/trash/preview', { params: { key }, responseType: 'blob' })