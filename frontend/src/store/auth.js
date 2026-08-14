import { create } from 'zustand'
import { TOKEN_KEY } from '../api/client'

const ROLE_KEY = 'admin_role'
const PERMS_KEY = 'admin_perms'

/**
 * Zustand store for authentication state.
 * Manages the JWT token, the admin's role, and the permission list
 * returned by the login endpoint (used for RBAC gating in the UI).
 * Token / role / permissions are persisted in localStorage.
 */
export const useAuthStore = create((set, get) => ({
  // Read initial values from localStorage
  token: localStorage.getItem(TOKEN_KEY) || null,
  role: localStorage.getItem(ROLE_KEY) || null,
  permissions: JSON.parse(localStorage.getItem(PERMS_KEY) || '[]'),

  /**
   * Set the token (and optionally role + permissions) after a successful login.
   * @param {string} token
   * @param {string|null} role
   * @param {string[]} permissions
   */
  setToken: (token, role = null, permissions = []) => {
    localStorage.setItem(TOKEN_KEY, token)
    if (role !== null) localStorage.setItem(ROLE_KEY, role)
    localStorage.setItem(PERMS_KEY, JSON.stringify(permissions))
    set({ token, role, permissions })
  },

  /**
   * Check whether the current admin holds a permission code.
   * @param {string} code
   * @returns {boolean}
   */
  hasPerm: (code) => (get().permissions || []).includes(code),

  /**
   * Clear the token / role / permissions on logout.
   */
  clearToken: () => {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(ROLE_KEY)
    localStorage.removeItem(PERMS_KEY)
    set({ token: null, role: null, permissions: [] })
  },
}))
