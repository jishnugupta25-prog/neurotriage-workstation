export type Portal = "patient" | "staff";

/** Only patient accounts may acquire scans or run triage. */
export function canAcquireScans(portal: Portal): boolean {
  return portal === "patient";
}

/** Mirrors the database rule that stamps each report: one fixed ID per patient account. */
export function patientCode(userId: string): string {
  return `NT-PT-${userId.replace(/-/g, "").slice(0, 10).toUpperCase()}`;
}
