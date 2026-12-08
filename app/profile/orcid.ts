// "Verify with ORCID" helpers (ORCID sign-in). Proves an ORCID iD belongs to the member.
// The client secret is never in the app: it is in Supabase Vault and only the database uses it (verify_orcid).

import { newId } from "@/lib/ids";

/** Public ORCID app id (NEXT_PUBLIC_ORCID_CLIENT_ID). */
export const ORCID_CLIENT_ID = process.env.NEXT_PUBLIC_ORCID_CLIENT_ID || "";

/** orcid.org (or the ORCID sandbox while testing). */
export const ORCID_BASE_URL = (
  process.env.NEXT_PUBLIC_ORCID_BASE_URL || "https://orcid.org"
).replace(/\/+$/, "");

/** The Verify button is shown only when an ORCID app id is set. */
export const ORCID_SIGN_IN_AVAILABLE = Boolean(ORCID_CLIENT_ID);

/** Browser key of the random state that protects the return from ORCID. */
const STATE_KEY = "academicorbit-orcid-state";

/** Where ORCID sends the browser back: /profile/orcid. */
export function orcidRedirectUri() {
  return `${window.location.origin}/profile/orcid`;
}

/** Saves a random state and opens ORCID's sign-in page. Called by ProfileClient.handleVerifyOrcid. */
export function startOrcidSignIn() {
  const state = newId();

  try {
    window.sessionStorage.setItem(STATE_KEY, state);
  } catch {
  }

  const url = new URL(`${ORCID_BASE_URL}/oauth/authorize`);
  url.searchParams.set("client_id", ORCID_CLIENT_ID);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "/authenticate");
  url.searchParams.set("redirect_uri", orcidRedirectUri());
  url.searchParams.set("state", state);

  window.location.assign(url.toString());
}

/** Reads (once) the state this tab sent to ORCID. Called by OrcidCallbackClient. */
export function takeOrcidState() {
  try {
    const state = window.sessionStorage.getItem(STATE_KEY) || "";
    window.sessionStorage.removeItem(STATE_KEY);
    return state;
  } catch {
    return "";
  }
}
