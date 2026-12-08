// Route /network.

import NetworkClient from "./NetworkClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Network");

/** Shows NetworkClient. */
export default function NetworkPage() {
  return <NetworkClient />;
}