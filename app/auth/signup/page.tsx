'use client'

// Sign up page (/auth/signup): name, email, password, 18+ and Terms boxes, bot check.
// After sign-up the member goes to /onboarding to fill in the profile.

import { useRef, useState, type FormEvent } from 'react'
import Link from 'next/link'
import { supabase } from '@/lib/supabase'
import { logDev } from '@/lib/log'
import { PASSWORD_HINT, passwordProblem } from '@/lib/passwordPolicy'
import { friendlyAuthError } from '@/lib/feedback'
import { CAPTCHA_ENABLED, CAPTCHA_MISSING_MESSAGE } from '@/lib/captcha'
import { MINIMUM_AGE, TERMS_VERSION } from '@/lib/legal'
import TurnstileWidget from '@/components/TurnstileWidget'
import AuthShell, { AUTH_BUTTON, AUTH_ERROR, AUTH_INPUT, AUTH_LABEL, AUTH_LINK } from '@/components/auth/AuthShell'
import PasswordInput from '@/components/auth/PasswordInput'

/** The sign-up form. */
export default function SignUpPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [department, setDepartment] = useState('')
  const [skills, setSkills] = useState('')
  const [ageConfirmed, setAgeConfirmed] = useState(false)
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [consentProblem, setConsentProblem] = useState<'' | 'age' | 'terms'>('')
  const ageRef = useRef<HTMLInputElement>(null)
  const termsRef = useRef<HTMLInputElement>(null)
  const [captchaToken, setCaptchaToken] = useState('')
  const [captchaReset, setCaptchaReset] = useState(0)

  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [messageIsError, setMessageIsError] = useState(true)

  /** Shows text as a red message under the form. Called by handleSignUp. */
  const showError = (text: string) => {
    setMessageIsError(true)
    setMessage(text)
  }

  /** Shows text as a green message. Called by handleSignUp. */
  const showSuccess = (text: string) => {
    setMessageIsError(false)
    setMessage(text)
  }

  /**
   * Runs when the form is sent (onSubmit). Uses the fields in state: checks name, email, password rule,
   * the 18+ box and the Terms box and the Turnstile token, then supabase.auth.signUp() with the
   * full name and the accepted terms_version; then opens /onboarding.
   */
  const handleSignUp = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (loading) return

    setMessage('')
    setConsentProblem('')

    if (!fullName.trim()) {
      showError('Please enter your full name.')
      return
    }

    if (!email.trim()) {
      showError('Please enter your email.')
      return
    }

    if (!password.trim()) {
      showError('Please enter your password.')
      return
    }

    const problem = passwordProblem(password)
    if (problem) {
      showError(problem)
      return
    }

    if (!ageConfirmed) {
      showError(`AcademicOrbit accounts are for people aged ${MINIMUM_AGE} or older. Tick the box to confirm your age.`)
      setConsentProblem('age')
      ageRef.current?.focus()
      return
    }

    if (!termsAccepted) {
      showError('Accept the Terms of Service and the Privacy Policy to create an account.')
      setConsentProblem('terms')
      termsRef.current?.focus()
      return
    }

    if (CAPTCHA_ENABLED && !captchaToken) {
      showError(CAPTCHA_MISSING_MESSAGE)
      return
    }

    setLoading(true)

    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          data: {
            full_name: fullName.trim(),
            department: department.trim(),
            skills: skills.trim(),
            terms_version: TERMS_VERSION,
            age_confirmed: true,
          },
          ...(CAPTCHA_ENABLED ? { captchaToken } : {}),
        },
      })

      if (error) {
        showError(friendlyAuthError(error, 'Signup failed. Please try again.'))
        return
      }

      if (!data.user) {
        showError('Signup failed. Please try again.')
        return
      }

      if (!data.session) {
        showSuccess('Account created. Check your email for the confirmation link, then log in.')
        return
      }

      showSuccess('Signup successful. Let us set up your profile...')

      setTimeout(() => {
        window.location.replace('/onboarding?next=/feed')
      }, 800)
    } catch (err) {
      logDev('Unexpected signup error:', err)
      showError(friendlyAuthError(err, 'Signup failed. Please try again.'))
    } finally {
      setLoading(false)
      setCaptchaReset((n) => n + 1)
    }
  }

  return (
    <AuthShell
      wide
      title="Join AcademicOrbit"
      intro="Create your AcademicOrbit profile. It is free for students, faculty and alumni."
    >
      {/* Sign-up form: name, email, password, age + terms boxes, bot check */}
      <form onSubmit={handleSignUp} noValidate>
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="signup-name" className={AUTH_LABEL}>
                Full name
              </label>
              <input
                id="signup-name"
                autoComplete="name"
                className={AUTH_INPUT}
                placeholder="Your full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="signup-email" className={AUTH_LABEL}>
                Email
              </label>
              <input
                id="signup-email"
                type="email"
                autoComplete="email"
                inputMode="email"
                className={AUTH_INPUT}
                placeholder="you@university.edu"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div>
            <label htmlFor="signup-password" className={AUTH_LABEL}>
              Password
            </label>
            <PasswordInput
              id="signup-password"
              autoComplete="new-password"
              describedBy="signup-password-hint"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <p id="signup-password-hint" className="mt-1.5 text-xs text-muted-foreground">{PASSWORD_HINT}</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="signup-department" className={AUTH_LABEL}>
                Department
              </label>
              <input
                id="signup-department"
                className={AUTH_INPUT}
                placeholder="e.g. CSE"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              />
            </div>

            <div>
              <label htmlFor="signup-skills" className={AUTH_LABEL}>
                Skills
              </label>
              <input
                id="signup-skills"
                className={AUTH_INPUT}
                placeholder="e.g. AI, Machine Learning, Java"
                value={skills}
                onChange={(e) => setSkills(e.target.value)}
              />
            </div>
          </div>

          <fieldset className="space-y-3 rounded-xl border border-slate-300 bg-card p-4">
            <legend className="px-1 text-sm font-medium text-foreground">Before you join</legend>

            <label htmlFor="signup-age" className="flex items-start gap-3 text-sm text-foreground">
              <input
                ref={ageRef}
                id="signup-age"
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#1d3fa8]"
                checked={ageConfirmed}
                aria-invalid={consentProblem === 'age' || undefined}
                aria-describedby={consentProblem === 'age' ? 'signup-message' : undefined}
                onChange={(e) => {
                  setAgeConfirmed(e.target.checked)
                  if (consentProblem === 'age') setConsentProblem('')
                }}
              />
              <span>I am {MINIMUM_AGE} years old or older.</span>
            </label>

            <label htmlFor="signup-terms" className="flex items-start gap-3 text-sm text-foreground">
              <input
                ref={termsRef}
                id="signup-terms"
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 accent-[#1d3fa8]"
                checked={termsAccepted}
                aria-invalid={consentProblem === 'terms' || undefined}
                aria-describedby={consentProblem === 'terms' ? 'signup-message' : undefined}
                onChange={(e) => {
                  setTermsAccepted(e.target.checked)
                  if (consentProblem === 'terms') setConsentProblem('')
                }}
              />
              <span>
                I agree to the{' '}
                <Link href="/terms" target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline hover:no-underline">
                  Terms of Service
                </Link>{' '}
                and the{' '}
                <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline hover:no-underline">
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
          </fieldset>

          <TurnstileWidget action="signup" onToken={setCaptchaToken} resetKey={captchaReset} />

          {message && (
            <p
              id="signup-message"
              role={messageIsError ? 'alert' : 'status'}
              className={messageIsError ? AUTH_ERROR : 'rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800'}
            >
              {message}
            </p>
          )}

          <button type="submit" disabled={loading} className={AUTH_BUTTON}>
            {loading ? 'Creating account...' : 'Create Account'}
          </button>
        </div>

        <p className="mt-6 text-sm text-muted-foreground">
          Already have an account?{' '}
          <Link href="/auth/login" className={AUTH_LINK}>
            Login
          </Link>
        </p>
      </form>
    </AuthShell>
  )
}
