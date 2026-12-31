// Customer photos (UGC): review states. Client-safe (the Customer photos
// page's tabs use it); storage lives in app/ugc.server.ts.
export const UGC_STATUSES = ["pending", "approved", "rejected"] as const;
export type UgcStatus = (typeof UGC_STATUSES)[number];

export function normalizeStatus(value: unknown): UgcStatus {
  return UGC_STATUSES.find((status) => status === value) ?? "pending";
}
