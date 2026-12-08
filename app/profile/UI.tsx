"use client";

// My profile page (draws only): cover, photo, name, completeness, tabs (Posts / Research), the
// Research tab's cards (academic info, skills, interests, contact, bio, research metrics, external
// profiles, mentorship). All data and handlers come from ProfileClient.tsx.

import { useCallback, useMemo, useRef, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import ProfilePosts from "./ProfilePosts";
import type { ProfileTab } from "./ProfileClient";
import AppSkeleton from "@/components/AppSkeleton";
import AppNav from "@/components/AppNav";
import {
  Camera,
  Check,
  X,
  Edit3,
  Star,
  Mail,
  Globe,
  Zap,
  GitBranch,
  BookOpen,
  TrendingUp,
  BarChart2,
  Award,
  FileText,
  Users,
  Bookmark,
  Upload,
  ImageIcon,
  ExternalLink,
  Link2,
  RefreshCcw,
  ShieldCheck,
  Settings,
  UserRoundPen,
} from "lucide-react";

/** Props from ProfileClient: profile fields, their setters, edit mode and the handlers. */
type ProfileUIProps = {
  loading: boolean;
  saving: boolean;
  uploading: boolean;
  editMode: boolean;

  email: string;
  name: string;
  dept: string;
  skills: string;
  interests: string;
  bio: string;
  orcidId: string;
googleScholarUrl: string;
researchGateUrl: string;
personalWebsiteUrl: string;

externalPublicationCount: number;
externalCitationCount: number;
externalHIndex: number;
externalMetricsSyncedAt: string;
syncingMetrics: boolean;
  orcidVerifiedAt?: string;
  orcidSignInAvailable?: boolean;
  handleVerifyOrcid?: () => void;
  userId: string;
  tab: ProfileTab;
  setTab: (tab: ProfileTab) => void;
  completion: { score: number; missing: string[] };

  profilePicUrl: string;
  coverPhotoUrl: string;
  previewProfileUrl: string;
  previewCoverUrl: string;

  profilePicFile: File | null;
  coverPhotoFile: File | null;

  setEditMode: (value: boolean) => void;
  setName: (value: string) => void;
  setDept: (value: string) => void;
  setSkills: (value: string) => void;
  setInterests: (value: string) => void;
  setBio: (value: string) => void;
  setOrcidId: (value: string) => void;
setGoogleScholarUrl: (value: string) => void;
setResearchGateUrl: (value: string) => void;
setPersonalWebsiteUrl: (value: string) => void;
handleSyncExternalMetrics: () => void;

  handleProfilePicSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleCoverPhotoSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleUploadProfilePic: () => void;
  handleUploadCover: () => void;
  handleCancelCover: () => void;
  handleSave: () => void;
};

/** Missing fields that can be filled in on this page (the rest are in the setup form). */
const EDITABLE_HERE = new Set(["Full name", "Department", "Skills", "Research interests", "Bio"]);

/** "a, b" -> ["a","b"] for the skill and interest pills. */
function splitCommaItems(value: string) {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Initials for a profile without a photo. */
function getInitials(name: string, email: string) {
  const source = (name || email.split("@")[0] || "U").trim();
  const parts = source.split(/\s+/);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || "")).toUpperCase() || "U";
}
/** Adds https:// to a link that has no scheme. */
function normalizeUrl(url: string) {
  const clean = url.trim();

  if (!clean) return "";

  if (clean.startsWith("http://") || clean.startsWith("https://")) {
    return clean;
  }

  return `https://${clean}`;
}

/** "Last sync" date of the research metrics. */
function formatSyncTime(value: string) {
  if (!value) return "Not synced yet";

  try {
    return new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }).format(new Date(value));
  } catch {
    return "Not synced yet";
  }
}

/** Cover picture used when the member has none. */
const DEFAULT_COVER = "/images/default-cover.svg";

/** Draws the page from the props it gets from ProfileClient. */
export default function ProfileUI({
  loading,
  saving,
  uploading,
  editMode,
  email,
  name,
  dept,
  skills,
  interests,
bio,
orcidId,
googleScholarUrl,
researchGateUrl,
personalWebsiteUrl,
externalPublicationCount,
externalCitationCount,
externalHIndex,
externalMetricsSyncedAt,
syncingMetrics,
orcidVerifiedAt = "",
orcidSignInAvailable = false,
handleVerifyOrcid,
userId,
tab,
setTab,
completion,
profilePicUrl,
  coverPhotoUrl,
  previewProfileUrl,
  previewCoverUrl,
  profilePicFile,
  coverPhotoFile,
  setEditMode,
  setName,
  setDept,
  setSkills,
  setInterests,
  setBio,
setOrcidId,
setGoogleScholarUrl,
setResearchGateUrl,
setPersonalWebsiteUrl,
handleSyncExternalMetrics,
handleProfilePicSelect,
  handleCoverPhotoSelect,
  handleUploadProfilePic,
  handleUploadCover,
  handleCancelCover,
  handleSave,
}: ProfileUIProps) {
  const profileFileInputRef = useRef<HTMLInputElement>(null);
  const coverFileInputRef = useRef<HTMLInputElement>(null);

  const syncNeedsVerification = orcidSignInAvailable && !orcidVerifiedAt;

  const initials = getInitials(name, email);
  /** Skills as a list. */
  const skillsList = useMemo(() => splitCommaItems(skills), [skills]);
  /** Interests as a list. */
  const interestsList = useMemo(() => splitCommaItems(interests), [interests]);

  const completionScore = completion.score;
  const missingHere = completion.missing.filter((item) => EDITABLE_HERE.has(item));
  const onlyPhotoMissing = completion.missing.length === 1 && completion.missing[0] === "Profile photo";
  const allEditableHere = completion.missing.length > 0 && completion.missing.length === missingHere.length;

  /** Runs on "Edit profile": opens the Research tab in edit mode. */
  const startEditing = () => {
    setEditMode(true);
    setTab("research");
  };

  /** Keeps the left column in view while the page scrolls (wide screens). */
  const stickyColumn = useCallback((node: HTMLDivElement | null) => {
    if (!node) return;
    const TOP = 76;
    const place = () => {
      const room = window.innerHeight - TOP - 16;
      node.style.top = node.offsetHeight > room ? `${window.innerHeight - node.offsetHeight - 16}px` : `${TOP}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(node);
    window.addEventListener("resize", place);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
    };
  }, []);

  const TABS: { id: ProfileTab; label: string }[] = [
    { id: "posts", label: "Posts" },
    { id: "research", label: "Research" },
  ];
  /** Left / Right arrow keys move between the Posts and Research tabs. */
  const moveBetweenTabs = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const index = TABS.findIndex((item) => item.id === tab);
    let next = -1;
    if (event.key === "ArrowRight") next = (index + 1) % TABS.length;
    else if (event.key === "ArrowLeft") next = (index - 1 + TABS.length) % TABS.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = TABS.length - 1;
    if (next < 0) return;
    event.preventDefault();
    setTab(TABS[next].id);
    document.getElementById(`profile-tab-${TABS[next].id}`)?.focus();
  };

  const displayCover = previewCoverUrl || coverPhotoUrl || DEFAULT_COVER;
  const displayProfile = previewProfileUrl || profilePicUrl;

 if (loading) {
  return <AppSkeleton activePage="profile" variant="profile" />;
}
  return (
    <main className="min-h-screen bg-background pb-24 lg:pb-12">
      <AppNav activePage="profile" />

      <div className="relative h-52 lg:h-60 overflow-hidden bg-ink group">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          key={displayCover}
          src={displayCover}
          alt=""
          onError={(event) => {
            event.currentTarget.style.visibility = "hidden";
          }}
          className="w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-ink/60 via-ink/15 to-transparent pointer-events-none" />

        <div className="absolute inset-x-0 top-3 sm:top-auto sm:bottom-14">
          <div className="mx-auto flex max-w-[1100px] flex-wrap items-center justify-end gap-2 px-4 lg:px-6">
            {previewCoverUrl && coverPhotoFile ? (
              <>
                <button
                  type="button"
                  onClick={handleCancelCover}
                  disabled={uploading}
                  className="flex items-center gap-2 px-4 py-2 bg-black/40 backdrop-blur-sm rounded-xl text-white text-sm font-semibold border border-white/20 shadow-lg hover:bg-black/55 transition-colors disabled:opacity-50"
                >
                  <X className="w-4 h-4" aria-hidden="true" /> Cancel
                </button>
                <button
                  type="button"
                  onClick={handleUploadCover}
                  disabled={uploading}
                  className="flex items-center gap-2 px-4 py-2 bg-primary text-white rounded-xl text-sm font-bold shadow-lg hover:bg-primary/90 transition-colors disabled:opacity-50"
                >
                  {uploading ? (
                    <div className="w-3 h-3 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" aria-hidden="true" />
                  )}
                  {uploading ? "Uploading…" : "Save Cover"}
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => coverFileInputRef.current?.click()}
                className="flex items-center gap-2 px-4 py-2 bg-black/40 backdrop-blur-sm rounded-xl text-white text-sm font-semibold border border-white/20 shadow-lg hover:bg-black/55 transition-colors"
              >
                <Camera className="w-4 h-4" aria-hidden="true" /> Change Cover
              </button>
            )}
            <input
              ref={coverFileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                handleCoverPhotoSelect(event);
                event.target.value = "";
              }}
            />
          </div>
        </div>
      </div>

      <div className="max-w-[1100px] mx-auto px-4 lg:px-6">
        <div className="bg-card rounded-2xl border border-border shadow-md -mt-10 relative z-10 p-5 lg:p-6 mb-5">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="flex items-start gap-4 lg:gap-5">
              <div className="-mt-20 flex-shrink-0 relative group">
                <div
                  className="w-24 h-24 lg:w-28 lg:h-28 rounded-2xl border-[5px] border-white shadow-lg overflow-hidden flex items-center justify-center text-white text-2xl font-extrabold"
                  style={{ backgroundColor: "#1d3fa8" }}
                >
                  {displayProfile ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={displayProfile}
                      alt={name || "Profile"}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    initials
                  )}
                </div>

                <button
                  onClick={() => profileFileInputRef.current?.click()}
                  className="absolute bottom-1 right-1 w-8 h-8 rounded-full bg-primary text-white border-2 border-white shadow-md flex items-center justify-center hover:bg-primary/90 transition-colors"
                  aria-label="Change profile photo"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
                <input
                  ref={profileFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleProfilePicSelect}
                />
              </div>

              <div className="pt-2 min-w-0">
                {editMode ? (
                  <input
                    type="text"
                    aria-label="Full name"
                    autoComplete="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your full name"
                    className="text-xl font-extrabold text-foreground bg-muted rounded-xl px-3 py-1.5 border border-border focus:border-primary focus:bg-white focus:outline-none transition-all w-full max-w-[320px]"
                  />
                ) : (
                  <h1 className="text-xl font-extrabold text-foreground break-words">
                    {name || "Unnamed researcher"}
                  </h1>
                )}

                <p className="text-sm font-semibold text-primary mt-0.5">
                  {dept || "Add your department"}
                </p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2">
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Mail className="w-3 h-3 flex-shrink-0" />
                    <span className="break-all">{email}</span>
                  </span>
                  {dept && !editMode && (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <BookOpen className="w-3 h-3 flex-shrink-0" />
                      {dept}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1 flex-shrink-0">
              {editMode ? (
                <>
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary/90 transition-colors disabled:opacity-50"
                  >
                    {saving ? (
                      <div className="w-3 h-3 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                    {saving ? "Saving…" : "Save Changes"}
                  </button>
                  <button
                    onClick={() => setEditMode(false)}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border text-sm font-semibold hover:bg-muted transition-colors"
                  >
                    <X className="w-4 h-4" /> Cancel
                  </button>
                </>
              ) : (
                <>
                  <button
                    onClick={startEditing}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary text-white text-sm font-bold hover:bg-primary/90 transition-colors"
                  >
                    <Edit3 className="w-4 h-4" /> Edit Profile
                  </button>
                  <Link
                    href="/settings"
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border text-sm font-semibold text-foreground hover:bg-muted transition-colors"
                  >
                    <Settings className="w-4 h-4" aria-hidden="true" /> Settings
                  </Link>
                </>
              )}
            </div>
          </div>

          {previewProfileUrl && profilePicFile && (
            <div className="mt-4 p-3 rounded-xl bg-accent border border-primary/20 flex items-center gap-3 flex-wrap">
              <ImageIcon className="w-4 h-4 text-primary flex-shrink-0" />
              <span className="text-sm text-foreground flex-1 min-w-0 truncate">
                New profile photo selected:{" "}
                <span className="font-semibold">{profilePicFile.name}</span>
              </span>
              <button
                onClick={handleUploadProfilePic}
                disabled={uploading}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-primary text-white text-xs font-bold hover:bg-primary/90 transition-colors disabled:opacity-50"
              >
                {uploading ? (
                  <div className="w-3 h-3 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                ) : (
                  <Upload className="w-3 h-3" />
                )}
                {uploading ? "Uploading…" : "Upload Photo"}
              </button>
            </div>
          )}

          {completionScore < 100 && (
            <div className="mt-5 pt-4 border-t border-border">
              <div className="flex items-center justify-between mb-1.5">
                <span id="profile-completeness-label" className="text-[11px] font-bold text-muted-foreground uppercase tracking-widest">
                  Profile Completeness
                </span>
                <span className="text-xs font-extrabold text-primary">
                  {completionScore}%
                </span>
              </div>
              <div
                role="progressbar"
                aria-labelledby="profile-completeness-label"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={completionScore}
                className="w-full h-2 bg-muted rounded-full overflow-hidden"
              >
                <div
                  className="h-full rounded-full transition-all duration-700"
                  style={{
                    width: `${completionScore}%`,
                    background: "#1d3fa8",
                  }}
                />
              </div>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <p className="text-[13px] text-muted-foreground">
                  Still missing: {completion.missing.slice(0, 4).join(", ")}
                  {completion.missing.length > 4 ? ` and ${completion.missing.length - 4} more` : ""}.
                </p>
                {onlyPhotoMissing ? (
                  <button
                    type="button"
                    onClick={() => profileFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-primary/90"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" /> Add a profile photo
                  </button>
                ) : allEditableHere ? (
                  !editMode && (
                    <button
                      type="button"
                      onClick={startEditing}
                      className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-primary/90"
                    >
                      <UserRoundPen className="h-3.5 w-3.5" aria-hidden="true" /> Complete profile
                    </button>
                  )
                ) : (
                  <Link
                    href="/onboarding?next=/profile"
                    className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-1.5 text-xs font-bold text-white transition-colors hover:bg-primary/90"
                  >
                    <UserRoundPen className="h-3.5 w-3.5" aria-hidden="true" /> Complete profile
                  </Link>
                )}
              </div>
            </div>
          )}

          {/* Tabs: Posts / Research */}
          <div
            role="tablist"
            aria-label="Profile sections"
            onKeyDown={moveBetweenTabs}
            className="-mx-5 -mb-5 mt-5 flex gap-1 border-t border-border px-3 lg:-mx-6 lg:-mb-6 lg:px-4"
          >
            {TABS.map((item) => {
              const selected = tab === item.id;
              return (
                <button
                  key={item.id}
                  id={`profile-tab-${item.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`profile-panel-${item.id}`}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setTab(item.id)}
                  className={`relative px-4 py-3.5 text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 ${
                    selected ? "text-primary" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {item.label}
                  <span
                    aria-hidden="true"
                    className={`absolute inset-x-2 bottom-0 h-[3px] rounded-t-full ${selected ? "bg-primary" : "bg-transparent"}`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-5">
          <div ref={stickyColumn} className="space-y-4 lg:sticky lg:top-[76px] lg:self-start">
            <div className="bg-card rounded-2xl border border-border shadow-sm p-5">
              {/* Academic information */}
              <h2 className="text-sm font-bold text-foreground mb-4 flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-primary" /> Academic
                Information
              </h2>
              <dl className="space-y-3">
                <div>
                  <dt className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide mb-0.5">
                    Department
                  </dt>
                  {editMode ? (
                    <input
                      type="text"
                      aria-label="Department"
                      value={dept}
                      onChange={(e) => setDept(e.target.value)}
                      placeholder="e.g. Computer Science & Engineering"
                      className="w-full text-sm px-3 py-2 bg-muted rounded-xl border border-border focus:border-primary focus:bg-white focus:outline-none transition-all"
                    />
                  ) : (
                    <dd className="text-sm text-foreground font-semibold">
                      {dept || (
                        <span className="text-muted-foreground italic font-normal">
                          Not set
                        </span>
                      )}
                    </dd>
                  )}
                </div>
                <div>
                  <dt className="text-[11px] font-bold text-muted-foreground uppercase tracking-wide mb-0.5">
                    Email
                  </dt>
                  <dd className="text-sm text-foreground font-semibold break-all">
                    {email}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="bg-card rounded-2xl border border-border shadow-sm p-5">
              {/* Skills & expertise */}
              <h2 className="text-sm font-bold text-foreground mb-4 flex items-center gap-2">
                <Zap className="w-4 h-4 text-primary" /> Skills & Expertise
              </h2>
              {editMode ? (
                <>
                  <textarea
                    aria-label="Skills"
                    aria-describedby="profile-skills-hint"
                    value={skills}
                    onChange={(e) => setSkills(e.target.value)}
                    placeholder="Python, TensorFlow, PyTorch, SQL, …"
                    rows={3}
                    className="w-full text-sm px-3 py-2 bg-muted rounded-xl border border-border focus:border-primary focus:bg-white focus:outline-none resize-none transition-all"
                  />
                  <p id="profile-skills-hint" className="text-[11px] text-muted-foreground mt-1.5">
                    Separate skills with commas
                  </p>
                </>
              ) : skillsList.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {skillsList.map((s) => (
                    <span
                      key={s}
                      className="px-3 py-1.5 bg-indigo-50 text-indigo-700 text-xs font-semibold rounded-full border border-indigo-100 hover:bg-indigo-100 transition-colors cursor-default"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground italic">
                  No skills added yet. Click Edit Profile to add some.
                </p>
              )}
            </div>

            <div className="bg-card rounded-2xl border border-border shadow-sm p-5">
              {/* Research interests */}
              <h2 className="text-sm font-bold text-foreground mb-4 flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary" /> Research
                Interests
              </h2>
              {editMode ? (
                <>
                  <textarea
                    aria-label="Research interests"
                    aria-describedby="profile-interests-hint"
                    value={interests}
                    onChange={(e) => setInterests(e.target.value)}
                    placeholder="NLP, Machine Learning, IoT Security, …"
                    rows={3}
                    className="w-full text-sm px-3 py-2 bg-muted rounded-xl border border-border focus:border-primary focus:bg-white focus:outline-none resize-none transition-all"
                  />
                  <p id="profile-interests-hint" className="text-[11px] text-muted-foreground mt-1.5">
                    Separate interests with commas
                  </p>
                </>
              ) : interestsList.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {interestsList.map((i) => (
                    <span
                      key={i}
                      className="px-3 py-1.5 bg-blue-50 text-blue-700 text-xs font-semibold rounded-full border border-blue-100 hover:bg-blue-100 transition-colors cursor-default"
                    >
                      {i}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground italic">
                  No interests added yet.
                </p>
              )}
            </div>

            <div className="bg-card rounded-2xl border border-border shadow-sm p-5">
              {/* Contact */}
              <h2 className="text-sm font-bold text-foreground mb-4 flex items-center gap-2">
                <Mail className="w-4 h-4 text-primary" /> Contact
              </h2>
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-muted flex items-center justify-center flex-shrink-0">
                  <Mail className="w-4 h-4 text-muted-foreground" />
                </div>
                <span className="text-sm text-foreground font-medium break-all">
                  {email}
                </span>
              </div>
            </div>
          </div>

          <div className="min-w-0">
          <div
            id="profile-panel-posts"
            role="tabpanel"
            aria-labelledby="profile-tab-posts"
            hidden={tab !== "posts"}
          >
            {userId && <ProfilePosts userId={userId} fullName={name} profilePicUrl={profilePicUrl} />}
          </div>
          <div
            id="profile-panel-research"
            role="tabpanel"
            aria-labelledby="profile-tab-research"
            hidden={tab !== "research"}
            className="space-y-4"
          >
            <div className="bg-card rounded-2xl border border-border shadow-sm p-5">
              <div className="flex items-center justify-between mb-3">
                {/* About / Bio */}
                <h2 className="text-sm font-bold text-foreground">
                  About / Bio
                </h2>
                {!editMode && (
                  <button
                    onClick={() => setEditMode(true)}
                    className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1 transition-colors"
                  >
                    <Edit3 className="w-3 h-3" /> Edit
                  </button>
                )}
              </div>
              {editMode ? (
                <textarea
                  aria-label="Bio"
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Write a short bio about your research focus, current work, and what you're passionate about…"
                  rows={6}
                  className="w-full text-sm px-4 py-3 bg-muted rounded-xl border border-border focus:border-primary focus:bg-white focus:outline-none resize-none transition-all leading-relaxed"
                />
              ) : bio ? (
                <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-wrap">
                  {bio}
                </p>
              ) : (
                <p className="text-sm text-muted-foreground italic">
                  No bio added yet. Tell other researchers about your work.
                </p>
              )}
            </div>

<div className="bg-card rounded-2xl border border-border shadow-sm p-5">
  <div className="flex items-center justify-between gap-3 mb-4">
  {/* Research metrics (OpenAlex via ORCID): publications, citations, h-index */}
  <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
    <BarChart2 className="w-4 h-4 text-primary" /> Research Metrics
  </h2>

  <div className="flex flex-wrap items-center justify-end gap-2">
    {orcidId && (
      <a
        href={`https://orcid.org/${orcidId}`}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-[11px] font-bold text-muted-foreground hover:border-primary/30 hover:text-primary"
      >
        ORCID
        <ExternalLink className="h-3 w-3" />
      </a>
    )}

    {orcidVerifiedAt ? (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800">
        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
        Verified
      </span>
    ) : orcidSignInAvailable && handleVerifyOrcid ? (
      <button
        type="button"
        onClick={handleVerifyOrcid}
        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
      >
        <ShieldCheck className="h-3 w-3" aria-hidden="true" />
        Verify with ORCID
      </button>
    ) : null}

    <button
      type="button"
      onClick={handleSyncExternalMetrics}
      disabled={syncingMetrics || !orcidId || syncNeedsVerification}
      title={syncNeedsVerification ? "Verify your ORCID iD first" : undefined}
      className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1 text-[11px] font-bold text-white transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <RefreshCcw
        className={`h-3 w-3 ${syncingMetrics ? "animate-spin" : ""}`}
      />
      {syncingMetrics ? "Syncing" : "Sync"}
    </button>
  </div>
</div>

  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
    {[
      {
        label: "Publications",
        value: externalPublicationCount,
        cls: "text-violet-600 bg-violet-50",
        icon: FileText,
      },
      {
        label: "Collaborations",
        value: "—",
        cls: "text-blue-600 bg-blue-50",
        icon: Users,
      },
      {
        label: "Citations",
        value: externalCitationCount,
        cls: "text-amber-600 bg-amber-50",
        icon: Award,
      },
      {
        label: "Projects",
        value: "—",
        cls: "text-emerald-600 bg-emerald-50",
        icon: GitBranch,
      },
      {
        label: "Saved Posts",
        value: "—",
        cls: "text-rose-600 bg-rose-50",
        icon: Bookmark,
      },
      {
        label: "h-index",
        value: externalHIndex,
        cls: "text-slate-600 bg-slate-100",
        icon: BarChart2,
      },
    ].map(({ label, value, cls, icon: Icon }) => (
      <div
        key={label}
        className="bg-muted/40 rounded-2xl p-4 text-center border border-border hover:border-primary/20 transition-colors"
      >
        <div
          className={`w-10 h-10 rounded-xl ${cls} flex items-center justify-center mx-auto mb-2.5`}
        >
          <Icon className="w-5 h-5" />
        </div>

        <p className="text-2xl font-extrabold text-foreground leading-none">
          {typeof value === "number" ? value : value}
        </p>

        <p className="text-xs text-muted-foreground mt-1 font-medium">
          {label}
        </p>
      </div>
    ))}
  </div>

  <p className="text-[11px] text-muted-foreground mt-3 italic">
    Publications, citations and h-index come from OpenAlex for the ORCID iD
    above{orcidVerifiedAt ? ", which you verified with ORCID" : ""}. Last sync:{" "}
    {formatSyncTime(externalMetricsSyncedAt)}.
    {syncNeedsVerification && " Verify your ORCID iD to sync them."}
  </p>
</div>




<div className="bg-card rounded-2xl border border-border shadow-sm p-5">
  <div className="flex items-center justify-between mb-4">
    {/* External research profiles (ORCID, Google Scholar, ResearchGate, website) */}
    <h2 className="text-sm font-bold text-foreground flex items-center gap-2">
      <Globe className="w-4 h-4 text-primary" /> External Research Profiles
    </h2>

    {!editMode && (
      <button
        onClick={() => setEditMode(true)}
        className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1 transition-colors"
      >
        <Edit3 className="w-3 h-3" /> Edit
      </button>
    )}
  </div>

  {editMode ? (
    <div className="space-y-3">
      <div>
        <label htmlFor="profile-orcid" className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wide mb-1.5">
          ORCID iD
        </label>
        <input
          id="profile-orcid"
          type="text"
          aria-describedby="profile-orcid-hint"
          value={orcidId}
          onChange={(e) => setOrcidId(e.target.value)}
          placeholder="0000-0002-1825-0097"
          className="w-full text-sm px-3 py-2 bg-muted rounded-xl border border-border focus:border-primary focus:bg-white focus:outline-none transition-all"
        />
        <p id="profile-orcid-hint" className="mt-1 text-[11px] text-muted-foreground">
          Enter only your ORCID iD or full ORCID URL.
          {orcidVerifiedAt && " Changing it removes the verification."}
        </p>
      </div>

      <div>
        <label htmlFor="profile-google-scholar" className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wide mb-1.5">
          Google Scholar Profile URL
        </label>
        <input
          id="profile-google-scholar"
          type="url"
          value={googleScholarUrl}
          onChange={(e) => setGoogleScholarUrl(e.target.value)}
          placeholder="https://scholar.google.com/citations?user=..."
          className="w-full text-sm px-3 py-2 bg-muted rounded-xl border border-border focus:border-primary focus:bg-white focus:outline-none transition-all"
        />
      </div>

      <div>
        <label htmlFor="profile-researchgate" className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wide mb-1.5">
          ResearchGate Profile URL
        </label>
        <input
          id="profile-researchgate"
          type="url"
          value={researchGateUrl}
          onChange={(e) => setResearchGateUrl(e.target.value)}
          placeholder="https://www.researchgate.net/profile/..."
          className="w-full text-sm px-3 py-2 bg-muted rounded-xl border border-border focus:border-primary focus:bg-white focus:outline-none transition-all"
        />
      </div>

      <div>
        <label htmlFor="profile-website" className="block text-[11px] font-bold text-muted-foreground uppercase tracking-wide mb-1.5">
          Personal Website / Portfolio
        </label>
        <input
          id="profile-website"
          type="url"
          value={personalWebsiteUrl}
          onChange={(e) => setPersonalWebsiteUrl(e.target.value)}
          placeholder="https://your-website.com"
          className="w-full text-sm px-3 py-2 bg-muted rounded-xl border border-border focus:border-primary focus:bg-white focus:outline-none transition-all"
        />
      </div>
    </div>
  ) : (
    <div className="space-y-2">
      {[
        {
          label: "ORCID",
          value: orcidId,
          href: orcidId ? `https://orcid.org/${orcidId}` : "",
        },
        {
          label: "Google Scholar",
          value: googleScholarUrl,
          href: normalizeUrl(googleScholarUrl),
        },
        {
          label: "ResearchGate",
          value: researchGateUrl,
          href: normalizeUrl(researchGateUrl),
        },
        {
          label: "Website",
          value: personalWebsiteUrl,
          href: normalizeUrl(personalWebsiteUrl),
        },
      ]
        .filter((item) => item.value)
        .map((item) => (
          <a
            key={item.label}
            href={item.href}
            target="_blank"
            rel="noreferrer"
            className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/30 px-4 py-3 text-sm font-semibold text-foreground transition-colors hover:border-primary/30 hover:bg-accent hover:text-primary"
          >
            <span className="flex items-center gap-2 min-w-0">
              <Link2 className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
              <span className="truncate">{item.label}</span>
            </span>
            <ExternalLink className="h-3.5 w-3.5 flex-shrink-0" />
          </a>
        ))}

      {!orcidId &&
        !googleScholarUrl &&
        !researchGateUrl &&
        !personalWebsiteUrl && (
          <p className="text-sm text-muted-foreground italic">
            No external research profiles added yet.
          </p>
        )}
    </div>
  )}
</div>










            <div
              className="rounded-2xl border border-indigo-100 p-5"
              style={{
                background: "#eff3fc",
              }}
            >
              <div className="flex items-center justify-between mb-3">
                {/* Mentorship */}
                <h2 className="text-sm font-bold text-indigo-900 flex items-center gap-2">
                  <Star className="w-4 h-4 text-indigo-600" /> Mentorship
                </h2>
              </div>
              <p className="text-sm text-indigo-700 mb-4 leading-relaxed">
                Connect with senior researchers for thesis guidance, paper
                writing, or career advice — or become a mentor yourself.
              </p>
              <a
                href="/mentorship"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700 transition-colors"
              >
                <Star className="w-4 h-4" /> Find Mentors
              </a>
            </div>

          </div>
          </div>
        </div>
      </div>
    </main>
  );
}
