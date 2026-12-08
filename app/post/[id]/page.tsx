// Public post page (/post/<id>): one public post readable without an account (SEO).
// Data comes from the database function public_post() through lib/publicPages.ts:
// "abstract only" posts show the title and abstract; private posts are never shown.

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileLock2, MessageCircle, Paperclip, Users } from "lucide-react";
import PublicFrame, { JoinBox } from "@/components/public/PublicFrame";
import { TypeBadge } from "@/components/posts/PostParts";
import { isPaperType, postTypeLabel } from "@/lib/posts/postTypes";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { formatDay, getPublicPost, shorten, splitList } from "@/lib/publicPages";

/** Rendered on every request, so a post that becomes private disappears at once. */
export const dynamic = "force-dynamic";

/** Next.js passes the post id from the address (/post/<id>). */
type Props = { params: Promise<{ id: string }> };

/** Tab title, description and link preview for this post. params.id comes from the address. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const post = await getPublicPost(id);
  if (!post) return { title: "Post not found", robots: { index: false, follow: false } };

  const title = post.title || `${postTypeLabel(post.post_type)} by ${post.author.full_name}`;
  const description =
    shorten(post.abstract || post.content, 158) ||
    `${postTypeLabel(post.post_type)} by ${post.author.full_name} on ${SITE_NAME}.`;
  const url = `/post/${post.id}`;

  return {
    title,
    description,
    alternates: { canonical: url },
    authors: [{ name: post.author.full_name, url: `/scholar/${post.author.id}` }],
    ...(post.keywords ? { keywords: splitList(post.keywords) } : {}),
    openGraph: {
      type: "article",
      url,
      title,
      description,
      ...(post.created_at ? { publishedTime: post.created_at } : {}),
      ...(post.updated_at ? { modifiedTime: post.updated_at } : {}),
      authors: [`${SITE_URL}/scholar/${post.author.id}`],
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

/**
 * The page: title, authors, abstract, topics and a Join box. params.id comes from the address;
 * the post is loaded with getPublicPost(id).
 */
export default async function PublicPostPage({ params }: Props) {
  const { id } = await params;
  const post = await getPublicPost(id);
  if (!post) notFound();

  const title = post.title || "Untitled post";
  const topics = splitList(post.keywords);
  const authorRole = [post.author.current_position, post.author.company_or_institution, post.author.department]
    .filter(Boolean)
    .join(" · ");
  const initials = post.author.full_name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || "")
    .join("")
    .toUpperCase();
  const doiUrl = post.doi ? `https://doi.org/${post.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")}` : null;
  const memberOnly = [
    post.abstract_only ? "the full text" : null,
    post.file_count > 0 ? `${post.file_count} ${post.file_count === 1 ? "file" : "files"}` : null,
    post.comment_count > 0 ? `${post.comment_count} ${post.comment_count === 1 ? "comment" : "comments"}` : null,
  ].filter(Boolean);

  const structuredData = JSON.stringify({
    "@context": "https://schema.org",
    "@type": isPaperType(post.post_type) ? "ScholarlyArticle" : "Article",
    headline: shorten(title, 110),
    url: `${SITE_URL}/post/${post.id}`,
    ...(post.abstract ? { abstract: post.abstract } : {}),
    ...(post.created_at ? { datePublished: post.created_at } : {}),
    ...(post.updated_at ? { dateModified: post.updated_at } : {}),
    ...(topics.length > 0 ? { keywords: topics.join(", ") } : {}),
    ...(doiUrl ? { sameAs: doiUrl, identifier: { "@type": "PropertyValue", propertyID: "DOI", value: post.doi } } : {}),
    author: [
      { "@type": "Person", name: post.author.full_name, url: `${SITE_URL}/scholar/${post.author.id}` },
      ...post.co_authors.map((coAuthor) => ({
        "@type": "Person",
        name: coAuthor.name,
        ...(coAuthor.id ? { url: `${SITE_URL}/scholar/${coAuthor.id}` } : {}),
      })),
    ],
    publisher: { "@type": "Organization", name: SITE_NAME, url: `${SITE_URL}/` },
    isAccessibleForFree: true,
  }).replace(/</g, "\\u003c");

  return (
    <PublicFrame>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData }} />

      <article className="mx-auto max-w-[760px] px-4 pb-16 pt-8 lg:px-0 lg:pt-12">
        <Link
          href={`/scholar/${post.author.id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {post.author.full_name}
        </Link>

        <div className="mt-6">
          <TypeBadge postType={post.post_type} />
          {/* Post title */}
          <h1 className="mt-2 text-[2rem] font-semibold leading-[1.15] text-foreground sm:text-[2.6rem]">{title}</h1>
        </div>

        <div className="mt-6 flex items-center gap-3">
          <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary text-sm font-semibold text-white">
            {post.author.profile_pic_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={post.author.profile_pic_url} alt="" className="h-full w-full object-cover" />
            ) : (
              <span aria-hidden="true">{initials}</span>
            )}
          </span>
          <div className="min-w-0">
            <Link href={`/scholar/${post.author.id}`} className="text-[15px] font-semibold text-foreground hover:underline">
              {post.author.full_name}
            </Link>
            <p className="truncate text-sm text-muted-foreground">
              {authorRole ? `${authorRole} · ` : ""}
              {formatDay(post.created_at)}
            </p>
          </div>
        </div>

        {(post.co_authors.length > 0 || post.hidden_co_authors > 0) && (
          <p className="mt-4 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
            <Users className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
            <span>With</span>
            {post.co_authors.map((coAuthor, index) => (
              <span key={`${coAuthor.name}-${index}`} className="text-foreground">
                {coAuthor.id ? (
                  <Link href={`/scholar/${coAuthor.id}`} className="font-medium hover:underline">{coAuthor.name}</Link>
                ) : (
                  coAuthor.name
                )}
                {index < post.co_authors.length - 1 || post.hidden_co_authors > 0 ? "," : ""}
              </span>
            ))}
            {post.hidden_co_authors > 0 && (
              <span>
                {post.co_authors.length > 0 ? "and " : ""}
                {post.hidden_co_authors} more {post.hidden_co_authors === 1 ? "member" : "members"}
              </span>
            )}
          </p>
        )}

        {(post.publisher_name || doiUrl) && (
          <p className="mt-3 text-sm text-muted-foreground">
            {post.publisher_name && <span>{post.publisher_name}{post.publication_date ? `, ${formatDay(post.publication_date)}` : ""}</span>}
            {post.publisher_name && doiUrl && <span aria-hidden="true"> · </span>}
            {doiUrl && (
              <a href={doiUrl} target="_blank" rel="noopener noreferrer" className="font-mono text-primary hover:underline">
                DOI: {post.doi}
              </a>
            )}
          </p>
        )}

        <div className="mt-8 rounded-2xl border border-border bg-card px-5 py-6 sm:px-8 sm:py-8">
          {post.abstract && (
            // Abstract
            <section aria-labelledby="abstract-heading" className="border-l-2 border-orbit pl-4">
              <h2 id="abstract-heading" className="text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">Abstract</h2>
              <p className="mt-2 whitespace-pre-line text-[17px] leading-relaxed text-foreground">{post.abstract}</p>
            </section>
          )}

          {post.content && (
            <div className={`whitespace-pre-wrap text-[17px] leading-[1.75] text-foreground ${post.abstract ? "mt-6" : ""}`}>
              {post.content}
            </div>
          )}

          {post.abstract_only && (
            <p className="mt-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-orbit-soft px-4 py-3 text-sm text-orbit-ink">
              <FileLock2 className="mt-0.5 h-[18px] w-[18px] flex-shrink-0" aria-hidden="true" />
              The author shares the full text with members on request.
            </p>
          )}

          {topics.length > 0 && (
            // Topics of the post
            <ul aria-label="Topics" className="mt-6 flex flex-wrap gap-x-3 gap-y-1">
              {topics.map((topic) => (
                <li key={topic} className="text-sm font-medium text-primary">#{topic}</li>
              ))}
            </ul>
          )}

          {(post.comment_count > 0 || post.file_count > 0) && (
            <p className="mt-6 flex flex-wrap gap-x-5 gap-y-1 border-t border-border pt-4 text-sm text-muted-foreground">
              {post.comment_count > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <MessageCircle className="h-4 w-4" aria-hidden="true" /> {post.comment_count} {post.comment_count === 1 ? "comment" : "comments"}
                </span>
              )}
              {post.file_count > 0 && (
                <span className="inline-flex items-center gap-1.5">
                  <Paperclip className="h-4 w-4" aria-hidden="true" /> {post.file_count} {post.file_count === 1 ? "file" : "files"}
                </span>
              )}
            </p>
          )}
        </div>

        <div className="mt-10">
          <JoinBox
            title="Join the conversation"
            text={
              memberOnly.length > 0
                ? `Members can see ${memberOnly.join(", ")}, ask the author to collaborate and join the discussion.`
                : "Members can ask the author to collaborate, save this post and join the discussion."
            }
            actionHref={`/feed?post=${post.id}`}
            actionLabel="Open in AcademicOrbit"
          />
        </div>
      </article>
    </PublicFrame>
  );
}
