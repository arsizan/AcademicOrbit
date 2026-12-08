// Route /profile (the signed-in member's own profile).

import { Suspense } from "react";
import AppSkeleton from "@/components/AppSkeleton";
import ProfileClient from "./ProfileClient";
import { privatePage } from "@/lib/site";

/** Tab title; hidden from search engines. */
export const metadata = privatePage("Your profile");

/** Shows ProfileClient (inside Suspense because it reads ?tab= from the address). */
export default function ProfilePage() {
  return (
    <Suspense fallback={<AppSkeleton activePage="profile" variant="profile" />}>
      <ProfileClient />
    </Suspense>
  );
}
