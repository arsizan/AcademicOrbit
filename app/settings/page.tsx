// Route /settings (opened from the account menu, the photo at the top right).

import SettingsClient from "./SettingsClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Settings");

/** Shows SettingsClient. */
export default function SettingsPage() {
  return <SettingsClient />;
}
