import axios from 'axios'

const TOKEN_KEY = 'warranty_admin_token'
const USER_TOKEN_KEY = 'warranty_user_token'

/**
 * Admin API client. Attaches the admin JWT (warranty_admin_token) to requests.
 */
const apiClient = axios.create({
  baseURL: '/', // Proxy (dev) or single-process backend (prod) handles /api
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
})

apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem(TOKEN_KEY)
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error)
)

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      localStorage.removeItem(TOKEN_KEY)
      const currentPath = window.location.pathname
      if (currentPath.startsWith('/admin') && currentPath !== '/admin/login') {
        window.location.href = '/admin/login'
      }
    }
    return Promise.reject(error)
  }
)

/**
 * User (普通用户) API client. Attached the user JWT (warranty_user_token).
 * Used by the public warranty submission too, so anonymous requests simply
 * omit the token while logged-in users get their record linked server-side.
 */
const userClient = axios.create({
  baseURL: '/',
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
})

userClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem(USER_TOKEN_KEY)
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => Promise.reject(error)
)

userClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      localStorage.removeItem(USER_TOKEN_KEY)
      const currentPath = window.location.pathname
      if (
        currentPath.startsWith('/user') &&
        currentPath !== '/user/login' &&
        currentPath !== '/user/register' &&
        currentPath !== '/user/forgot-password' &&
        currentPath !== '/user/reset-password' &&
        currentPath !== '/user/verify-email'
      ) {
        window.location.href = '/user/login'
      }
    }
    return Promise.reject(error)
  }
)

export { TOKEN_KEY, USER_TOKEN_KEY }
export { apiClient, userClient }
export default apiClient
