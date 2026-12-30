import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getActivePopups, trackPopupEvent } from '../services/popupApi'

const CACHE_TTL = 60 * 1000
const KEY_PREFIX = 'nm_popup_'

const safe = (fn, fallback = null) => {
  try { return fn() } catch { return fallback }
}

export const usePopupsStore = defineStore('popups', () => {
  const popups = ref([])
  const loaded = ref(false)
  const loading = ref(false)
  const lang = ref('')
  const serverTime = ref(Date.now())
  let fetchedAt = 0
  let inflight = null

  const cacheKey = (l) => `popups_v1_${l}`

  const readCache = (l) => {
    const raw = safe(() => sessionStorage.getItem(cacheKey(l)))
    if (!raw) return null
    try {
      const p = JSON.parse(raw)
      if (!p || Date.now() - p.t > CACHE_TTL) return null
      return p
    } catch { return null }
  }

  const writeCache = (l, data, srvTime) => {
    safe(() => sessionStorage.setItem(cacheKey(l), JSON.stringify({ t: Date.now(), s: srvTime, data })))
  }

  const load = async (l = 'fa', { force = false } = {}) => {
    if (!force && loaded.value && lang.value === l && Date.now() - fetchedAt < CACHE_TTL) {
      return popups.value
    }

    if (inflight) {
      try { await inflight } catch { /* ignore */ }
      if (lang.value === l && loaded.value) return popups.value
    }

    const cached = force ? null : readCache(l)
    if (cached && Array.isArray(cached.data)) {
      popups.value = cached.data
      serverTime.value = Number(cached.s) || Date.now()
      lang.value = l
      loaded.value = true
      fetchedAt = Date.now()
      return popups.value
    }

    loading.value = true
    lang.value = l
    inflight = getActivePopups()
      .then((res) => {
        const data = Array.isArray(res.data?.data) ? res.data.data : []
        const srvTime = Number(res.data?.serverTime) || Date.now()
        popups.value = data
        serverTime.value = srvTime
        loaded.value = true
        fetchedAt = Date.now()
        writeCache(l, data, srvTime)
        return data
      })
      .catch(() => {
        popups.value = []
        loaded.value = true
        return []
      })
      .finally(() => {
        loading.value = false
        inflight = null
      })

    return inflight
  }

  const track = (id, type) => {
    if (!id || !type) return
    trackPopupEvent(id, type).catch(() => {})
  }

  /* ───────── کنترل تکرار نمایش ───────── */
  const dayStamp = () => {
    const d = new Date()
    const p = (n) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
  }

  const canShow = (popup) => {
    const freq = popup?.frequency || 'session'
    if (freq === 'always') return true
    const key = KEY_PREFIX + popup.id
    if (freq === 'session') return safe(() => sessionStorage.getItem(key) !== '1', true)
    if (freq === 'once') return safe(() => localStorage.getItem(key) !== '1', true)
    if (freq === 'daily') {
      const raw = safe(() => localStorage.getItem(key))
      if (!raw) return true
      try {
        const p = JSON.parse(raw)
        return p.day !== dayStamp()
      } catch { return true }
    }
    return true
  }

  const markSeen = (popup) => {
    const freq = popup?.frequency || 'session'
    const key = KEY_PREFIX + popup.id
    if (freq === 'session') safe(() => sessionStorage.setItem(key, '1'))
    else if (freq === 'once') safe(() => localStorage.setItem(key, '1'))
    else if (freq === 'daily') safe(() => localStorage.setItem(key, JSON.stringify({ day: dayStamp() })))
  }

  return { popups, loaded, loading, lang, serverTime, load, track, canShow, markSeen }
})
