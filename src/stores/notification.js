import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { apiRequest } from '@/services/api'
import { getCookie } from '@/utils/cookies'

export function isItemRead(n) {
  if (!n) return true
  if (n.is_read === true || n.is_read === 1 || n.is_read === '1' || n.is_read === 'true') {
    return true
  }
  const status = String(n.status || '').toUpperCase().trim()
  if (status === 'READ') {
    return true
  }
  if (n.read_at !== null && n.read_at !== undefined && n.read_at !== '') {
    return true
  }
  return false
}

export const useNotificationStore = defineStore('notification', () => {
  const notifications = ref([])
  const loading = ref(false)
  const totalUnread = ref(0)
  let pollTimer = null
  let burstTimers = []
  let listenersAttached = false
  let inFlightRequest = null
  let lastFetchedAt = 0

  const unreadCount = computed(() => totalUnread.value)

  const knownIds = new Set()
  let initialFetchDone = false

  function fetchNotifications({ force = false } = {}) {
    const token = localStorage.getItem('token') || (typeof document !== 'undefined' ? getCookie('token') : '')
    if (!token) return Promise.resolve()

    // Dashboard components can ask for the same data while mounting. Reuse
    // the active request and avoid duplicate requests during first paint.
    if (inFlightRequest) return inFlightRequest
    if (!force && Date.now() - lastFetchedAt < 1200) return Promise.resolve()

    inFlightRequest = (async () => {
      try {
      const user = JSON.parse(localStorage.getItem('user') || '{}')
      const isAdmin = user.role === 'admin'
      const endpoint = isAdmin ? '/admin/notification?page=1&limit=50' : '/auth/user/notifications?page=1&limit=50'

      const res = await apiRequest(endpoint)
      const list = Array.isArray(res) ? res : (res.data || res.notifications || [])

      // Merge optimistic unread items from notifications.value if any exist
      const localPendingUnread = notifications.value.filter(
        (local) => !isItemRead(local) && !list.some((server) => (server.notification_id || server.id) === (local.notification_id || local.id))
      )
      const fullList = [...localPendingUnread, ...list]
      notifications.value = fullList

      const unreadList = fullList.filter((n) => !isItemRead(n))

      if (typeof res.unread_count === 'number' && localPendingUnread.length === 0) {
        totalUnread.value = res.unread_count
      } else if (typeof res.total_unread === 'number' && localPendingUnread.length === 0) {
        totalUnread.value = res.total_unread
      } else {
        totalUnread.value = unreadList.length
      }

      // After initial load, detect truly new unread items and fire popups
      if (initialFetchDone) {
        const now = Date.now()
        const newItems = unreadList.filter((n) => {
          const id = n.notification_id || n.id
          if (!id || knownIds.has(id)) return false
          if (n.created_at) {
            const cTime = new Date(n.created_at).getTime()
            if (cTime < now - 60000) return false
          }
          return true
        })
        newItems.forEach((n) => {
          window.dispatchEvent(new CustomEvent('new-notification', { detail: n }))
        })
      }

      // Update known IDs
      list.forEach((n) => {
        const id = n.notification_id || n.id
        if (id) knownIds.add(id)
      })
      initialFetchDone = true

      } catch (_) {
        // Notification updates are non-critical and should never block the UI.
      } finally {
        lastFetchedAt = Date.now()
        inFlightRequest = null
      }
    })()

    return inFlightRequest
  }

  function incrementUnread(newNotification) {
    if (newNotification) {
      const id = newNotification.notification_id || newNotification.id
      const exists = id && notifications.value.some(n => (n.notification_id || n.id) === id)
      if (!exists) {
        notifications.value.unshift(newNotification)
      }
    }
    totalUnread.value++
    // Schedule a background sync to keep state accurate with database
    setTimeout(() => {
      fetchNotifications()
    }, 1000)
  }

  function decrementUnread(id) {
    totalUnread.value = Math.max(0, totalUnread.value - 1)
    if (id) {
      const target = notifications.value.find(n => (n.notification_id || n.id) === id)
      if (target) {
        target.status = 'READ'
        target.is_read = true
        target.read_at = new Date().toISOString()
      }
    }
  }

  function markAllRead() {
    totalUnread.value = 0
    notifications.value.forEach((n) => {
      n.status = 'READ'
      n.is_read = true
      n.read_at = new Date().toISOString()
    })
  }

  function handleVisibilityOrFocus() {
    if (document.visibilityState === 'visible') {
      fetchNotifications()
    }
  }

  function startPolling() {
    // Initial fetch immediately
    fetchNotifications()

    // One delayed sync catches notifications created just after login without
    // issuing four extra requests during the dashboard's first paint.
    clearBurstTimers()
    const delays = [1500]
    burstTimers = delays.map((delay) => setTimeout(() => fetchNotifications(), delay))

    // Socket.IO handles live updates; polling is a low-frequency fallback.
    if (!pollTimer) {
      pollTimer = setInterval(() => {
        if (document.visibilityState === 'visible') fetchNotifications()
      }, 15000)
    }

    if (!listenersAttached && typeof window !== 'undefined') {
      window.addEventListener('focus', handleVisibilityOrFocus)
      document.addEventListener('visibilitychange', handleVisibilityOrFocus)
      listenersAttached = true
    }
  }

  function clearBurstTimers() {
    burstTimers.forEach(t => clearTimeout(t))
    burstTimers = []
  }

  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
    clearBurstTimers()
    if (listenersAttached && typeof window !== 'undefined') {
      window.removeEventListener('focus', handleVisibilityOrFocus)
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus)
      listenersAttached = false
    }
  }

  return {
    notifications,
    loading,
    totalUnread,
    unreadCount,
    fetchNotifications,
    incrementUnread,
    decrementUnread,
    markAllRead,
    startPolling,
    stopPolling,
  }
})
