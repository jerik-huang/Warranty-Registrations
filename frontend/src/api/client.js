import axios from 'axios'

const TOKEN_KEY = 'warranty_admin_token'

/**
 * Axios instance with base configuration.
 * Request interceptor: attach Bearer token from localStorage.
 * Response interceptor: handle 401 by clearing token and redirecting to login.
 */
const apiClient = axios.create({
  baseURL: '/',  // Proxy handles /api -> localhost:8000
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
})

// Request interceptor: attach token
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem(TOKEN_KEY)
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    return config
  },
  (error) => {
    return Promise.reject(error)
  }
)

// Response interceptor: handle 401
apiClient.interceptors.response.use(
  (response) => {
    return response
  },
  (error) => {
    if (error.response) {
      const { status } = error.response

      // 401 Unauthorized: token expired or invalid
      if (status === 401) {
        localStorage.removeItem(TOKEN_KEY)

        // Only redirect if we're on an admin page (avoid redirecting on login page)
        const currentPath = window.location.pathname
        if (currentPath.startsWith('/admin') && currentPath !== '/admin/login') {
          window.location.href = '/admin/login'
        }
      }
    }
    return Promise.reject(error)
  }
)

export { TOKEN_KEY }
export default apiClient
