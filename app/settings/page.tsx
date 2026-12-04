import SettingsClient from "./SettingsClient";
import { privatePage } from "@/lib/site";

/*
 * 3 Dec 2026: Settings, opened from the account menu (the photo at the right
 * of the top bar). The public page switch and the Account section (password,
 * your data, admin console, log out, deleting the account) were on the
 * profile page before.
 */
export const metadata = privatePage("Settings");

export default function SettingsPage() {
  return <SettingsClient />;
}
