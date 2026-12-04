"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { safeNextPath, supabase } from "@/lib/supabase";
import { getCurrentUserSafe } from "@/lib/authSafe";
import { friendlyAuthError } from "@/lib/feedback";
import { CAPTCHA_ENABLED, CAPTCHA_MISSING_MESSAGE } from "@/lib/captcha";
import TurnstileWidget from "@/components/TurnstileWidget";
// 16 Nov 2026: new design
import AuthShell, { AUTH_BUTTON, AUTH_ERROR, AUTH_INPUT, AUTH_LABEL, AUTH_LINK } from "@/components/auth/AuthShell";
import PasswordInput from "@/components/auth/PasswordInput";

// Where to go after logging in: the page that sent the visitor here
// (proxy.ts adds ?next=), or the Feed (3 Dec 2026; was the profile).
function nextPathFromUrl() {
  if (typeof window === "undefined") return "/feed";
  return safeNextPath(new URLSearchParams(window.location.search).get("next"));
}

// A full page load, not a client-side route change: while signed out, the
// app's router may have remembered that this page redirects to the login
// page (proxy.ts), and would bring the person straight back here.
function goToNextPage() {
  window.location.replace(nextPathFromUrl());
}

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  // The bot check (Phase 5): a token works once, so each attempt asks for a new one.
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);

  // Already signed in (for example a session kept from before this update):
  // go straight on instead of showing the form.
  useEffect(() => {
    let cancelled = false;

    getCurrentUserSafe()
      .then((user) => {
        if (user && !cancelled) goToNextPage();
      })
      .catch(() => {
        // Not signed in, or the check failed: the form stays.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // A real form: Enter submits, browsers and password managers can fill it,
  // and the error is shown next to it instead of in an alert (RG-27, RG-32).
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
      // While the next page loads, the button keeps saying "Logging in...".
      if (!leaving) {
        setLoading(false);
        setCaptchaReset((n) => n + 1);
      }
    }
  };

  // 16 Nov 2026: new design (components/auth/AuthShell.tsx: the form on paper,
  // the orbit animation beside it)
  return (
    <AuthShell title="Welcome back" intro="Log in to pick up your research conversations where you left them.">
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
