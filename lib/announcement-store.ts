import { DEFAULT_ANNOUNCEMENTS, StreamAnnouncement } from "@/lib/announcement-format";
import { isClassArchived, isClassDeleted } from "@/lib/shared-classes";

let serverAnnouncements: StreamAnnouncement[] = [...DEFAULT_ANNOUNCEMENTS];

export function getServerAnnouncements(): StreamAnnouncement[] {
  return serverAnnouncements;
}

export function setServerAnnouncements(next: StreamAnnouncement[]): void {
  serverAnnouncements = next;
}

export function getVisibleServerAnnouncements(subjectTag?: string | null): StreamAnnouncement[] {
  let list = serverAnnouncements.filter((a) => {
    if (!a.subjectTag) return true;
    return !isClassArchived(a.subjectTag) && !isClassDeleted(a.subjectTag);
  });

  if (subjectTag && subjectTag !== "all") {
    list = list.filter((a) => !a.subjectTag || a.subjectTag === subjectTag);
  }

  list.sort((a, b) => (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0));
  return list;
}

export function purgeAnnouncementsByClass(identifiers: string[]): number {
  const cleanSet = new Set(
    identifiers.map((v) => String(v || "").toLowerCase().trim()).filter(Boolean)
  );
  if (cleanSet.size === 0) return 0;

  const before = serverAnnouncements.length;
  serverAnnouncements = serverAnnouncements.filter((a) => {
    const tag = (a.subjectTag || "").toLowerCase().trim();
    if (!tag) return true;
    return !cleanSet.has(tag);
  });
  return before - serverAnnouncements.length;
}
