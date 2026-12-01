export const queryKeys = {
  me: ["me"] as const,
  home: ["home"] as const,
  verificationStatus: ["verification-status"] as const,
  identity: ["identity-verification"] as const,
  formOptions: ["form-options"] as const,
  /** The caregiver's own uploads and the licence asked for per role (`GET /caregiver/documents`). */
  myDocuments: ["my-documents"] as const,
  bookings: (filter: string) => ["bookings", filter] as const,
  allBookings: ["bookings"] as const,
  booking: (id: string) => ["booking", id] as const,
  chat: (bookingId: string) => ["chat", bookingId] as const,
  /** The Chats tab list (`GET /caregiver/chats`). */
  chats: ["chats"] as const,
  notifications: ["notifications"] as const,
  wallet: ["wallet"] as const,
  walletTransactions: (month: string) => ["wallet-transactions", month] as const,
  bankAccount: ["bank-account"] as const,
  banks: ["banks"] as const,
  caregiverProfile: ["caregiver-profile"] as const,
  notes: (bookingId: string) => ["notes", bookingId] as const,
  /** The caregiver's own documentation of one visit (private to them and the admin console). */
  visitDocumentation: (bookingId: string) => ["visit-documentation", bookingId] as const,
  /** The caregiver's own voice notes of one visit (every status). */
  voiceNotes: (bookingId: string) => ["voice-notes", bookingId] as const,
  voiceNote: (noteId: string) => ["voice-note", noteId] as const,
  clientProfile: (bookingId: string) => ["client-profile", bookingId] as const,
  /** May this caregiver review FallGuard results, and a client's newest result with its reviews. Health data: memory only. */
  fallguardClinician: ["fallguard-clinician"] as const,
  fallguardResult: (patientId: string) => ["fallguard-result", patientId] as const,
  vitals: (patientId: string) => ["vitals", patientId] as const,
  /** Every reading on record, not just the last 30 days; under the `vitals` prefix so a new reading refreshes it too. */
  vitalsAll: (patientId: string) => ["vitals", patientId, "all"] as const,
  carePlans: (status: string, q: string) => ["care-plans", status, q] as const,
  allCarePlans: ["care-plans"] as const,
  carePlan: (planId: string) => ["care-plan", planId] as const,
  visitCarePlan: (bookingId: string) => ["visit-care-plan", bookingId] as const,
  allVisitCarePlans: ["visit-care-plan"] as const,
  /** `date` is `"today"` for the default day (the backend's Lagos date), else `YYYY-MM-DD`. */
  carePlanTasks: (planId: string, date: string) => ["care-plan-tasks", planId, date] as const,
  allCarePlanTasks: (planId: string) => ["care-plan-tasks", planId] as const,
  allCarePlanNotes: (planId: string) => ["care-plan-notes", planId] as const,
  carePlanNotes: (planId: string, category: string) => ["care-plan-notes", planId, category] as const,
  carePlanProgress: (planId: string) => ["care-plan-progress", planId] as const,
  carePlanCandidates: ["care-plan-candidates"] as const,
  carePlanTemplates: ["care-plan-templates"] as const,
  carePlanTemplate: (templateId: string) => ["care-plan-template", templateId] as const,
};
