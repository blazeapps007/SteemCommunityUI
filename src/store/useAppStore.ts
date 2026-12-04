import { create } from 'zustand';
import { fetchAccounts } from '@/services/steem.accounts';
import { getAvatarUrl } from '@/services/avatar';

export interface SteemUser {
  username: string;
  avatar: string;
  loginMethod: 'keychain' | 'posting_key';
}

/** Signed-in user, kept for the browser session. Ownership is proven at login (Keychain signature
 * or posting-key check) entirely in the browser; there is no server session. */
function loadUser(): SteemUser | null {
  try {
    const raw = sessionStorage.getItem('wox_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

interface AppState {
  currentUser: SteemUser | null;
  login: (username: string, loginMethod: 'keychain' | 'posting_key') => void;
  logout: () => void;
}

export const useAppStore = create<AppState>((set) => ({
  currentUser: loadUser(),
  login: async (username, loginMethod) => {
    // Set immediately with fallback avatar so UI doesn't wait
    const fallbackUser: SteemUser = {
      username,
      avatar: getAvatarUrl(username),
      loginMethod,
    };
    sessionStorage.setItem('wox_user', JSON.stringify(fallbackUser));
    set({ currentUser: fallbackUser });

    // Then fetch real profile image from blockchain and update
    try {
      const [profile] = await fetchAccounts([username]);
      if (profile?.profileImage) {
        const user: SteemUser = { ...fallbackUser, avatar: profile.profileImage };
        sessionStorage.setItem('wox_user', JSON.stringify(user));
        set({ currentUser: user });
      }
    } catch {
      // keep fallback avatar
    }
  },
  logout: () => {
    sessionStorage.removeItem('wox_user');
    sessionStorage.removeItem('wox_jwt'); // left over from older versions
    sessionStorage.removeItem('posting_key');
    set({ currentUser: null });
  },
}));
