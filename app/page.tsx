import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  Bookmark,
  Check,
  ChevronDown,
  FileLock2,
  FileText,
  FlaskConical,
  FolderKanban,
  GitBranch,
  GraduationCap,
  Handshake,
  Lock,
  MessageCircle,
  MessageSquare,
  Presentation,
  ScrollText,
  Share2,
  Users,
  Video,
} from "lucide-react";
import BrandLogo, { BrandName } from "@/components/BrandLogo";
import OrbitScene from "@/components/brand/OrbitScene";
import MobileMenu from "@/components/landing/MobileMenu";
// 3 Dec 2026: sections float in as they are scrolled to
import Reveal from "@/components/landing/Reveal";
// 12 Nov 2026: SEO (the FAQ names who runs the site, as the legal pages do)
import { OPERATOR_DETAILS, OPERATOR_NAME } from "@/lib/legal";

/*
 * 16 Nov 2026: new design. The home page, rebuilt: a night-sky opening with
 * the orbit animation, then paper-coloured sections set like a journal (serif
 * headlines, thin rules, no gradient cards). It is a server page now: all the
 * text is in the first response for search engines, and only the phone menu
 * needs JavaScript. The words of the features, steps, audiences and questions
 * are the ones written for search on 12 Nov 2026.
 */

export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

const RESEARCH_FIELDS = [
  "Computer Science", "Biomedical Engineering", "Physics", "Environmental Science",
  "Electrical Engineering", "Economics", "Psychology", "Materials Science",
  "Mathematics", "Public Health", "Chemistry", "Data Science",
];

const FEATURES = [
  {
    icon: FileText,
    title: "Research Feed",
    desc: "Publish ideas, papers, and datasets. Add co-authors, topics, and attachments. Get comments and collaboration interest from researchers worldwide.",
  },
  {
    icon: GitBranch,
    title: "Collaboration Requests",
    // 12 Nov 2026: says what really happens (accepting opens a chat; a workspace is made on the Workspace page)
    desc: "Send and receive structured requests to join a research idea. An accepted request opens a dedicated chat for the collaboration right away.",
  },
  {
    icon: Lock,
    title: "Controlled Paper Access",
    desc: "Keep full papers private by default. Approve or reject access requests individually, with a full audit trail of who asked and when.",
  },
  {
    icon: FolderKanban,
    title: "Shared Workspaces",
    desc: "Turn an accepted collaboration into a real workspace: tasks, milestones, file storage, and a progress timeline, all in one place.",
  },
  {
    icon: MessageSquare,
    title: "Direct & Group Messaging",
    desc: "Direct chats with connections, collaboration threads tied to a request, and workspace group chats, with typing indicators and read receipts.",
  },
  {
    icon: Video,
    title: "Meetings & Recording",
    desc: "Start a video meeting from any workspace in one click, and record sessions locally for later review or absent teammates.",
  },
  {
    icon: Bell,
    title: "Real-Time Notifications",
    desc: "Stay on top of new requests, comments, and approvals the moment they happen, with a live unread indicator across the app.",
  },
  {
    icon: Users,
    title: "Researcher Discovery",
    desc: "Search students, faculty, and alumni across institutions by department, skills, and research interests to find the right people to work with.",
  },
];

const STEPS = [
  {
    n: "01",
    title: "Build your academic profile",
    desc: "Add your department, skills, and research interests so the right collaborators can find you, and you can find them.",
  },
  {
    n: "02",
    title: "Post and discover research",
    desc: "Share an idea, paper, or dataset, or browse the feed to find research aligned with what you're working on.",
  },
  {
    n: "03",
    title: "Collaborate in a real workspace",
    // 12 Nov 2026: says what really happens (the team starts the workspace)
    desc: "Start a shared workspace with tasks, files, milestones, meetings, and a group chat, so the work actually moves forward.",
  },
];

// 12 Nov 2026: SEO. Who the platform is for: the words people search with
// (thesis partner, supervisor, co-authors, mentors, alumni) in plain text.
const AUDIENCES = [
  {
    icon: GraduationCap,
    title: "Students",
    desc: "Find a thesis or project partner, a supervisor, and real research experience. Show your skills and interests on your academic profile.",
  },
  {
    icon: Presentation,
    title: "Faculty & supervisors",
    desc: "Share research ideas and calls for collaboration, find motivated students, and keep full papers private until you approve each request.",
  },
  {
    icon: FlaskConical,
    title: "Researchers",
    desc: "Find co-authors across universities and disciplines, search 250 million published works, and run joint projects in shared workspaces.",
  },
  {
    icon: Handshake,
    title: "Alumni",
    desc: "Stay part of your university's research community, mentor students, and keep working with former classmates and teachers.",
  },
];

// 12 Nov 2026: SEO. Questions people ask search engines, answered on the
// page (and the same text as structured data below, as Google asks).
const FAQS = [
  {
    q: "What is AcademicOrbit?",
    a: "AcademicOrbit is a free research collaboration platform for students, faculty, researchers, and alumni. You can publish research notes and papers, find collaborators and mentors, and work together in shared workspaces with tasks, files, meetings, and chat.",
  },
  {
    q: "Is AcademicOrbit free to use?",
    a: "Yes. Creating an account and using AcademicOrbit is free.",
  },
  {
    q: "Who can join AcademicOrbit?",
    a: "Anyone aged 18 or older who studies or does research: undergraduate and postgraduate students, faculty members, researchers, and alumni from any university or institution.",
  },
  {
    q: "How do I find a research collaborator or mentor?",
    a: "Search researchers by department, skills, and research interests, send a collaboration request on a research post that interests you, or open Find Mentors to see researchers who offer mentorship.",
  },
  {
    q: "Who can read my full paper?",
    a: "You decide. Share a post with everyone, show only the abstract, or keep the full paper private and approve or reject each access request yourself.",
  },
  {
    q: "Who runs AcademicOrbit?",
    a: `AcademicOrbit is built and run by ${OPERATOR_NAME}, ${OPERATOR_DETAILS}.`,
  },
  {
    q: "Can I search published research papers?",
    a: "Yes. Discover searches about 250 million published works from open scholarly databases such as OpenAlex and Semantic Scholar.",
  },
];

// 12 Nov 2026: SEO. The FAQ as schema.org structured data ("<" escaped, as
// the Next.js JSON-LD guide recommends).
const FAQ_STRUCTURED_DATA = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQS.map(({ q, a }) => ({
    "@type": "Question",
    name: q,
    acceptedAnswer: { "@type": "Answer", text: a },
  })),
}).replace(/</g, "\\u003c");

// 12 Nov 2026: SEO. The landing page's section links (top bar, phone menu).
const SECTION_LINKS = [
  { label: "Features", href: "#features" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Who it's for", href: "#who-its-for" },
  { label: "FAQ", href: "#faq" },
];

const EYEBROW = "text-xs font-semibold uppercase tracking-[0.14em] text-orbit-ink";
const SECTION_TITLE = "mt-3 font-serif text-[2rem] font-medium leading-[1.1] tracking-tight text-foreground sm:text-[2.6rem]";

/** A sample post, drawn like a real one (a picture: nothing in it can be pressed). */
function SamplePost() {
  return (
    <div aria-hidden="true" className="rounded-2xl border border-border bg-card shadow-xl">
      <div className="flex items-center gap-3 px-5 pt-5">
        <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-white">KU</span>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold leading-tight text-foreground">Dr. Karim Uddin</p>
          <p className="mt-0.5 text-xs text-muted-foreground">Computer Science · 2h ago</p>
        </div>
      </div>
      <div className="px-5 pb-4 pt-3.5">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-brand-700">
          <ScrollText className="h-3.5 w-3.5" /> Preprint
        </p>
        {/* 12 Nov 2026: SEO and valid HTML: a sample post title in a picture, not a page heading */}
        <p className="mt-1.5 font-serif text-[21px] font-semibold leading-snug tracking-tight text-foreground">
          BanglaFormer: Low-Resource NLP for South Asian Languages
        </p>
        <div className="mt-3 border-l-2 border-orbit pl-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground">Abstract</p>
          <p className="mt-1 text-sm leading-relaxed text-foreground">
            We extend transformer architectures to low-resource Bangla corpora and report a 4.2 BLEU gain. Looking for collaborators with NLP or dataset experience.
          </p>
        </div>
        <p className="mt-3 text-[13px] font-medium text-primary">#nlp &nbsp; #bangla &nbsp; #transformers</p>
        <div className="mt-3 flex items-center gap-3 rounded-xl border border-amber-200 bg-orbit-soft px-3.5 py-2.5">
          <FileLock2 className="h-[18px] w-[18px] flex-shrink-0 text-orbit-ink" />
          <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">banglaformer-draft.pdf</span>
          <span className="text-xs font-semibold text-orbit-ink">On request</span>
        </div>
      </div>
      <div className="flex items-center gap-5 border-t border-border px-5 py-3 text-muted-foreground">
        <span className="flex items-center gap-1.5 text-[13px] font-medium"><Bookmark className="h-[18px] w-[18px]" /> 12</span>
        <span className="flex items-center gap-1.5 text-[13px] font-medium"><MessageCircle className="h-[18px] w-[18px]" /> 5</span>
        <span className="flex items-center gap-1.5 text-[13px] font-medium text-primary"><Handshake className="h-[18px] w-[18px]" /> 3</span>
        <Share2 className="ml-auto h-[18px] w-[18px]" />
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="min-h-screen overflow-x-hidden bg-background">
      {/* ───────── Top bar ───────── */}
      <header className="sticky top-0 z-50 border-b border-white/10 bg-ink">
        <div className="relative mx-auto flex h-16 max-w-[1240px] items-center gap-4 px-4 lg:px-6">
          <Link href="/" aria-label="AcademicOrbit home" className="flex flex-shrink-0 items-center gap-2.5">
            <BrandLogo size={32} tone="white" />
            <BrandName tone="white" className="text-xl leading-none" />
          </Link>

          <nav aria-label="Sections" className="mx-auto hidden items-center gap-1 md:flex">
            {SECTION_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-full px-3.5 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="ml-auto hidden items-center gap-2 md:flex">
            <Link href="/auth/login" className="rounded-full px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-white/10">
              Log in
            </Link>
            <Link href="/auth/signup" className="rounded-full bg-orbit px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-orbit-bright">
              Join free
            </Link>
          </div>

          <div className="ml-auto md:hidden">
            <MobileMenu links={SECTION_LINKS} />
          </div>
        </div>
      </header>

      <main>
        {/* ───────── Opening ───────── */}
        <section className="night-sky relative overflow-hidden">
          <div className="mx-auto grid max-w-[1240px] items-center gap-8 px-4 pb-16 pt-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:px-6 lg:pb-24 lg:pt-20">
            <div>
              <h1 className="text-white">
                <span className="block font-sans text-xs font-semibold uppercase tracking-[0.16em] text-orbit-bright">
                  Free research collaboration platform
                </span>
                <span className="mt-4 block text-[2.75rem] font-medium leading-[1.02] tracking-tight sm:text-6xl lg:text-[4.4rem]">
                  Where research finds its <span className="serif-italic text-orbit-bright">orbit</span>.
                </span>
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-relaxed text-slate-300">
                AcademicOrbit connects students, faculty, researchers and alumni in one place. Share your research, find
                collaborators and mentors, and run projects together in shared workspaces.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/auth/signup"
                  className="inline-flex items-center gap-2 rounded-full bg-orbit px-6 py-3.5 text-[15px] font-semibold text-ink transition-colors hover:bg-orbit-bright"
                >
                  Create Free Account <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/auth/login"
                  className="inline-flex items-center rounded-full border border-white/25 px-6 py-3.5 text-[15px] font-semibold text-white transition-colors hover:bg-white/10"
                >
                  Log In
                </Link>
              </div>

              <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-300">
                {["No setup cost", "Built for academic use", "You decide who reads your papers"].map((point) => (
                  <li key={point} className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-orbit-bright" aria-hidden="true" /> {point}
                  </li>
                ))}
              </ul>
            </div>

            <OrbitScene className="mx-auto h-auto w-full max-w-[420px] lg:max-w-[600px]" />
          </div>
        </section>

        {/* ───────── Disciplines ───────── */}
        <section aria-label="Research disciplines" className="border-b border-border py-9">
          <p className="px-4 text-center text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            Built for every research discipline
          </p>
          {/* 3 Dec 2026: the disciplines glide from left to right without end
              (paused under the pointer). The list is drawn three times; only
              the first is read out. With less motion asked for, the still
              list below is shown instead. */}
          <div className="marquee mt-5 overflow-hidden motion-reduce:hidden">
            <div className="marquee-track flex w-max">
              {[0, 1, 2].map((copy) => (
                <ul key={copy} aria-hidden={copy > 0 ? true : undefined} className="flex shrink-0 gap-3 pr-3">
                  {RESEARCH_FIELDS.map((field) => (
                    <li key={field} className="whitespace-nowrap rounded-full border border-border bg-card px-4 py-2 text-[15px] text-foreground">
                      {field}
                    </li>
                  ))}
                </ul>
              ))}
            </div>
          </div>
          <ul className="mx-auto mt-5 hidden max-w-[1000px] flex-wrap justify-center gap-2 px-4 motion-reduce:flex">
            {RESEARCH_FIELDS.map((field) => (
              <li key={field} className="rounded-full border border-border bg-card px-3.5 py-1.5 text-sm text-foreground">
                {field}
              </li>
            ))}
          </ul>
        </section>

        {/* ───────── Features ───────── */}
        <section id="features" className="scroll-mt-20 px-4 py-20 lg:px-6 lg:py-24">
          <div className="mx-auto max-w-[1240px]">
            {/* 3 Dec 2026: floats in (Reveal) */}
            <Reveal className="max-w-2xl">
              <p className={EYEBROW}>Features</p>
              <h2 className={SECTION_TITLE}>Everything a research team needs, in one place</h2>
              <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
                From the first idea to the published paper: post it, find the people, and do the work together.
              </p>
            </Reveal>

            <div className="mt-12 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURES.map(({ icon: Icon, title, desc }, index) => (
                <Reveal key={title} delay={(index % 4) * 90} className="border-t border-slate-300 pt-5">
                  <Icon className="h-6 w-6 text-primary" aria-hidden="true" />
                  <h3 className="mt-4 text-[17px] font-semibold text-foreground">{title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{desc}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* ───────── A post, close up ───────── */}
        <section id="preview" className="scroll-mt-20 border-y border-border bg-card px-4 py-20 lg:px-6 lg:py-24">
          <div className="mx-auto grid max-w-[1240px] items-center gap-12 lg:grid-cols-2">
            {/* 3 Dec 2026: floats in from the left (Reveal) */}
            <Reveal direction="left">
              <p className={EYEBROW}>Made for research, not for likes</p>
              <h2 className={SECTION_TITLE}>A post here reads like a paper, and works like a conversation</h2>
              <ul className="mt-7 space-y-5">
                {[
                  ["Say what it is", "Preprint, conference paper, thesis, dataset, poster, negative results, question: over twenty kinds of research posts."],
                  ["Keep control of the full text", "Show the abstract to everyone and decide, request by request, who gets the full paper."],
                  ["Turn interest into a team", "A reader can ask to collaborate in one step. Accept, and the two of you are in a chat."],
                ].map(([title, desc]) => (
                  <li key={title} className="flex gap-4">
                    <span className="mt-1 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-orbit-soft">
                      <Check className="h-3.5 w-3.5 text-orbit-ink" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="text-[17px] font-semibold text-foreground">{title}</h3>
                      <p className="mt-1 text-[15px] leading-relaxed text-muted-foreground">{desc}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Reveal>

            {/* 3 Dec 2026: floats in a little later (Reveal) */}
            <Reveal delay={150} className="relative mx-auto w-full max-w-[520px]">
              <div aria-hidden="true" className="absolute -inset-x-6 -inset-y-8 rounded-[2rem] bg-background" />
              <div className="relative">
                <SamplePost />
                <div aria-hidden="true" className="absolute -right-3 -top-5 flex items-center gap-2.5 rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-lg sm:-right-8">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-orbit-soft">
                    <Handshake className="h-4 w-4 text-orbit-ink" />
                  </span>
                  <span>
                    <span className="block text-[13px] font-semibold text-foreground">New collaboration request</span>
                    <span className="block text-xs text-muted-foreground">2 min ago</span>
                  </span>
                </div>
              </div>
            </Reveal>
          </div>
        </section>

        {/* ───────── How it works ───────── */}
        <section id="how-it-works" className="scroll-mt-20 px-4 py-20 lg:px-6 lg:py-24">
          <div className="mx-auto max-w-[1240px]">
            {/* 3 Dec 2026: floats in (Reveal) */}
            <Reveal className="max-w-2xl">
              <p className={EYEBROW}>How it works</p>
              <h2 className={SECTION_TITLE}>From profile to project in three steps</h2>
            </Reveal>
            <ol className="mt-12 grid gap-10 md:grid-cols-3 md:gap-8">
              {STEPS.map((step, index) => (
                <Reveal as="li" key={step.n} delay={index * 120} className="border-t border-slate-300 pt-5">
                  <p className="font-serif text-5xl font-medium leading-none text-orbit" aria-hidden="true">{step.n}</p>
                  <h3 className="mt-5 text-xl font-semibold text-foreground">{step.title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{step.desc}</p>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        {/* ───────── Who it's for ───────── */}
        <section id="who-its-for" className="scroll-mt-20 border-y border-border bg-card px-4 py-20 lg:px-6 lg:py-24">
          <div className="mx-auto max-w-[1240px]">
            {/* 3 Dec 2026: floats in (Reveal) */}
            <Reveal className="max-w-2xl">
              <p className={EYEBROW}>Who it&apos;s for</p>
              <h2 className={SECTION_TITLE}>For everyone in a university&apos;s research community</h2>
            </Reveal>
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {AUDIENCES.map(({ icon: Icon, title, desc }, index) => (
                <Reveal key={title} delay={(index % 4) * 90} className="rounded-2xl border border-border bg-background p-6">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-ink">
                    <Icon className="h-5 w-5 text-orbit-bright" aria-hidden="true" />
                  </span>
                  <h3 className="mt-5 text-lg font-semibold text-foreground">{title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{desc}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* ───────── FAQ ───────── */}
        <section id="faq" className="scroll-mt-20 px-4 py-20 lg:px-6 lg:py-24">
          <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: FAQ_STRUCTURED_DATA }} />
          <div className="mx-auto grid max-w-[1240px] gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
            {/* 3 Dec 2026: floats in (Reveal) */}
            <Reveal direction="left">
              <p className={EYEBROW}>FAQ</p>
              <h2 className={SECTION_TITLE}>Questions, answered</h2>
              <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
                More in the <Link href="/privacy" className="font-semibold text-primary hover:underline">Privacy Policy</Link> and
                the <Link href="/terms" className="font-semibold text-primary hover:underline">Terms of Service</Link>.
              </p>
            </Reveal>
            <Reveal delay={120} className="border-t border-slate-300">
              {FAQS.map(({ q, a }) => (
                <details key={q} className="group border-b border-slate-300">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-left text-[17px] font-semibold text-foreground [&::-webkit-details-marker]:hidden">
                    {q}
                    <ChevronDown className="h-5 w-5 flex-shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <p className="pb-5 pr-9 text-[15px] leading-relaxed text-muted-foreground">{a}</p>
                </details>
              ))}
            </Reveal>
          </div>
        </section>

        {/* ───────── Closing ───────── */}
        <section className="px-4 pb-20 lg:px-6 lg:pb-24">
          {/* 3 Dec 2026: floats in (Reveal) */}
          <Reveal className="night-sky mx-auto max-w-[1240px] overflow-hidden rounded-[1.75rem] px-6 py-14 text-center sm:px-12 sm:py-20">
            <h2 className="mx-auto max-w-2xl font-serif text-[2.1rem] font-medium leading-[1.08] tracking-tight text-white sm:text-5xl">
              Bring your research into <span className="serif-italic text-orbit-bright">orbit</span>.
            </h2>
            <p className="mx-auto mt-4 max-w-xl text-lg leading-relaxed text-slate-300">
              Join for free, set up your profile in a few minutes, and meet the people working on what you care about.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/auth/signup"
                className="inline-flex items-center gap-2 rounded-full bg-orbit px-6 py-3.5 text-[15px] font-semibold text-ink transition-colors hover:bg-orbit-bright"
              >
                Get Started <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/auth/login"
                className="inline-flex items-center rounded-full border border-white/25 px-6 py-3.5 text-[15px] font-semibold text-white transition-colors hover:bg-white/10"
              >
                I already have an account
              </Link>
            </div>
          {/* 3 Dec 2026: end of the floating closing card */}
          </Reveal>
        </section>
      </main>

      {/* ───────── Footer ───────── */}
      <footer className="border-t border-border bg-card px-4 py-10 lg:px-6">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <Link href="/" aria-label="AcademicOrbit home" className="inline-flex items-center gap-2.5">
              <BrandLogo size={30} />
              <BrandName className="text-lg leading-none" />
            </Link>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-muted-foreground">
              Digital Research Collaboration Platform for Students, Faculty &amp; Researchers Worldwide
            </p>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-muted-foreground">
            <a href="#features" className="hover:text-foreground">Features</a>
            <a href="#faq" className="hover:text-foreground">FAQ</a>
            <Link href="/auth/login" className="hover:text-foreground">Log in</Link>
            <Link href="/auth/signup" className="hover:text-foreground">Sign up</Link>
            <Link href="/privacy" className="hover:text-foreground">Privacy</Link>
            <Link href="/terms" className="hover:text-foreground">Terms</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
