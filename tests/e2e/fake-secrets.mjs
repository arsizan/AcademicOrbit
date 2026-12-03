// 3 Dec 2026: made-up "secrets" for the assistant's leak tests.
//
// None of these is real, and none ever was. They are put together from parts
// when the tests run, so that no file in the repository contains text shaped
// like a real key or token: GitHub's secret scanning (rightly) raises an alert
// for anything that looks like one, real or not. Never write such a value out
// in full in a file; build it like this.
const join = (...parts) => parts.join('');

/** Shaped like a Google API key ("AI" "za" + 35 characters). */
export const FAKE_GOOGLE_KEY = join('AI', 'za', 'Sy', 'FAKE', '0TEST', '0KEY', '0NOT', '0REAL', '0000000000');

/** Shaped like a signed JSON Web Token (three dot-separated parts). */
export const FAKE_TOKEN = join('ey', 'JhbGciOiJIUzI1NiJ9', '.', 'ey', 'JzdWIiOiIxMjM0NSJ9', '.', 'notasignature');

export const FAKE_EMAIL = join('secret.person', '@', 'private.dev');
export const FAKE_PHONE = join('017', '1234', '5678');
