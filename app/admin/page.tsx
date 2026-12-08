// Route /admin (admins only; the database checks it).

import AdminClient from "./AdminClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Admin");

/** Shows AdminClient. */
export default function AdminPage() {
  return <AdminClient />;
}
