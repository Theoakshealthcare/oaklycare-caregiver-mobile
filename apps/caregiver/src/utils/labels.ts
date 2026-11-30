/** Human wording for backend enums, shared so every screen says the same thing (DP1-15). */

const BOOKING_STATUS: Record<string, string> = {
  pending: "Waiting for a caregiver",
  accepted: "Accepted",
  en_route: "On the way",
  in_progress: "In progress",
  completed: "Completed",
  cancelled: "Cancelled",
  declined: "Declined",
};

export function bookingStatusLabel(status: string): string {
  return BOOKING_STATUS[status] ?? status.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
}

/** What each provider role's visit is called (the catalogue's names; "nutritionist" covers dietitians too). */
const SERVICE_NAMES: Record<string, string> = {
  nurse: "Nurse visit",
  doctor: "Doctor visit",
  physiotherapist: "Physiotherapy visit",
  caregiver: "Caregiver visit",
  nutritionist: "Nutritionist / Dietitian visit",
};

/** "nurse" -> "Nurse visit": the same name Home uses for the visit. */
export function serviceName(serviceType: string): string {
  if (SERVICE_NAMES[serviceType]) return SERVICE_NAMES[serviceType];
  const name = serviceType.replace(/_/g, " ").trim();
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} visit`;
}
