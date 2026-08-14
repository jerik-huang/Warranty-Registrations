import { create } from 'zustand'

export const HK = 'Asia/Hong_Kong'
export const UTC = 'UTC'

const TZ_KEY = 'warranty_tz'

function loadTz() {
  try {
    return localStorage.getItem(TZ_KEY) || HK
  } catch {
    return HK
  }
}

/**
 * Global timezone preference. Exactly one zone is displayed at a time.
 * Default is Asia/Hong_Kong (GMT+8). Components subscribe to `tz` (normally via
 * useFormatTime) so changing it re-renders every timestamp on screen.
 */
export const useTzStore = create((set) => ({
  tz: loadTz(),
  setTz: (tz) => {
    try {
      localStorage.setItem(TZ_KEY, tz)
    } catch {
      /* ignore */
    }
    set({ tz })
  },
}))
