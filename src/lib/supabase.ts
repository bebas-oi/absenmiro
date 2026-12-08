import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Read from env or local storage configuration
const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SUPABASE_URL || '';
const envKey = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SUPABASE_ANON_KEY || '';

function safeStorageGet(key: string): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

const localUrl = safeStorageGet('supabase_custom_url');
const localKey = safeStorageGet('supabase_custom_key');

export const SUPABASE_URL = localUrl || envUrl;
export const SUPABASE_ANON_KEY = localKey || envKey;

export const isSupabaseConfigured = Boolean(
  SUPABASE_URL &&
  SUPABASE_ANON_KEY &&
  SUPABASE_URL.startsWith('https://') &&
  !SUPABASE_URL.includes('your-project')
);

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) {
    return null;
  }
  if (!client) {
    try {
      client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
        },
        realtime: {
          params: {
            eventsPerSecond: 10,
          },
        },
      });
    } catch (err) {
      console.warn('[Supabase] Init error:', err);
      client = null;
    }
  }
  return client;
}

export function saveCustomSupabaseConfig(url: string, key: string) {
  if (typeof window !== 'undefined') {
    try {
      if (url.trim() && key.trim()) {
        window.localStorage.setItem('supabase_custom_url', url.trim());
        window.localStorage.setItem('supabase_custom_key', key.trim());
      } else {
        window.localStorage.removeItem('supabase_custom_url');
        window.localStorage.removeItem('supabase_custom_key');
      }
    } catch {
      // ignore storage restrictions
    }
    // Reset instance
    client = null;
  }
}
