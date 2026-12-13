export type Portal = "patient" | "staff";

/** Only patient accounts may acquire scans or run triage. */
export function canAcquireScans(portal: Portal): boolean {
  return portal === "patient";
}
