'use client'

// Reset password page (/auth/reset-password): opened from the reset email; sets a new password.

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { isPasswordRecoverySession, supabase } from '@/lib/supabase'
import { passwordProblem } from '@/lib/passwordPolicy'
import { logDev } from '@/lib/log'
import { friendlyAuthError } from '@/lib/feedback'
import AuthShell, { AUTH_BUTTON, AUTH_ERROR, AUTH_LABEL, AUTH_LINK } from '@/components/auth/AuthShell'
import PasswordInput from '@/components/auth/PasswordInput'

/** The new-password form. */
export default function ResetPasswordPage() {
  const router = useRouter()

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [checkingSession, setCheckingSession] = useState(true)
  const [hasSession, setHasSession] = useState(false)
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  // On open: turns the link from the email (token_hash or code in the address) into a recovery session
  // with Supabase (verifyOtp / exchangeCodeForSession). Without it the form cannot be used.
  useEffect(() => {
    const prepareRecoverySession = async () => {
      setCheckingSession(true)
      setErrorMessage('')

      try {
        const { data } = await supabase.auth.getSession()
        await new Promise((resolve) => setTimeout(resolve, 50))

        let fromRecoveryLink = isPasswordRecoverySession()
        let linkProblem = ''

        const params = new URL(window.location.href).searchParams

        const tokenHash = params.get('token_hash')
        if (!fromRecoveryLink && tokenHash && params.get('type') === 'recovery') {
          const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' })
          window.history.replaceState(window.history.state, '', window.location.pathname)
          if (error) {
            logDev('VERIFY RECOVERY TOKEN ERROR:', error)
          }
          fromRecoveryLink = !error && isPasswordRecoverySession()
        }

        const code = params.get('code')
        if (!fromRecoveryLink && code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code)
          if (error) {
            logDev('EXCHANGE CODE ERROR:', error)
            linkProblem =
              'This reset link only works in the browser where you asked for it. Open it there, or request a new link.'
          }
          fromRecoveryLink = !error && isPasswordRecoverySession()
        }

        if (fromRecoveryLink) {
          setHasSession(true)
        } else if (data.session) {
          setHasSession(false)
          setErrorMessage(
            'For your security, open the reset link from your email to set a new password. You are logged in, but that is not enough on its own.'
          )
        } else {
          setHasSession(false)
          setErrorMessage(
            linkProblem || 'This reset link is invalid or expired. Please request a new password reset link.'
          )
        }
      } catch (err) {
        logDev('Recovery session error:', err)
        setErrorMessage('Could not verify the reset link. Please request a new one.')
      } finally {
        setCheckingSession(false)
      }
    }

    prepareRecoverySession()
  }, [])

  /** What is wrong with the typed password (lib/passwordPolicy), or "". */
  const getPasswordStrengthMessage = () => (password ? passwordProblem(password) : '')

  /**
   * Runs when the form is sent. Checks both fields match and the password rule, then
   * supabase.auth.updateUser({ password }), signs out and opens the login page.
   */
  const handleUpdatePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    setMessage('')
    setErrorMessage('')

    const strengthMessage = getPasswordStrengthMessage()

    if (strengthMessage) {
      setErrorMessage(strengthMessage)
      return
    }

    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.')
      return
    }

    setLoading(true)

    try {
      const { error } = await supabase.auth.updateUser({
        password,
      })

      if (error) {
        logDev('UPDATE PASSWORD ERROR:', error)
        setErrorMessage(
          friendlyAuthError(error, 'Could not update your password. Please request a new reset link.')
        )
        return
      }

      setMessage('Password updated successfully. Redirecting to login...')

      await supabase.auth.signOut()

      setTimeout(() => {
        router.push('/auth/login')
      }, 1200)
    } catch (err) {
      logDev('Unexpected update password error:', err)
      setErrorMessage('Something went wrong while updating your password.')
    } finally {
      setLoading(false)
    }
  }

  const strengthMessage = getPasswordStrengthMessage()

  if (checkingSession) {
    return (
      <AuthShell title="Create new password">
        <p role="status" className="text-[15px] text-muted-foreground">Verifying reset link...</p>
      </AuthShell>
    )
  }

  return (
    <AuthShell
      title="Create new password"
      intro="Choose a strong password for your AcademicOrbit account."
    >
      {/* New password form: password + confirm + Save */}
      <form onSubmit={handleUpdatePassword} noValidate>
        <div className="space-y-4">
          <div>
            <label htmlFor="reset-password" className={AUTH_LABEL}>
              New password
            </label>
            <PasswordInput
              id="reset-password"
              autoComplete="new-password"
              describedBy={password && strengthMessage ? 'reset-password-strength' : undefined}
              placeholder="New password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={!hasSession || loading}
            />
          </div>

          <div>
            <label htmlFor="reset-password-confirm" className={AUTH_LABEL}>
              Confirm new password
            </label>
            <PasswordInput
              id="reset-password-confirm"
              autoComplete="new-password"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              disabled={!hasSession || loading}
            />
          </div>

          {password && strengthMessage && (
            <p id="reset-password-strength" className="rounded-xl border border-amber-200 bg-orbit-soft px-4 py-3 text-sm text-orbit-ink">
              {strengthMessage}
            </p>
          )}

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

          <button type="submit" disabled={!hasSession || loading} className={`${AUTH_BUTTON} disabled:cursor-not-allowed`}>
            {loading ? 'Updating password...' : 'Update password'}
          </button>
        </div>

        <p className="mt-6 text-sm text-muted-foreground">
          Need another link?{' '}
          <Link href="/auth/forgot-password" className={AUTH_LINK}>
            Request again
          </Link>
        </p>
      </form>
    </AuthShell>
  )
}
