// Public researcher page (/scholar/<id>): a member's public profile readable without an account (SEO).
// Data comes from the database function public_profile() through lib/publicPages.ts (no email, no private posts).

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BadgeCheck, BookOpen, Building2, ExternalLink, GraduationCap, Quote, Sigma } from "lucide-react";
import PublicFrame, { JoinBox } from "@/components/public/PublicFrame";
import { TypeBadge } from "@/components/posts/PostParts";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { formatDay, getPublicProfile, safeLink, shorten, splitList } from "@/lib/publicPages";

/** Rendered on every request, so a member who turns the page off disappears at once. */
export const dynamic = "force-dynamic";

/** Next.js passes the member id from the address (/scholar/<id>). */
type Props = { params: Promise<{ id: string }> };

/** "Position · Institution · Department" line of the profile. profile comes from getPublicProfile(). */
function headline(profile: NonNullable<Awaited<ReturnType<typeof getPublicProfile>>>) {
  return [profile.current_position, profile.company_or_institution, profile.department].filter(Boolean).join(" · ");
}

/** Tab title, description and link preview for this member. params.id comes from the address. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const profile = await getPublicProfile(id);
  if (!profile) return { title: "Researcher not found", robots: { index: false, follow: false } };

  const role = headline(profile);
  const description =
    shorten(profile.bio, 155) ||
    shorten(
      `${profile.full_name}${role ? `, ${role}` : ""}${profile.research_area ? `. Research: ${profile.research_area}` : ""}. Research profile and publications on ${SITE_NAME}.`,
      155,
    );
  const url = `/scholar/${profile.id}`;

  return {
    title: role ? `${profile.full_name} · ${role}` : profile.full_name,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: "profile",
      url,
      title: profile.full_name,
      description,
      ...(profile.profile_pic_url ? { images: [{ url: profile.profile_pic_url, alt: profile.full_name }] } : {}),
    },
    twitter: { card: profile.profile_pic_url ? "summary" : "summary_large_image", title: profile.full_name, description },
  };
}

/**
 * The page: name, headline, about, public posts, research area, skills, links and numbers
 * (publications, citations, h-index). params.id comes from the address.
 */
export default async function ScholarPage({ params }: Props) {
  const { id } = await params;
  const profile = await getPublicProfile(id);
  if (!profile) notFound();

  const role = headline(profile);
  const firstName = profile.full_name.split(/\s+/)[0] || profile.full_name;
  const initials = profile.full_name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || "")
    .join("")
    .toUpperCase();
  const skills = splitList(profile.skills || profile.expertise);
  const interests = splitList(profile.interests);
  const links = [
    profile.orcid_id ? { label: "ORCID", href: `https://orcid.org/${profile.orcid_id}`, verified: true } : null,
    safeLink(profile.google_scholar_url) ? { label: "Google Scholar", href: safeLink(profile.google_scholar_url)!, verified: false } : null,
    safeLink(profile.researchgate_url) ? { label: "ResearchGate", href: safeLink(profile.researchgate_url)!, verified: false } : null,
    safeLink(profile.personal_website_url) ? { label: "Website", href: safeLink(profile.personal_website_url)!, verified: false } : null,
  ].filter((link): link is { label: string; href: string; verified: boolean } => Boolean(link));
  const numbers = [
    { label: "Publications", value: profile.publication_count, icon: BookOpen },
    { label: "Citations", value: profile.citation_count, icon: Quote },
    { label: "h-index", value: profile.h_index, icon: Sigma },
  ].filter((item) => item.value !== null && item.value !== undefined);

  const joinBox = (
    <JoinBox
      title={`Work with ${firstName} on AcademicOrbit`}
      text={`Members can ask ${firstName} to collaborate, send a message, request full papers and join the discussion under each post.`}
      actionHref={`/researchers/${profile.id}`}
      actionLabel="Open in AcademicOrbit"
    />
  );

  const structuredData = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url: `${SITE_URL}/scholar/${profile.id}`,
    ...(profile.updated_at ? { dateModified: profile.updated_at } : {}),
    mainEntity: {
      "@type": "Person",
      name: profile.full_name,
      ...(profile.current_position ? { jobTitle: profile.current_position } : {}),
      ...(profile.company_or_institution ? { affiliation: { "@type": "Organization", name: profile.company_or_institution } } : {}),
      ...(profile.profile_pic_url ? { image: profile.profile_pic_url } : {}),
      ...(profile.bio ? { description: shorten(profile.bio, 300) } : {}),
      ...(skills.length + interests.length > 0 ? { knowsAbout: [...skills, ...interests].slice(0, 20) } : {}),
      ...(links.length > 0 ? { sameAs: links.map((link) => link.href) } : {}),
    },
  }).replace(/</g, "\\u003c");

  return (
    <PublicFrame>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData }} />

      <div
        className="h-40 bg-ink bg-cover bg-center sm:h-52"
        style={{ backgroundImage: `url(${JSON.stringify(profile.cover_photo_url || "/images/default-cover.svg")})` }}
      />

      <div className="mx-auto max-w-[1120px] px-4 pb-16 lg:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:gap-6">
          <div className="-mt-14 h-28 w-28 flex-shrink-0 overflow-hidden rounded-full border-4 border-background bg-primary sm:-mt-16 sm:h-32 sm:w-32">
            {profile.profile_pic_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={profile.profile_pic_url} alt={profile.full_name} className="h-full w-full object-cover" />
            ) : (
              <span aria-hidden="true" className="flex h-full w-full items-center justify-center text-3xl font-semibold text-white">
                {initials}
              </span>
            )}
          </div>
          <div className="min-w-0 sm:pt-5">
            {/* Member's name */}
            <h1 className="text-[2.1rem] font-semibold leading-tight text-foreground sm:text-[2.5rem]">{profile.full_name}</h1>
            {role && (
              <p className="mt-1 flex items-start gap-2 text-[15px] text-muted-foreground">
                <Building2 className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden="true" />
                {role}
              </p>
            )}
          </div>
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-8">
            {profile.bio && (
              // About (bio)
              <section aria-labelledby="about-heading">
                <h2 id="about-heading" className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">About</h2>
                <p className="mt-3 whitespace-pre-line text-[16px] leading-relaxed text-foreground">{profile.bio}</p>
              </section>
            )}

            {/* The member's public posts */}
            <section aria-labelledby="posts-heading">
              <h2 id="posts-heading" className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                Research and posts {profile.post_count > 0 && <span className="tabular-nums">({profile.post_count})</span>}
              </h2>
              {profile.posts.length === 0 ? (
                <p className="mt-3 text-[15px] text-muted-foreground">{firstName} has not shared public posts yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-border rounded-2xl border border-border bg-card">
                  {profile.posts.map((post) => (
                    <li key={post.id} className="px-5 py-4">
                      <TypeBadge postType={post.post_type} />
                      <h3 className="mt-1.5 font-serif text-[19px] font-semibold leading-snug tracking-tight">
                        <Link href={`/post/${post.id}`} className="text-foreground hover:underline">
                          {post.title || "Untitled post"}
                        </Link>
                      </h3>
                      {(post.abstract || post.excerpt) && (
                        <p className="mt-1.5 line-clamp-3 text-[15px] leading-relaxed text-muted-foreground">
                          {post.abstract || post.excerpt}
                        </p>
                      )}
                      <p className="mt-2 text-xs text-muted-foreground">{formatDay(post.created_at)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <div className="hidden lg:block">{joinBox}</div>
          </div>

          {/* Side column: research area, skills, interests, links */}
          <aside aria-label="Research profile" className="space-y-6">
            {profile.mentorship_available && (
              <p className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-orbit-soft px-4 py-3 text-sm font-medium text-orbit-ink">
                <GraduationCap className="h-[18px] w-[18px] flex-shrink-0" aria-hidden="true" /> Open to mentoring students
              </p>
            )}

            {numbers.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {numbers.map(({ label, value, icon: Icon }) => (
                  <div key={label} className="rounded-xl border border-border bg-card px-3 py-3 text-center">
                    <Icon className="mx-auto h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{value}</p>
                    <p className="text-[11px] text-muted-foreground">{label}</p>
                  </div>
                ))}
              </div>
            )}

            {profile.research_area && (
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Research area</h2>
                <p className="mt-2 text-[15px] text-foreground">{profile.research_area}</p>
              </div>
            )}

            {skills.length > 0 && (
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Skills</h2>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {skills.map((skill) => (
                    <li key={skill} className="rounded-full border border-border bg-card px-3 py-1 text-sm text-foreground">{skill}</li>
                  ))}
                </ul>
              </div>
            )}

            {interests.length > 0 && (
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Interests</h2>
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {interests.map((interest) => (
                    <li key={interest} className="rounded-full bg-accent px-3 py-1 text-sm text-primary">{interest}</li>
                  ))}
                </ul>
              </div>
            )}

            {links.length > 0 && (
              <div>
                <h2 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Elsewhere</h2>
                <ul className="mt-2 space-y-1.5">
                  {links.map((link) => (
                    <li key={link.label}>
                      <a
                        href={link.href}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="inline-flex items-center gap-2 text-[15px] font-medium text-primary hover:underline"
                      >
                        {link.label}
                        {link.verified && (
                          <>
                            <BadgeCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                            <span className="sr-only">(verified by ORCID)</span>
                          </>
                        )}
                        <ExternalLink className="h-3.5 w-3.5 opacity-70" aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>

          <div className="lg:hidden">{joinBox}</div>
        </div>
      </div>
    </PublicFrame>
  );
}
