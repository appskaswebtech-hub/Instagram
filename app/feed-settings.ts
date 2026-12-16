/**
 * Feed settings that are the same on both devices (shared by the server and
 * the feed builder). Columns/rows already have a desktop and a mobile field
 * each; every other look setting can differ between mobile and desktop.
 */
export const DEVICE_SHARED_KEYS = [
  "name",
  "status",
  "colsDesktop",
  "rowsDesktop",
  "colsMobile",
  "rowsMobile",
  "storiesColsDesktop",
  "storiesColsMobile",
] as const;
