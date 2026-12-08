'use client'

// Forgot password page (/auth/forgot-password): sends a password reset email.

import { useState } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { logDev } from '@/lib/log'
import { friendlyAuthError } from '@/lib/feedback'
import { CAPTCHA_ENABLED, CAPTCHA_MISSING_MESSAGE, isCaptchaError } from '@/lib/captcha'
import TurnstileWidget from '@/components/TurnstileWidget'
import AuthShell, { AUTH_BUTTON, AUTH_ERROR, AUTH_INPUT, AUTH_LABEL, AUTH_LINK } from '@/components/auth/AuthShell'

/** The form: email field, bot check (Turnstile) and the send button. */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [captchaToken, setCaptchaToken] = useState('')
  const [captchaReset, setCaptchaReset] = useState(0)

  /**
   * Runs when the form is sent (onSubmit). Uses the typed email and the Turnstile token from state,
   * calls supabase.auth.resetPasswordForEmail; the email's link opens /auth/reset-password.
   */
  const handlePasswordResetRequest = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    setMessage('')
    setErrorMessage('')

    if (!email.trim()) {
      setErrorMessage('Please enter your email address.')
      return
    }

    if (CAPTCHA_ENABLED && !captchaToken) {
      setErrorMessage(CAPTCHA_MISSING_MESSAGE)
      return
    }

    setLoading(true)

    try {
      const redirectTo = `${window.location.origin}/auth/reset-password`

      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo,
        ...(CAPTCHA_ENABLED ? { captchaToken } : {}),
      })

      if (error && isCaptchaError(error)) {
        setErrorMessage(friendlyAuthError(error))
        return
      }

      if (error) {
        logDev('PASSWORD RESET REQUEST ERROR:', error)

        setMessage(
          'If an account exists for this email, a password reset link has been sent.'
        )
        return
      }

      setMessage(
        'If an account exists for this email, a password reset link has been sent.'
      )
      setEmail('')
    } catch (err) {
      logDev('Unexpected password reset error:', err)
      setErrorMessage('Something went wrong. Please try again.')
    } finally {
      setLoading(false)
      setCaptchaReset((n) => n + 1)
    }
  }

  return (
    <AuthShell
      title="Reset password"
      intro="Enter your AcademicOrbit account email. We will send a secure password reset link."
    >
      {/* Reset form: email + bot check + Send button */}
      <form onSubmit={handlePasswordResetRequest} noValidate>
        <div className="space-y-4">
          <div>
            <label htmlFor="forgot-email" className={AUTH_LABEL}>
              Email
            </label>
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              inputMode="email"
              placeholder="you@university.edu"
              className={AUTH_INPUT}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <TurnstileWidget action="recover" onToken={setCaptchaToken} resetKey={captchaReset} />

          {message && (
            <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
              {message}
            </p>
          )}

          {errorMessage && (
            <p role="alert" className={AUTH_ERROR}>
              {errorMessage}
            </p>
          )}

          <button type="submit" disabled={loading} className={`${AUTH_BUTTON} disabled:cursor-not-allowed`}>
            {loading ? 'Sending reset link...' : 'Send reset link'}
          </button>
        </div>

        <p className="mt-6 text-sm text-muted-foreground">
          Remember your password?{' '}
          <Link href="/auth/login" className={AUTH_LINK}>
            Back to login
          </Link>
        </p>
      </form>
    </AuthShell>
  )
}
