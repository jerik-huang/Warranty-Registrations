import { create } from 'zustand'
import { USER_TOKEN_KEY } from '../api/client'
import { userLogout } from '../api'

/**
 * Zustand store for the regular end-user account (普通用户).
 * Holds the user JWT and the profile returned by /api/auth/me.
 * Persisted in localStorage under USER_TOKEN_KEY.
 */
export const useUserStore = create((set, get) => ({
  token: localStorage.getItem(USER_TOKEN_KEY) || null,
  email: null,
  displayName: null,
  phone: null,
  isVerified: false,
  status: null,
  userId: null,

  /**
   * Store token + profile after a successful login / register / me.
   * @param {string} token
   * @param {object} profile - { id, email, display_name, phone, is_verified, status }
   */
  setSession: (token, profile = {}) => {
    localStorage.setItem(USER_TOKEN_KEY, token)
    set({
      token,
      userId: profile.id ?? null,
      email: profile.email ?? null,
      displayName: profile.display_name ?? null,
      phone: profile.phone ?? null,
      isVerified: !!profile.is_verified,
      status: profile.status ?? null,
    })
  },

  /** Refresh the in-memory profile from a /api/auth/me payload. */
  setProfile: (profile = {}) => {
    set({
      userId: profile.id ?? get().userId,
      email: profile.email ?? get().email,
      displayName: profile.display_name ?? get().displayName,
      phone: profile.phone ?? get().phone,
      isVerified: !!profile.is_verified,
      status: profile.status ?? get().status,
    })
  },

  /** True when a user token is present (logged in). */
  isLoggedIn: () => !!get().token,

  /** Clear the session on logout. */
  clear: () => {
    localStorage.removeItem(USER_TOKEN_KEY)
    set({
      token: null,
      userId: null,
      email: null,
      displayName: null,
      phone: null,
      isVerified: false,
      status: null,
    })
  },

  /** Log out: revoke the token server-side (best-effort), then clear locally. */
  logout: async () => {
    try {
      await userLogout()
    } catch (e) {
      // Network/API errors must not block the local logout.
    }
    get().clear()
  },
}))
