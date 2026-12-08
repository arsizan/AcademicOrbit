// Bot check settings (Cloudflare Turnstile) for sign-up, login and "forgot password". Supabase Auth
// checks the token; the secret key is only in Supabase, never in the app, git or Vercel.

/** Public site key of the check (NEXT_PUBLIC_TURNSTILE_SITE_KEY). Empty = the forms work without it. */
export const TURNSTILE_SITE_KEY = (process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "").trim();

/** True when a site key is set. */
export const CAPTCHA_ENABLED = Boolean(TURNSTILE_SITE_KEY);

/** Cloudflare's script, loaded only on the pages that show the check. */
export const TURNSTILE_SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** Shown when a form is sent before the check is done. */
export const CAPTCHA_MISSING_MESSAGE = "Complete the security check first.";

/** True when Supabase refused a request because the bot check failed or was missing. */
export function isCaptchaError(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return code === "captcha_failed" || String(message || "").toLowerCase().includes("captcha");
}
