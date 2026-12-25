// Client-safe: used by the storefront proxy, the feed editor and Main feed.

/**
 * Instagram posts in a feed's own order (Feed.postOrder). Posts the feed
 * hasn't ordered yet (e.g. newly synced) keep their shared order and come
 * first; pinned posts always lead. No saved order: the shared order.
 */
export function sortByFeedOrder<P extends { pinned: boolean }>(
  posts: P[],
  postOrder: string | null | undefined,
  /** The id stored in the order (Media gallery: "custom-<id>"). */
  keyOf: (post: P) => string = (post) => (post as unknown as { id: string }).id,
): P[] {
  let order: string[] = [];
  try {
    const parsed = postOrder ? (JSON.parse(postOrder) as unknown) : null;
    if (Array.isArray(parsed)) order = parsed.filter((id): id is string => typeof id === "string");
  } catch {
    order = [];
  }
  if (!order.length) return posts;
  const rank = new Map(order.map((id, index) => [id, index]));
  return posts
    .map((post, index) => ({ post, index }))
    .sort((a, b) => {
      if (a.post.pinned !== b.post.pinned) return Number(b.post.pinned) - Number(a.post.pinned);
      const ra = rank.get(keyOf(a.post));
      const rb = rank.get(keyOf(b.post));
      if (ra === undefined && rb === undefined) return a.index - b.index;
      if (ra === undefined) return -1;
      if (rb === undefined) return 1;
      return ra - rb;
    })
    .map(({ post }) => post);
}

/** "Sort posts" choices in the feed editor (one per device). */
export const SORT_ORDERS = ["custom", "newest", "oldest", "most_liked", "most_commented"] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

export function normalizeSortOrder(value: unknown): SortOrder {
  return (SORT_ORDERS as readonly string[]).includes(String(value)) ? (value as SortOrder) : "custom";
}

/**
 * Posts sorted by a feed's "Sort posts" choice. "custom" keeps the given
 * order (Main feed drag and drop). Pinned posts always come first; ties keep
 * the given order.
 */
export function sortPostsBy<P extends { pinned: boolean }>(
  posts: P[],
  sortOrder: unknown,
  info: (post: P) => { time: number; likes: number | null; comments: number | null },
): P[] {
  const order = normalizeSortOrder(sortOrder);
  const score = (post: P) => {
    const i = info(post);
    if (order === "newest") return -i.time;
    if (order === "oldest") return i.time;
    if (order === "most_liked") return -(i.likes ?? 0);
    if (order === "most_commented") return -(i.comments ?? 0);
    return 0;
  };
  return posts
    .map((post, index) => ({ post, index, s: score(post) }))
    .sort(
      (a, b) =>
        Number(b.post.pinned) - Number(a.post.pinned) || a.s - b.s || a.index - b.index,
    )
    .map(({ post }) => post);
}
