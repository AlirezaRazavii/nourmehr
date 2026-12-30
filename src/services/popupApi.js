import api from './api'

// ---- عمومی ----
export const getActivePopups = () => api.get('/popups/active')
export const trackPopupEvent = (id, type) => api.post(`/popups/${id}/event`, { type })

// ---- ادمین ----
export const getPopupsAdmin = () => api.get('/admin/popups')
export const getPopupOptions = () => api.get('/admin/popups/options')
export const createPopup = (data) => api.post('/admin/popups', data)
export const updatePopup = (id, data) => api.put(`/admin/popups/${id}`, data)
export const deletePopup = (id) => api.delete(`/admin/popups/${id}`)

export const uploadPopupImage = (file) => {
  const fd = new FormData()
  fd.append('image', file)
  return api.post('/admin/popups/upload', fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  })
}
