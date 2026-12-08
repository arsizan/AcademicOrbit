// Root layout: the <html>/<body> around every page. Loads the Newsreader font, sets the default
// page title and link-preview data (SEO), and adds three global parts to every page: the AI assistant
// button (ResearchAssistant), the pop-up messages (FeedbackHost) and the error reporter (ErrorReporter).

import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import ResearchAssistant from "@/components/assistant/ResearchAssistant";
import FeedbackHost from "@/components/FeedbackHost";
import ErrorReporter from "@/components/ErrorReporter";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import { CONTACT_EMAIL, OPERATOR_NAME } from "@/lib/legal";

/** The site font (Newsreader), served from app/fonts, normal style, Latin letters. */
const newsreader = localFont({
  src: "./fonts/newsreader-latin-wght-normal.woff2",
  weight: "200 800",
  style: "normal",
  display: "swap",
  adjustFontFallback: "Times New Roman",
  variable: "--font-newsreader",
  declarations: [
    { prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" },
  ],
});

/** Newsreader for extra Latin letters (accents). */
const newsreaderLatinExt = localFont({
  src: "./fonts/newsreader-latin-ext-wght-normal.woff2",
  weight: "200 800",
  style: "normal",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--font-newsreader-latin-ext",
  declarations: [
    { prop: "unicode-range", value: "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF" },
  ],
});

/** Newsreader for Vietnamese letters. */
const newsreaderVietnamese = localFont({
  src: "./fonts/newsreader-vietnamese-wght-normal.woff2",
  weight: "200 800",
  style: "normal",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--font-newsreader-vietnamese",
  declarations: [
    { prop: "unicode-range", value: "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB" },
  ],
});

/** Newsreader italic, used by the "serif-italic" headline words. */
const newsreaderItalic = localFont({
  src: "./fonts/newsreader-latin-wght-italic.woff2",
  weight: "200 800",
  style: "italic",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  variable: "--font-newsreader-italic",
  declarations: [
    { prop: "unicode-range", value: "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD" },
  ],
});

/** The CSS variables of the four font files, put on <html> in RootLayout. */
const fontVariables = [
  newsreader.variable,
  newsreaderLatinExt.variable,
  newsreaderVietnamese.variable,
  newsreaderItalic.variable,
].join(" ");

/** Default page title ("<Page> · AcademicOrbit"), description, link-preview image and icons for every page. */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} · Research collaboration platform`,
    template: `%s · ${SITE_NAME}`,
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: [
    "AcademicOrbit",
    "research collaboration",
    "academic social network",
    "find research collaborators",
    "research mentors",
    "share research papers",
    "Bangladesh researchers",
    "university research platform",
  ],
  alternates: { canonical: "/" },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  authors: [{ name: SITE_NAME, url: SITE_URL }],
  creator: SITE_NAME,
  category: "education",
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    title: `${SITE_NAME} · Research collaboration platform`,
    description: SITE_DESCRIPTION,
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} · Research collaboration platform`,
    description: SITE_DESCRIPTION,
  },
};

/** schema.org data for Google: site name, logo and official social profiles. */
const STRUCTURED_DATA = JSON.stringify([
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: SITE_NAME,
    alternateName: "Academic Orbit",
    url: `${SITE_URL}/`,
    description: SITE_DESCRIPTION,
    inLanguage: "en",
    publisher: { "@id": `${SITE_URL}/#organization` },
  },
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${SITE_URL}/#organization`,
    name: SITE_NAME,
    url: `${SITE_URL}/`,
    logo: `${SITE_URL}/logos/academicorbit-logo.png`,
    description: SITE_DESCRIPTION,
    ...(CONTACT_EMAIL ? { email: CONTACT_EMAIL } : {}),
    founder: { "@type": "Person", name: OPERATOR_NAME },
    sameAs: [
      "https://www.linkedin.com/company/academicorbit",
      "https://www.facebook.com/academicorbitapp",
      "https://github.com/academicorbit",
    ],
  },
]).replace(/</g, "\\u003c");

/** Wraps every page. children = the page Next.js is showing. */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${fontVariables} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: STRUCTURED_DATA }}
        />
        {children}

        <ResearchAssistant />

        <FeedbackHost />

        <ErrorReporter />
      </body>
    </html>
  );
}
