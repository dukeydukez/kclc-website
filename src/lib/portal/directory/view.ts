// Pure directory rules: who appears, in what order, and which contact fields
// a card may show. Contact values come only from portal.directory_contacts
// (portal.profile_contact per person); the flag check below is a second lock,
// so a card never shows a field its owner didn't opt into.
import { formatBirthday, isValidMonthDay, safeName } from "../birthdays/dates";

export type MinistryRole = "lead" | "team";

export type DirectoryProfile = {
  id: string;
  fullName: string;
  roleTitle: string | null;
  showEmail: boolean;
  showPhone: boolean;
  /** From portal.directory_contacts only. */
  email?: string | null;
  phone?: string | null;
  /** A signed picture link from the loader, or null for initials. */
  avatarUrl?: string | null;
  /** The shared birthday, month and day. */
  birthdayMonth?: number | null;
  birthdayDay?: number | null;
  preferredName?: string | null;
  /** From portal.birth_years() only, which returns rows for super admins alone. */
  birthYear?: number | null;
};

export type DirectoryMembership = { ministryId: string; ministryName: string; role: MinistryRole };
export type ProfileMembership = DirectoryMembership & { profileId: string };

export type DirectoryCard = {
  id: string;
  name: string;
  roleTitle: string;
  ministries: { id: string; name: string; role: MinistryRole }[];
  email?: string;
  phone?: string;
  avatarUrl: string | null;
  /** "March 4", or null when none was shared. */
  birthday: string | null;
  /** Leads the card, with the full name underneath. Null when blank or the same as the full name. */
  preferredName: string | null;
  /** Super admins only; null for everyone else and without a birthday. */
  birthYear: number | null;
  canContact: true;
};

export type DirectoryFilter = { ministryId?: string; query?: string };

const collator = new Intl.Collator("en-CA", { sensitivity: "base" });

const ROLE_ORDER: Record<MinistryRole, number> = { lead: 0, team: 1 };

/** Lowercase, accents stripped, trimmed: "  Chloé " -> "chloe". */
const fold = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

const shown = (flag: boolean, value: string | null | undefined): string | undefined => {
  const v = value?.trim();
  return flag && v ? v : undefined;
};

/** "March 4" for a real shared day, else null. */
function birthdayOf(profile: DirectoryProfile): string | null {
  const { birthdayMonth: m, birthdayDay: d } = profile;
  return m != null && d != null && isValidMonthDay(m, d) ? formatBirthday(m, d) : null;
}

/** The preferred name on one line, or null when blank or the same as the full name. */
function preferredOf(profile: DirectoryProfile): string | null {
  const p = profile.preferredName ? safeName(profile.preferredName) : "";
  return p && p !== safeName(profile.fullName) ? p : null;
}

/** One person's card. Email and phone appear only when their own flag is on. */
export function directoryCard(profile: DirectoryProfile, memberships: readonly DirectoryMembership[]): DirectoryCard {
  const ministries = [...memberships]
    .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || collator.compare(a.ministryName, b.ministryName))
    .map((m) => ({ id: m.ministryId, name: m.ministryName, role: m.role }));
  const email = shown(profile.showEmail, profile.email);
  const phone = shown(profile.showPhone, profile.phone);
  const birthday = birthdayOf(profile);
  return {
    id: profile.id,
    name: profile.fullName,
    roleTitle: profile.roleTitle?.trim() ?? "",
    ministries,
    ...(email ? { email } : {}),
    ...(phone ? { phone } : {}),
    avatarUrl: profile.avatarUrl ?? null,
    birthday,
    preferredName: preferredOf(profile),
    birthYear: birthday ? (profile.birthYear ?? null) : null,
    canContact: true,
  };
}

/** Every card, sorted by name. Callers pass approved people only. */
export function directoryCards(
  profiles: readonly DirectoryProfile[],
  memberships: readonly ProfileMembership[],
): DirectoryCard[] {
  return [...profiles]
    .sort((a, b) => collator.compare(a.fullName, b.fullName))
    .map((p) => directoryCard(p, memberships.filter((m) => m.profileId === p.id)));
}

/** Ministry filter plus a name search (full or preferred) that ignores case and accents. */
export function filterCards(cards: readonly DirectoryCard[], filter: DirectoryFilter): DirectoryCard[] {
  const query = fold(filter.query ?? "");
  return cards.filter(
    (c) =>
      (!filter.ministryId || c.ministries.some((m) => m.id === filter.ministryId)) &&
      (!query || fold(c.name).includes(query) || (c.preferredName !== null && fold(c.preferredName).includes(query))),
  );
}

/** "Lead" / "Team" for display. */
export const ROLE_LABEL: Record<MinistryRole, string> = { lead: "Lead", team: "Team" };
