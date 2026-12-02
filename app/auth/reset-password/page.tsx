'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { isPasswordRecoverySession, supabase } from '@/lib/supabase'
import { passwordProblem } from '@/lib/passwordPolicy'
import { logDev } from '@/lib/log'
import { friendlyAuthError } from '@/lib/feedback'
// 16 Nov 2026: new design
import AuthShell, { AUTH_BUTTON, AUTH_ERROR, AUTH_LABEL, AUTH_LINK } from '@/components/auth/AuthShell'
import PasswordInput from '@/components/auth/PasswordInput'

export default function ResetPasswordPage() {
  const router = useRouter()

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [checkingSession, setCheckingSession] = useState(true)
  const [hasSession, setHasSession] = useState(false)
  const [message, setMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    const prepareRecoverySession = async () => {
      setCheckingSession(true)
      setErrorMessage('')

      try {
        /*
          Only a session that came from the reset email may set a new password
          here (audit RG-13). Being logged in is not enough: otherwise anyone at
          an unlocked, logged-in browser could change the password without
          knowing the old one.

          getSession() waits until the auth client has read the link in the URL;
          it announces PASSWORD_RECOVERY on the next tick, hence the short wait.
        */
        const { data } = await supabase.auth.getSession()
        await new Promise((resolve) => setTimeout(resolve, 50))

        let fromRecoveryLink = isPasswordRecoverySession()
        let linkProblem = ''

        const params = new URL(window.location.href).searchParams

        // Links from the reset email template carry ?token_hash=…&type=recovery.
        // They work on any device (see supabase/README.md, "Reset password email").
        const tokenHash = params.get('token_hash')
        if (!fromRecoveryLink && tokenHash && params.get('type') === 'recovery') {
          const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' })
          // The token works once; take it out of the address bar.
          window.history.replaceState(window.history.state, '', window.location.pathname)
          if (error) {
            logDev('VERIFY RECOVERY TOKEN ERROR:', error)
          }
          fromRecoveryLink = !error && isPasswordRecoverySession()
        }

        // Links from the default template carry ?code=. The browser that asked
        // for the email exchanges it by itself while it starts; if it did not,
        // try here (it only works in that same browser).
        const code = params.get('code')
        if (!fromRecoveryLink && code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code)
          if (error) {
            logDev('EXCHANGE CODE ERROR:', error)
            linkProblem =
              'This reset link only works in the browser where you asked for it. Open it there, or request a new link.'
          }
          // The exchange announces PASSWORD_RECOVERY itself when the code came
          // from a reset email, which sets the flag read here.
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

  const getPasswordStrengthMessage = () => (password ? passwordProblem(password) : '')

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

      /*
        Sign out after reset so the user logs in cleanly with the new password.
      */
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
    // 16 Nov 2026: new design (components/auth/AuthShell.tsx)
    return (
      <AuthShell title="Create new password">
        <p role="status" className="text-[15px] text-muted-foreground">Verifying reset link...</p>
      </AuthShell>
    )
  }

  // 16 Nov 2026: new design (components/auth/AuthShell.tsx)
  return (
    <AuthShell
      title="Create new password"
      // 9 Nov 2026: AcademicOrbit rename
      intro="Choose a strong password for your AcademicOrbit account."
    >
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
