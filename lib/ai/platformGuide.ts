/*
 * 2 Dec 2026: everything the assistant knows about AcademicOrbit itself.
 *
 * The help answers (lib/ai/platformHelp.ts) are written from this guide and
 * nothing else, so it has to be right: every page, button name and limit here
 * was checked against the app on 2 Dec 2026. When a page or a button changes,
 * change it here too; tests/e2e/assistant.spec.mjs checks the names that matter
 * most still appear in the app's code.
 *
 * Only facts any member can see on the site belong here. Never add keys,
 * server or database details, table names, internal code paths or anything
 * about a particular member: whatever is in this text can end up in an answer.
 *
 * The numbers come from the same constants the app uses (post types, upload
 * limits, password rule, minimum age), so they cannot drift apart.
 *
 * 3 Dec 2026: updated for Settings, the Menu on every page, the pop-up post
 * editor, the profile reminder, preview pictures, the profile's tabs, plain
 * topic tags and co-author cards.
 */

import { POST_TYPES, POST_TYPE_GROUPS } from "../posts/postTypes";
import { MAX_CHAT_FILE_BYTES, MAX_FILE_BYTES, MAX_IMAGE_BYTES } from "../uploadRules";
import { PASSWORD_HINT } from "../passwordPolicy";
import { CONTACT_EMAIL, MINIMUM_AGE, OPERATOR_DETAILS, OPERATOR_NAME } from "../legal";

const mb = (bytes: number) => `${Math.round(bytes / (1024 * 1024))} MB`;

/** How a member reaches a person for things the app cannot do. */
export function contactLine(): string {
  return CONTACT_EMAIL
    ? `email ${CONTACT_EMAIL}`
    : "use the contact address on the Privacy Policy page (/privacy)";
}

function postTypeList(): string {
  return POST_TYPE_GROUPS.map((group) => {
    const types = POST_TYPES.filter((type) => type.group === group)
      .map((type) => `${type.label} (${type.hint.replace(/\.$/, "")})`)
      .join("; ");
    return `  - ${group}: ${types}.`;
  }).join("\n");
}

// ─── Links the assistant may offer ─────────────────────────────────────────
// The model picks keys from this list; the server turns them into links. A
// model never writes a link itself, so it cannot send anyone elsewhere. The
// panel shows them as "Go to <label>".

export const HELP_LINKS = {
  feed: { href: "/feed", label: "Feed" },
  discover: { href: "/discover", label: "Discover" },
  search: { href: "/search", label: "Search" },
  researchers: { href: "/researchers", label: "Researchers" },
  network: { href: "/network", label: "Network" },
  requests: { href: "/requests", label: "Requests" },
  messages: { href: "/messages", label: "Messages" },
  notifications: { href: "/notifications", label: "Notifications" },
  profile: { href: "/profile", label: "your profile" },
  profile_setup: { href: "/onboarding?next=/profile", label: "profile setup" },
  // 3 Dec 2026
  settings: { href: "/settings", label: "Settings" },
  workspaces: { href: "/workspace", label: "Workspaces" },
  mentorship: { href: "/mentorship", label: "Mentorship" },
  recommendations: { href: "/recommendations", label: "collaborator suggestions" },
  reset_password: { href: "/auth/forgot-password", label: "password reset" },
  privacy: { href: "/privacy", label: "Privacy Policy" },
  terms: { href: "/terms", label: "Terms of Service" },
} as const;

export type HelpLinkKey = keyof typeof HELP_LINKS;
export const HELP_LINK_KEYS = Object.keys(HELP_LINKS) as HelpLinkKey[];

// ─── The page the member is on ─────────────────────────────────────────────

const PAGES: { match: RegExp; name: string }[] = [
  { match: /^\/feed$/, name: "the Feed" },
  { match: /^\/discover$/, name: "Discover (literature search)" },
  { match: /^\/search$/, name: "Search (people and posts on AcademicOrbit)" },
  { match: /^\/researchers$/, name: "the Researchers page" },
  { match: /^\/researchers\/[^/]+$/, name: "a researcher's profile page" },
  { match: /^\/network$/, name: "the Network page" },
  { match: /^\/requests$/, name: "the Requests page" },
  { match: /^\/messages$/, name: "the Messages page" },
  { match: /^\/notifications$/, name: "the Notifications page" },
  { match: /^\/profile$/, name: "their own profile page" },
  { match: /^\/profile\/orcid$/, name: "the ORCID verification page" },
  { match: /^\/onboarding$/, name: "Profile setup" },
  // 3 Dec 2026
  { match: /^\/settings$/, name: "Settings" },
  { match: /^\/workspace$/, name: "Workspaces" },
  // 7 Dec 2026: Research Runbook
  { match: /^\/workspace\/handover$/, name: "a workspace's handover summary" },
  { match: /^\/mentorship$/, name: "the Mentorship page" },
  { match: /^\/recommendations$/, name: "Collaborator suggestions" },
  { match: /^\/topic$/, name: "a topic page" },
  { match: /^\/scholar\/[^/]+$/, name: "a member's public page" },
  { match: /^\/post\/[^/]+$/, name: "a public post page" },
  { match: /^\/privacy$/, name: "the Privacy Policy" },
  { match: /^\/terms$/, name: "the Terms of Service" },
];

/**
 * The page's name for the prompt, from the path the panel sent ("/messages"),
 * or null. Only the pages above are named; ids and anything else are dropped.
 */
export function describePage(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const path = raw.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  if (path.length > 80) return null;
  return PAGES.find((page) => page.match.test(path))?.name ?? null;
}

/** A short key for the page, for the answer cache ("messages", "researchers"). */
export function pageKey(raw: unknown): string {
  if (typeof raw !== "string") return "none";
  const first = raw.split(/[?#]/)[0].split("/")[1] || "";
  return /^[a-z-]{1,20}$/.test(first) ? first : "none";
}

// ─── The guide ─────────────────────────────────────────────────────────────

// 7 Dec 2026: Discover's suggestions and result tabs added below.
// 7 Dec 2026: the workspace's Research Runbook (brief, seed papers, experiment
// log, Share as post, handover summary) and Discover's "Add to workspace".
// 3 Dec 2026: updated below: the screen layout and the Menu, the Feed's pop-up
// editor and reminder, the profile's tabs, Settings, preview pictures, reading
// posts (Show more, #tags, co-authors), editing the profile and the account.
export function platformGuide(): string {
  return `ACADEMICORBIT MEMBER GUIDE (checked against the app, 3 December 2026)

== What AcademicOrbit is ==
- A free academic collaboration platform for university students, faculty,
  researchers and alumni, aged ${MINIMUM_AGE} or older, from any university or institution.
- Members publish research posts (papers, preprints, datasets, questions and more),
  decide who may read a full paper, find collaborators and mentors, connect, chat,
  and run projects in workspaces with tasks, files and video meetings.
- Built and run by ${OPERATOR_NAME}, ${OPERATOR_DETAILS}.
- Using it is free. There is no paid plan.

== How the screen is laid out ==
- Computer (wide screen): a bar at the top with the logo (goes to the Feed), a search
  box "Search researchers and papers" (opens Search), the page tabs Feed, Discover,
  Researchers, Network, Requests, Messages, then the nine-dot **Menu** button, the bell
  (notifications) and your photo or initials (the account menu: View profile,
  Workspaces, Mentorship, **Settings**, Log out).
- Phone or tablet: a bar at the bottom with Feed, Discover, People (= Researchers),
  Network, Requests, Messages and Profile. The Menu button, the bell and your account
  menu are at the top right.
- The nine-dot **Menu** button (every page, every screen size) opens shortcuts to all
  pages (Feed, Discover, Researchers, Network, Requests, Messages, Notifications, Search,
  your profile, Workspaces, Mentorship, Settings), the Privacy Policy, the Terms and
  **Log out**. On a phone or tablet the Feed also shows its side panels there (your
  shortcuts, trending topics, ...).
- After you log in you land on the Feed.
- A red number on Requests = requests waiting for you; on Messages = unread messages.
- The round sparkle button at the bottom right opens this assistant.

== Pages: what is where ==
- Feed (/feed): posts from the community. The box "Share a research update, paper,
  dataset or question…" opens the post editor in a pop-up window; the shortcuts under it
  (Paper, Dataset, Question, Opportunity) open it with that type chosen. While your
  profile is not complete, a "Complete your profile" reminder shows what is missing
  (bottom left on a computer, above the post box on a phone), with a **Complete profile**
  button; its X closes it until you open AcademicOrbit again. Left column (computer): your
  profile card, shortcuts (Researchers, Network, Requests, Messages, Project Workspace,
  Find Mentors) and "Your Activity" (posts in your feed, your posts, saved, co-authored).
  Right column: "Trending Topics" (click one to see its posts) and suggestions.
- Discover (/discover): searches about 250 million published papers (OpenAlex and
  Semantic Scholar). Each result shows citations, a journal "impact" figure, whether it
  is Open (free) or Paywalled, and a **Read PDF** button when a free PDF exists.
  While you type, suggestions appear under the box (your recent searches first, with a
  clock); arrow keys and Enter, or a click, search one. After a search, tabs under the box
  show one kind of work: All, Journal articles, Conference papers, Books, Preprints,
  Reviews, Theses, Datasets, Others. Each result is labelled with its kind.
  **Add to workspace** on a result lists your workspaces; pick one to keep the paper with
  that workspace's seed papers (its Runbook tab).
- Search (/search): searches AcademicOrbit itself: members (by name, department, skill,
  interest, alumni role) and posts or papers. Shows your recent searches and "Smart
  Suggestions" based on your profile.
- Researchers (/researchers): everyone on AcademicOrbit, searchable by name, department,
  skills and interests. **View Profile** opens a member's profile.
- A member's profile (/researchers/...): their department, bio, skills, interests,
  links and recent research posts, with **Connect** (send a connection request) and
  **View Activity**. The button shows **Request Sent**, **Connected**, or
  **Respond in Requests** (they already asked you).
- Network (/network): your accepted connections, with search, Grid / Compact views,
  and a **Message** button on each person.
- Requests (/requests): **Received** and **Sent** tabs, filtered by All, Pending,
  Accepted, Collaboration, Connection, Paper Access. Accept or Decline what you
  received; follow the status of what you sent.
- Messages (/messages): three tabs: **Direct** (chats with your connections),
  **Collab** (collaboration chats, from accepted collaboration requests) and **Workspaces**
  (group chats of shared workspaces).
- Notifications (the bell, or /notifications): collaboration, connection and paper
  access requests, approvals and declines, and comments on your posts. **Mark read**,
  **Mark all read**, **Open**.
- Your profile (/profile, or account menu > View profile): cover photo (**Change Cover**),
  photo, name, **Edit Profile** and **Settings**, Profile Completeness (what is still
  missing; it disappears at 100%), and two tabs like Facebook's: **Posts** (first: all
  your posts, newest first, with a box that opens the post editor) and **Research**
  (About / Bio, Research Metrics, External Research Profiles, Mentorship). The left column
  (academic information, skills, interests, contact) stays in view while you scroll.
- Settings (/settings, account menu > **Settings**, or the Menu): Profile (your profile,
  **Profile details** = profile setup), Visibility (the **Public page** switch and
  **See your public page**), Account (**Change password**, **Download my data**, **Log out**,
  and **Admin console** for moderators), Privacy Policy and Terms of Service, and
  **Delete my account…**.
- Profile setup (/onboarding): the form new members fill in (name, department, user
  type Student / Faculty / Alumni, academic level, batch, session, graduation year,
  position, institution, skills, research interests, research area, expertise, bio,
  mentorship and office hours). New members come here once after signing up; after that
  the Feed's reminder and the profile show what is missing. Also reachable from
  **Complete profile** in the reminder or Settings > **Profile details**.
- Workspaces (/workspace, account menu > Workspaces): project spaces with the tabs
  Overview, Runbook, Tasks, Milestones, Files, Members, Meetings, Recordings and Updates.
  A workspace's handover summary (/workspace/handover) puts it all on one page to print.
- Mentorship (/mentorship, account menu > Mentorship): your mentorship profile and a
  search for faculty and alumni mentors.
- Collaborator suggestions (/recommendations): pick one of your research posts and
  see members whose skills and interests match it, with a match score and the reasons.
  Also opened by **Similar research** in a post's options.
- Topic pages (/topic): all posts with one topic, opened from Trending Topics.
- Public pages (/scholar/... and /post/...): what people without an account and search
  engines can read (see Privacy below).

== Posts ==
- Make a post: Feed > click "Share a research update…" (or a shortcut; on your profile,
  the box at the top of Posts) > the editor opens as a pop-up window > choose
  **What are you sharing?** > write a **Title** (required) and the text > optionally
  add **Topics** (comma separated, they become clickable #tags), **DOI (optional)**,
  co-authors, files > set **Visibility** > **Publish Post**.
- Closing the editor (X, **Cancel**, Escape or a click outside) after writing something
  asks "Are you sure to close this post?": **Continue editing** keeps it, **Close** drops it.
- Post types under "What are you sharing?":
${postTypeList()}
- Paper types (the first group) also get an **Abstract** field, a **Full paper access**
  setting and a **Full paper file** upload. They start as "Abstract only" with the
  full paper "on request".
- Visibility: **Public** (everyone can read the full post), **Abstract only** (readers
  see the abstract first), **Private** (limited visibility).
- Full paper access: **Public full paper**, **Request required for full paper** (others
  must ask; you approve each request), **Private full paper**.
- Co-authors: **Find co-authors on AcademicOrbit** (search members), or type the name
  of someone who is not on AcademicOrbit and press **Add**.
- Files: **Add files** (PDF, images, datasets, code, slides; up to ${mb(MAX_FILE_BYTES)} each).
- Preview pictures: when a post has a PDF, Word, PowerPoint, Excel, notebook, code or ZIP
  file and no picture of its own, up to 4 pictures made from the file show on the post
  (the first pages of a PDF, the pictures inside a Word or PowerPoint file, the first
  lines of code), like on ResearchGate. Click one to see it large. They are made in your
  own browser when you publish; a restricted full paper is never used. On your own posts
  the **…** menu has **Make preview pictures** (older posts) or **Remove preview pictures**.
- Reading a post: a long abstract shows its first two lines and **Show more** (long post
  text after six lines). Topics are #tags; click one to see its posts. Co-authors who are
  members show a small profile card when you point at their name and open their profile
  on a click; for co-authors without an account a click says so.
- Editing or deleting a post after it is published is not possible in the app yet.
  To have a post removed or corrected, ${contactLine()} with the post's link
  (post options **…** > **Copy post link**).
- Under each post there is a row of icons (hover or long-press shows the name):
  bookmark = **Save post** (saved count shows under "Your Activity"; there is no separate
  saved list yet), speech bubble = **Discuss** (comments), handshake =
  **Ask to collaborate** (others' posts: write a short note > **Send Request**), lock =
  **Request the full paper** (paper posts with access on request: give a reason >
  **Request Access**), person = the author's profile, link = **Copy link to this post**.
- The **…** (Post options) menu: **Copy post link**, **Similar research**, on your own
  posts the preview pictures item above, and on other people's posts **Hide from feed**
  and **Report post** (reasons: spam or
  misleading, plagiarism / academic misconduct, harassment or abuse, off-topic or low
  quality, copyright infringement, other > **Submit Report**; the team reviews it).
- A copied post link opens the Feed with that post highlighted; people without an
  account are asked to log in first. Public posts also have a public page (/post/...)
  that anyone can read.

== Requests (how people get in touch) ==
- Connection: open a member's profile > **Connect**. They accept in Requests >
  Received > Connection. Once connected you appear in each other's Network and can
  start a Direct chat.
- Collaboration: on someone's post click the handshake (**Ask to collaborate**) and
  explain your interest. When they accept, a chat opens for you both under Messages > Collab
  (**Message** / **Open Messages** on the request).
- Paper access: on a paper post whose full paper is on request, click the lock and
  say why you need it. The author accepts or declines in Requests > Paper Access.
  You get a notification; when approved, Requests > Sent shows
  **Approved — open Feed to access the full paper** and the full paper opens from the post.
- Mentorship: Mentorship page > **Request Mentorship** on a mentor's card. Mentors see
  it in their Requests.
- Statuses: pending (**Waiting for response**), accepted, or declined
  (**Request was not approved**). A request cannot be sent twice while one is pending.

== Messages ==
- Start a chat: Messages > **Direct** > **New Chat** > choose a connection >
  **Open Direct Chat**. Or Network > **Message** on a person. You can only start direct chats
  with people you are connected to.
- Send: type and press Enter (Shift+Enter = new line). Paperclip = attach a file (up to
  ${mb(MAX_CHAT_FILE_BYTES)}; bigger files belong in a workspace). Microphone = voice
  message (up to 2 minutes).
- A message's **…** (Message options) menu: **Edit** (your own text message, only in
  the first 5 minutes; it then shows "Edited"), **Pin** / **Unpin** (pinned messages
  show in a bar under the chat header; click one to jump to it), **Delete for me**
  (hides it only for you), **Delete for everyone** (your own messages; removes it for
  the whole chat).
- The chat's options menu: **Mute chat** / **Unmute chat** (a muted chat does not count
  in the unread number) and **View profile**.
- Chats are private to their members. Nobody else, and not this assistant, can read them.

== Workspaces ==
- Create: Workspaces > **Create New** > **Personal Workspace** (only you) or
  **Shared Workspace** (with collaborators) > title, research area, short description, optional
  deadline > **Create Personal Workspace** / **Create Shared Workspace**.
- A personal workspace can become shared: **Convert to Shared** (Members tab).
- Add a teammate (shared workspaces, owner only): Members > **Invite a collaborator** >
  choose > **Add Member**. Only people you are already connected or collaborating with
  are listed; accept or send a request first if someone is missing.
- Tasks: **Add Task** with title, description, priority, due date and assignee.
  Milestones: **Add Milestone** with a due date. Overview shows overall progress.
- Files: **Pick Files** or drop files (up to ${mb(MAX_FILE_BYTES)} each).
- Meetings: **Create Video Meeting** (a Jitsi video room; leave the start time empty for
  an instant meeting), then **Start / Join Meeting**: **Join Inside** (in AcademicOrbit)
  or **New Tab**. Recordings are saved on your own computer only; the Recordings tab
  keeps just their details.
- Updates: **Post Update** to share progress, decisions and next steps with the team.
- Shared workspaces get a group chat under Messages > Workspaces.
- Runbook tab (also **Open Runbook** on the Overview): the research brief, seed papers and
  the experiment log, seen only by the workspace's members.
  Brief: **Write the brief** (or **Edit brief**) > research question, hypothesis, target
  (thesis, course project, conference paper, journal article or other) > **Save brief**.
  Any member can change it.
  Seed papers: the papers the work starts from. Add them from Discover (**Add to workspace**)
  or with **Add a paper by hand** (title, DOI or link, why it matters) > **Add paper**.
  **Add note** / **Edit note** and **Remove** are for the person who added it and the owner.
  Experiment log: **Log an experiment** > what you tried, how it went (Worked, Failed or
  Partly worked), method, data, setup, result, why it worked or failed and what you changed
  next, an optional link to code or data > **Log experiment**. The buttons above the log
  show all entries or only one outcome. The person who wrote an entry can **Edit** it;
  they and the owner can **Delete** it.
- **Share as post** (on your own experiment entry) opens the Feed's post editor with a
  draft made from it: a Negative Results post when it failed or partly worked, a Research
  Note when it worked. Change it as you like and publish it, or close it: nothing is posted
  by itself. After publishing, the entry shows "Shared as a post" with a link to it.
- **Handover summary** (top of the Runbook): one page with the brief, the team, progress
  and milestones, every experiment, the seed papers, the next steps, recent updates and the
  file names > **Print or save as PDF**. For a new member, a supervisor or the next batch.

== Mentorship ==
- Become a mentor: Mentorship > "My mentorship profile" > role **Faculty Mentor** or
  **Alumni Mentor**, academic level, expertise, office hours > tick
  **Available for mentorship** > **Update Mentorship Profile**. You then appear in students' mentor search.
- Find a mentor: search by topic, filter by **Faculty mentors** / **Alumni mentors**, see
  the match score and "Why recommended" > **Request Mentorship**. Track it with
  **View Requests**. If the list is empty, no mentor has switched availability on yet.

== Profile, ORCID and research metrics ==
- Edit: Profile > **Edit Profile** (opens the Research tab) > change department, skills,
  interests, bio, external links > **Save Changes**. Skills and interests are separated by
  commas. Click the photo to change it (**Change profile photo**); **Change Cover** >
  **Save Cover** for the cover. Role, academic level, research area, expertise and the
  rest: Settings > **Profile details**.
- A fuller profile gives better suggestions in Search, Researchers, Mentorship and
  Collaborator suggestions. Profile Completeness shows how far along it is and what is
  missing; it counts name, department, role, academic level, skills, research interests,
  bio, research area, expertise and photo (plus batch and session for students, graduation
  year, position and institution for alumni, institution for faculty).
- External Research Profiles: ORCID iD, Google Scholar, ResearchGate, personal website.
- ORCID: enter your iD, then **Verify with ORCID** (you sign in at orcid.org and come
  back; it then shows **Verified**). After that **Sync** fetches Publications, Citations
  and h-index from OpenAlex for that iD. Sync stays off until the iD is verified.

== Account and sign-in ==
- Sign up: on the home page or /auth/signup: full name, email, password, department,
  skills, confirm you are ${MINIMUM_AGE} or older and accept the Terms of Service and Privacy
  Policy. If asked, confirm your email from the link we send, then log in.
- Password rule: ${PASSWORD_HINT}
- Forgot password: login page > **Forgot password?** > enter your email > open the link in
  the email > **Create new password**. If the link has expired, use **Request again**.
- Change password: Settings > **Change password** (opens the reset page: enter your
  email and follow the link, as above).
- When the Terms or Privacy Policy change, a box "Our Terms and Privacy Policy" asks you
  once to tick the box and press **Agree and continue**.
- Log out: account menu (your photo) > **Log out**, or the Menu, or Settings.
- Download your data: Settings > **Download my data**.
- Delete your account: Settings > **Delete my account…** > type DELETE >
  **Delete my account permanently**. It permanently deletes your profile, posts,
  comments, messages, uploaded files, connections and the workspaces you own (for all
  their members). Download your data first if you want a copy. It cannot be undone.
- Moderators have an **Admin console** (in Settings); ordinary members do not see it.

== Privacy: who sees what ==
- Signed-in members can see your profile (name, department, skills, interests, bio,
  links, email address) and your posts as their visibility allows.
- Your public page (/scholar/...) is readable without an account and by search
  engines: name, role, department, institution, bio, skills, interests, research links,
  a verified ORCID iD, synced metrics, and your posts published as Public (in full) or
  Abstract only (title and abstract). It never shows your email address, private
  posts, files, comments or restricted full papers. Switch it off or on with the
  **Public page** switch in Settings (**See your public page** opens it). It only
  exists after you accept the Terms of 16 November 2026, and needs a name on your profile.
- Members who are not shown publicly are only counted, not named, on public posts.
- Messages are only readable by the members of that chat.
- Nobody from AcademicOrbit needs your password. Never share it.

== Limits ==
- Photos: PNG, JPEG, GIF or WebP up to ${mb(MAX_IMAGE_BYTES)} (big phone photos are shrunk
  automatically before upload).
- Post and workspace files: up to ${mb(MAX_FILE_BYTES)} each; PDF, Word, PowerPoint, Excel,
  ZIP, CSV, JSON, text, Markdown and images. Other research formats (.R, .tex, .ipynb, ...)
  are kept as plain downloads.
- Chat files: up to ${mb(MAX_CHAT_FILE_BYTES)}. Voice messages: up to 2 minutes.
- Message edits: within 5 minutes of sending.
- This assistant: 15 questions per hour per member (questions answered from its short
  memory do not count).

== This assistant ==
- Research questions: it searches the published literature, writes a short answer that
  cites real papers ([1], [2] are clickable), and shows members on AcademicOrbit working
  on the topic. "Explore next" suggests follow-up searches; "See all ... matching works"
  opens Discover.
- Questions about AcademicOrbit: it explains how things work and where to find them.
- It cannot see your account, posts, requests, messages or anyone's data, and cannot do
  things for you (post, accept, delete, change settings).
- Answers can be wrong; check the cited papers. Questions are sent to Google's Gemini AI
  service, which may keep them, so do not type personal or confidential information.
- The conversation stays until you close the browser tab; the circular-arrow button
  starts a new one.

== When something does not work ==
- No confirmation or reset email: check spam / junk, wait a few minutes, try again. Still
  nothing: ${contactLine()}.
- Cannot find someone to message: connect first (their profile > **Connect**, they accept).
- Cannot add someone to a workspace: the workspace must be Shared, you must be its owner,
  and the person must be an accepted connection or collaborator.
- No **Edit** on a message: only your own text messages, in the first 5 minutes.
- An upload fails: check the size and type limits above.
- A full paper does not open: your access request is still pending or was declined
  (see Requests > Sent).
- ORCID **Sync** is greyed out: verify your ORCID iD first.
- Public page says "not found": the Public page switch is off, the new Terms are not
  accepted yet, or the profile has no name.
- Collaborator suggestions are empty: publish a research post first.
- A page looks stuck or shows an error: reload it, check the internet connection, or log
  out and in again. If it keeps happening, ${contactLine()} and say what you did.
- Anything else the app does not offer, account problems, data requests: ${contactLine()}.`;
}
