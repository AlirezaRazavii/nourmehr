// src/services/orderingApi.js
import api from './api'

export const getOrderingScopes = () => api.get('/admin/ordering/scopes')
export const getOrdering = (scope) => api.get('/admin/ordering', { params: { scope } })
export const saveOrdering = (scope, productIds) => api.put('/admin/ordering', { scope, productIds })
export const resetOrdering = (scope) => api.delete('/admin/ordering', { params: { scope } })