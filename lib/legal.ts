// Legal facts used by the Terms / Privacy pages, the Terms notice (TermsGate) and the assistant.

/**
 * Date of the current Terms and Privacy Policy. Change it together with the database function
 * current_terms_version(); everyone then sees the notice again (components/TermsGate.tsx).
 */
export const TERMS_VERSION = "2026-11-16";

/** The same date in words ("16 November 2026"). */
export const TERMS_DATE_LABEL = new Date(`${TERMS_VERSION}T00:00:00Z`).toLocaleDateString("en-GB", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** Who runs AcademicOrbit (legal pages, assistant). */
export const OPERATOR_NAME = "Md. Abdur Rahman Sizan";
/** Short description of the operator. */
export const OPERATOR_DETAILS = "a student at Pabna University of Science and Technology (PUST), Bangladesh";

/**
 * Address for questions about data (NEXT_PUBLIC_CONTACT_EMAIL). A production build on Vercel stops
 * without it (next.config.ts).
 */
export const CONTACT_EMAIL = (process.env.NEXT_PUBLIC_CONTACT_EMAIL || "").trim();

/** Minimum age for an account (Bangladesh Personal Data Protection Act 2026, s.9). */
export const MINIMUM_AGE = 18;
