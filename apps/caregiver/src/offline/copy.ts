/** The words of the draft, offline and sync states. One place, so every screen says the same thing. */
export const DRAFT_BADGE = "Draft, not saved to the record";
export const DRAFT_RESTORED = "We restored what you were writing. It is not saved to the record until you tap Save.";
export const SAVED_ON_PHONE = "Saved on this phone, will sync";
export const WAITING_FOR_CONNECTION = "Saved on this phone. Waiting for a connection, will sync by itself.";
export const SYNC_NOW = "Sync now";
export const COPY_TEXT = "Copy or share text";
export const TRY_AGAIN = "Try again";
export const REMOVE_FROM_PHONE = "Remove from this phone";
export const ADD_FOLLOW_UP = "Add a follow-up";
export const FOLLOW_UP_TO = "Follow-up to your note of";
export const FINAL_HINT = "A saved entry can't be edited or deleted. To add to it, write a follow-up.";

export function pendingBanner(count: number): string {
  return count === 1
    ? "1 entry is saved on this phone and will sync when you are online."
    : `${count} entries are saved on this phone and will sync when you are online.`;
}

export function failedBanner(count: number): string {
  return count === 1
    ? "1 entry could not be added to the record. Your text is kept below."
    : `${count} entries could not be added to the record. Your text is kept below.`;
}

export const OFFLINE_LIST_NOTICE =
  "You are offline. You can still write: your entry is saved on this phone and syncs by itself when you are back online.";
