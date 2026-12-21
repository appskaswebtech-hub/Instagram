/**
 * Feed settings that are the same on both devices (shared by the server and
 * the feed builder). Columns/rows already have a desktop and a mobile field
 * each. The heading text and its on/off switches are content, so a title
 * typed in either view shows on both; its size, colour, weight and alignment
 * (and every other look setting) can differ between mobile and desktop.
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
  "title",
  "showTitle",
  "subtitle",
  "showSubtitle",
] as const;

type HeadingFields = {
  title?: string | null;
  showTitle?: boolean | null;
  subtitle?: string | null;
  showSubtitle?: boolean | null;
};

/**
 * The shared heading for feeds saved while the title was still per device:
 * whichever device has text wins (desktop first), and a title/subtitle shown
 * on either device is shown on both, so no feed loses a heading it showed.
 */
export function mergeSharedHeading(desktop: HeadingFields, mobile: HeadingFields | null | undefined) {
  const m = mobile ?? {};
  return {
    title: desktop.title || m.title || desktop.title || "",
    showTitle: desktop.showTitle !== false || m.showTitle === true,
    subtitle: desktop.subtitle || m.subtitle || desktop.subtitle || "",
    showSubtitle: desktop.showSubtitle === true || m.showSubtitle === true,
  };
}
