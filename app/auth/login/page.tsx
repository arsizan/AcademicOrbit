"use client";

// Log in page (/auth/login): email + password + bot check, then goes to the page the visitor wanted
// (?next=, added by proxy.ts) or to the Feed.

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { safeNextPath, supabase } from "@/lib/supabase";
import { getCurrentUserSafe } from "@/lib/authSafe";
import { friendlyAuthError } from "@/lib/feedback";
import { CAPTCHA_ENABLED, CAPTCHA_MISSING_MESSAGE } from "@/lib/captcha";
import TurnstileWidget from "@/components/TurnstileWidget";
import AuthShell, { AUTH_BUTTON, AUTH_ERROR, AUTH_INPUT, AUTH_LABEL, AUTH_LINK } from "@/components/auth/AuthShell";
import PasswordInput from "@/components/auth/PasswordInput";

/**
 * Reads ?next= from the address (set by proxy.ts); safeNextPath() keeps it only if it is a page on this site.
 * Falls back to /feed. Called by goToNextPage().
 */
function nextPathFromUrl() {
  if (typeof window === "undefined") return "/feed";
  return safeNextPath(new URLSearchParams(window.location.search).get("next"));
}

/** Opens the next page with a full page load. Called after a successful login and when already signed in. */
function goToNextPage() {
  window.location.replace(nextPathFromUrl());
}

/** The login form. */
export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);

  // On open: if the visitor is already signed in, go straight on (goToNextPage).
  useEffect(() => {
    let cancelled = false;

    getCurrentUserSafe()
      .then((user) => {
        if (user && !cancelled) goToNextPage();
      })
      .catch(() => {
      });

    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Runs when the form is sent (onSubmit). Uses email, password and the Turnstile token from state,
   * calls supabase.auth.signInWithPassword; shows a friendly error next to the form if it fails.
   */
  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;

    setErrorMessage("");

    if (!email.trim() || !password) {
      setErrorMessage("Enter your email and password.");
      return;
    }

    if (CAPTCHA_ENABLED && !captchaToken) {
      setErrorMessage(CAPTCHA_MISSING_MESSAGE);
      return;
    }

    setLoading(true);
    let leaving = false;

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
        ...(CAPTCHA_ENABLED ? { options: { captchaToken } } : {}),
      });

      if (error) {
        setErrorMessage(friendlyAuthError(error, "Could not log in. Please try again."));
        return;
      }

      leaving = true;
      goToNextPage();
    } catch (error) {
      setErrorMessage(friendlyAuthError(error, "Could not log in. Please try again."));
    } finally {
      if (!leaving) {
        setLoading(false);
        setCaptchaReset((n) => n + 1);
      }
    }
  };

  return (
    <AuthShell title="Welcome back" intro="Log in to pick up your research conversations where you left them.">
      {/* Login form: email, password, bot check, Log in button */}
      <form onSubmit={handleLogin} noValidate>
        <div className="space-y-4">
          <div>
            <label htmlFor="login-email" className={AUTH_LABEL}>
              Email
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              inputMode="email"
              className={AUTH_INPUT}
              placeholder="you@university.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(errorMessage) || undefined}
              aria-describedby={errorMessage ? "login-error" : undefined}
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-baseline justify-between gap-3">
              <label htmlFor="login-password" className="block text-sm font-medium text-foreground">
                Password
              </label>
              <Link href="/auth/forgot-password" className="text-sm font-medium text-primary hover:underline">
                Forgot password?
              </Link>
            </div>
            <PasswordInput
              id="login-password"
              autoComplete="current-password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              invalid={Boolean(errorMessage)}
              describedBy={errorMessage ? "login-error" : undefined}
            />
          </div>

          <TurnstileWidget action="login" onToken={setCaptchaToken} resetKey={captchaReset} />

          {errorMessage && (
            <p id="login-error" role="alert" className={AUTH_ERROR}>
              {errorMessage}
            </p>
          )}

          <button type="submit" disabled={loading} className={AUTH_BUTTON}>
            {loading ? "Logging in..." : "Login"}
          </button>
        </div>

        <p className="mt-6 text-sm text-muted-foreground">
          Don&apos;t have an account?{" "}
          <Link href="/auth/signup" className={AUTH_LINK}>
            Sign up
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
