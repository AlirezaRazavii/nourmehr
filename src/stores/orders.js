import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import api from '../services/api'

export const useOrders = defineStore('orders', () => {
  const orders = ref([])
  const currentOrder = ref(null)
  const isLoading = ref(false)
  const error = ref(null)

  const fetchOrders = async () => {
    isLoading.value = true
    try {
      const response = await api.get('/orders')
      orders.value = response.data.data
      return { success: true, data: orders.value }
    } catch (err) {
      error.value = err.response?.data?.message
      return { success: false, error: error.value }
    } finally {
      isLoading.value = false
    }
  }

  const fetchOrderById = async (id) => {
    isLoading.value = true
    try {
      const response = await api.get(`/orders/${id}`)
      currentOrder.value = response.data.data
      return { success: true, data: currentOrder.value }
    } catch (err) {
      error.value = err.response?.data?.message
      return { success: false, error: error.value }
    } finally {
      isLoading.value = false
    }
  }

  const createOrder = async (orderData) => {
    isLoading.value = true
    try {
      const payload = {
        shippingInfo: orderData.shippingInfo,
        paymentMethod: orderData.paymentMethod || 'online',
        discountCode: orderData.discountCode,
        acceptCreditFee: orderData.acceptCreditFee === true,
        items: orderData.items.map(item => ({
          productId: item.productId,
          quantity: item.quantity
        }))
      }
      const response = await api.post('/orders', payload)
      const newOrder = response.data.order
      // اگر سفارشِ استفاده‌مجدد است، نسخه قبلی در لیست را جایگزین کن (نه تکراری)
      orders.value = [newOrder, ...orders.value.filter(o => o._id !== newOrder._id)]
      currentOrder.value = newOrder
      return { success: true, order: newOrder }
    } catch (err) {
      error.value = err.response?.data?.message
      return { success: false, error: error.value }
    } finally {
      isLoading.value = false
    }
  }

  const cancelOrder = async (id) => {
    try {
      const response = await api.put(`/orders/${id}/cancel`)
      const index = orders.value.findIndex(o => o._id === id || o.id === id)
      if (index !== -1) orders.value[index].status = 'cancelled'
      return { success: true, message: response.data.message }
    } catch (err) {
      return { success: false, error: err.response?.data?.message }
    }
  }

  const getOrderStatus = async (id) => {
    const order = orders.value.find(o => o._id === id || o.id === id)
    return order?.status || null
  }

  const getStatusStyle = (status) => {
    const styles = {
      pending: { bg: 'var(--nm-status-warning-bg)', color: 'var(--nm-status-warning)', icon: '⏳', text: 'در انتظار' },
      awaiting_payment: { bg: 'var(--nm-status-warning-bg)', color: 'var(--nm-status-warning)', icon: '💰', text: 'در انتظار پرداخت' },
      confirmed: { bg: 'var(--nm-status-success-bg)', color: 'var(--nm-status-success)', icon: '✓', text: 'تأیید شده' },
      processing: { bg: 'var(--nm-status-info-bg)', color: 'var(--nm-status-info)', icon: '⚙️', text: 'در حال پردازش' },
      shipped: { bg: 'var(--nm-status-purple-bg)', color: 'var(--nm-status-purple)', icon: '🚚', text: 'ارسال شده' },
      delivered: { bg: 'var(--nm-status-success-bg)', color: 'var(--nm-status-success)', icon: '📦', text: 'تحویل داده شده' },
      cancelled: { bg: 'var(--nm-status-danger-bg)', color: 'var(--nm-status-danger)', icon: '✕', text: 'لغو شده' },
      refunded: { bg: 'var(--nm-status-neutral-bg)', color: 'var(--nm-status-neutral)', icon: '↩', text: 'بازگشت وجه' }
    }
    return styles[status] || styles.pending
  }

  return {
    state: { orders, currentOrder, isLoading, error },
    orders,
    currentOrder,
    isLoading,
    error,
    fetchOrders,
    fetchOrderById,
    createOrder,
    cancelOrder,
    getOrderStatus,
    getStatusStyle
  }
})