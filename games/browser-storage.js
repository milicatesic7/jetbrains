const fallback = new Map();

export const storage = {
  getItem(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return fallback.get(key) ?? null;
    }
  },
  setItem(key, value) {
    fallback.set(key, value);
    try {
      localStorage.setItem(key, value);
    } catch {
      // Blocked storage still allows a session in this tab.
    }
  },
  removeItem(key) {
    fallback.delete(key);
    try {
      localStorage.removeItem(key);
    } catch {
      // The in-memory session has already been cleared.
    }
  },
};
