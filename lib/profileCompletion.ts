/*
 * 3 Dec 2026: one measure of how complete a profile is, for the profile
 * page's bar, the reminder on the Feed and the score saved by the profile
 * setup form (before, the profile page and the setup form counted different
 * fields, so the same profile showed 57% in one place and 50% in another).
 */

export type CompletionFields = {
  full_name?: string | null;
  department?: string | null;
  user_role?: string | null;
  academic_level?: string | null;
  skills?: string | null;
  interests?: string | null;
  bio?: string | null;
  research_area?: string | null;
  expertise?: string | null;
  profile_pic_url?: string | null;
  batch?: string | null;
  session?: string | null;
  graduation_year?: string | number | null;
  current_position?: string | null;
  company_or_institution?: string | null;
};

/** Every column the measure reads (for a select). */
export const COMPLETION_COLUMNS =
  "full_name, department, user_role, academic_level, skills, interests, bio, research_area, expertise, profile_pic_url, batch, session, graduation_year, current_position, company_or_institution";

const filled = (value: string | number | null | undefined) =>
  value !== null && value !== undefined && String(value).trim().length > 0;

/**
 * The share of the profile that is filled in (0-100) and what is still
 * missing, in plain words ("Bio", "Profile photo"). Students are also asked
 * for batch and session, alumni for graduation year, position and
 * institution, faculty for their institution.
 */
export function profileCompletion(profile: CompletionFields | null | undefined): {
  score: number;
  missing: string[];
} {
  const p = profile ?? {};
  const checks: [string, boolean][] = [
    ["Full name", filled(p.full_name)],
    ["Department", filled(p.department)],
    ["Role", filled(p.user_role)],
    ["Academic level", filled(p.academic_level)],
    ["Skills", filled(p.skills)],
    ["Research interests", filled(p.interests)],
    ["Bio", filled(p.bio)],
    ["Research area", filled(p.research_area)],
    ["Expertise", filled(p.expertise)],
    ["Profile photo", filled(p.profile_pic_url)],
  ];

  if (p.user_role === "student") {
    checks.push(["Batch", filled(p.batch)], ["Session", filled(p.session)]);
  }
  if (p.user_role === "alumni") {
    checks.push(
      ["Graduation year", filled(p.graduation_year)],
      ["Current position", filled(p.current_position)],
      ["Company or institution", filled(p.company_or_institution)],
    );
  }
  if (p.user_role === "faculty") {
    checks.push(["Institution", filled(p.company_or_institution)]);
  }

  const done = checks.filter(([, ok]) => ok).length;
  return {
    score: Math.round((done / checks.length) * 100),
    missing: checks.filter(([, ok]) => !ok).map(([name]) => name),
  };
}
