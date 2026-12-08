// Route /notifications.

import NotificationsClient from "./NotificationsClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Notifications");

/** Shows NotificationsClient. */
export default function NotificationsPage() {
  return <NotificationsClient />;
}