// Route /onboarding (profile setup). The page is OnboardingClient; this file sets the tab title.

import { Suspense } from "react";
import OnboardingClient from "./OnboardingClient";
import { privatePage } from "@/lib/site";

/** Tab title; privatePage() keeps it out of search engines. */
export const metadata = privatePage("Set up your profile");

/** Shows OnboardingClient (inside Suspense because it reads the address). */
export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-gray-100">
          <p className="text-lg text-gray-600">Loading onboarding...</p>
        </main>
      }
    >
      <OnboardingClient />
    </Suspense>
  );
}