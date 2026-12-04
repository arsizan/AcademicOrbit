import { Suspense } from "react";
import AppSkeleton from "@/components/AppSkeleton";
import ProfileClient from "./ProfileClient";
import { privatePage } from "@/lib/site";

export const metadata = privatePage("Your profile");

// 3 Dec 2026: Suspense, since the profile reads its open tab from the address
// (?tab=research). The old completeness pop-up is gone: the profile shows
// what is missing itself, and the Feed has the reminder.
export default function ProfilePage() {
  return (
    <Suspense fallback={<AppSkeleton activePage="profile" variant="profile" />}>
      <ProfileClient />
    </Suspense>
  );
}
