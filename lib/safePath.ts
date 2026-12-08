// Addresses that must stay inside this site: "next" after login and notification links. They are read
// the way a browser reads them (it drops tabs and reads \ as /), so tricks like "/\evil.com" are caught.

/** A made-up origin that addresses are resolved against. */
const BASE = "https://academicorbit.invalid";

/** True when value stays on BASE (this site). */
const staysHere = (value: string) => {
  try {
    return new URL(value, BASE).origin === BASE;
  } catch {
    return false;
  }
};

/** Path, query and #part of value when it is an address on this site, else null. */
export function sameSitePath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || !staysHere(value)) return null;

  const url = new URL(value, BASE);
  const path = `${url.pathname}${url.search}${url.hash}`;

  if (path.startsWith("//") || !staysHere(path)) return null;
  return path;
}
