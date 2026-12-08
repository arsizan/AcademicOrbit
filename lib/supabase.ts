// The browser's Supabase client, shared by every page (auth, database, storage, realtime). The session is
// kept in cookies, so the server (proxy.ts) knows who is signed in. Only the public key is used here.

import { createBrowserClient } from '@supabase/ssr'
import { sameSitePath } from './safePath'

/** Project address (NEXT_PUBLIC_SUPABASE_URL). */
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
/** Public anon key (NEXT_PUBLIC_SUPABASE_ANON_KEY). Row Level Security protects the data. */
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

/** The client. Import it from here everywhere. */
export const supabase = createBrowserClient(supabaseUrl, supabaseKey)

/** True when this page load came from a password-reset email link. */
let openedFromRecoveryLink = false

// Listen as soon as the client starts: a reset link announces PASSWORD_RECOVERY only once.
if (typeof window !== 'undefined') {
  supabase.auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') openedFromRecoveryLink = true
    if (event === 'SIGNED_OUT') openedFromRecoveryLink = false
  })
}

/** Used by the reset-password page (only a reset link may set a new password there). */
export function isPasswordRecoverySession() {
  return openedFromRecoveryLink
}

/** Old localStorage key of the session (before the session moved to cookies). */
function legacySessionKey() {
  try {
    return `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`
  } catch {
    return ''
  }
}

/** Moves an old localStorage session into the cookies once, so nobody was signed out by the change. */
async function moveLegacySession() {
  const key = legacySessionKey()
  if (!key) return

  let saved: string | null = null
  try {
    saved = window.localStorage.getItem(key)
  } catch {
    return
  }
  if (!saved) return

  let finished = false
  try {
    const { data } = await supabase.auth.getSession()
    if (data.session) {
      finished = true
    } else {
      let old: { access_token?: unknown; refresh_token?: unknown } | null = null
      try {
        old = JSON.parse(saved)
      } catch {
        old = null
      }

      if (typeof old?.access_token !== 'string' || typeof old?.refresh_token !== 'string') {
        finished = true
      } else {
        const { data: moved, error } = await supabase.auth.setSession({
          access_token: old.access_token,
          refresh_token: old.refresh_token,
        })
        const status = Number((error as { status?: number } | null)?.status ?? 0)
        finished = Boolean(moved.session) || (status >= 400 && status < 500 && status !== 408 && status !== 429)
      }
    }
  } catch {
  }

  if (finished) {
    try {
      window.localStorage.removeItem(key)
      window.localStorage.removeItem(`${key}-code-verifier`)
    } catch {
    }
  }
}

/** Done when that move is finished; getCurrentUserSafe waits for it. */
export const sessionReady: Promise<void> =
  typeof window === 'undefined' ? Promise.resolve() : moveLegacySession()

/** Where to go after login (?next=): a path on this site that is not /auth/..., else /feed. */
export function safeNextPath(value: string | null | undefined, fallback = '/feed') {
  const path = sameSitePath(value)
  if (!path || /^\/auth([/?#]|$)/.test(path)) return fallback
  return path
}
