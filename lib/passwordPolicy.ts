// One password rule for sign-up and password reset, the same as in Supabase (Authentication > Email):
// at least 8 characters with a lower case letter, an upper case letter and a digit. Supabase enforces it;
// this check only gives a clear message first.

/** Minimum length. */
export const PASSWORD_MIN_LENGTH = 8;

/** The rule in words (under the password field, and for the assistant). */
export const PASSWORD_HINT =
  "At least 8 characters, with an uppercase letter, a lowercase letter and a number.";

/** What is wrong with the password, or "" when it is fine. */
export function passwordProblem(password: string): string {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  }
  if (!/[A-Z]/.test(password)) return "Add at least one uppercase letter.";
  if (!/[a-z]/.test(password)) return "Add at least one lowercase letter.";
  if (!/[0-9]/.test(password)) return "Add at least one number.";
  return "";
}
