import { SETTINGS_OWNER_CIVIL_IDS } from "./settings-access";

// Managing users — creating accounts and assigning roles / permissions — is
// limited to the two permanent owners (Riyad and Salim), by civil id (login id).
// No one else, admins and the CEO included, can create users or change roles.
// Single source of truth: the same two owner civil ids used for Settings.
export function canManageEmployees(civilId: string): boolean {
  return SETTINGS_OWNER_CIVIL_IDS.includes(civilId);
}
