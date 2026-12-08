// Developer logging: printed while developing (npm run dev), dropped in production, so users' consoles
// show no database details.

/** True outside production. */
const showLogs = process.env.NODE_ENV !== "production";

/** console.log only while developing. Used everywhere instead of console.log. */
export function logDev(label: string, ...details: unknown[]) {
  if (showLogs) {
    console.log(label, ...details);
  }
}
