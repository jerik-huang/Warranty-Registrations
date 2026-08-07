import { create } from 'zustand'
import { TOKEN_KEY } from '../api/client'

/**
 * Zustand store for authentication state.
 * Manages the JWT token and login/logout actions.
 * Token is persisted in localStorage.
 */
export const useAuthStore = create((set, get) => ({
  // Read initial token from localStorage
  token: localStorage.getItem(TOKEN_KEY) || null,

  /**
   * Check if the user is authenticated.
   * @returns {boolean}
   */
  isAuthenticated: () => {
    return !!get().token
  },

  /**
   * Set the token after successful login.
   * @param {string} token
   */
  setToken: (token) => {
    localStorage.setItem(TOKEN_KEY, token)
    set({ token })
  },

  /**
   * Clear the token on logout.
   */
  clearToken: () => {
    localStorage.removeItem(TOKEN_KEY)
    set({ token: null })
  },
}))
