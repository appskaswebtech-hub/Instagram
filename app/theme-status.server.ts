// Is our theme app block / app embed actually in the store's live theme?
// Reads the main theme's JSON templates, section groups and settings_data
// (needs the read_themes scope). Returns null when it can't tell (scope not
// granted yet, API error), so callers fall back to the old "I've added it" flow.
//
// Two steps, without filename wildcards: list the theme's file names, then
// read the JSON templates / section groups / settings_data by exact name.

// Handles of the blocks in extensions/instagram-feed/blocks/.
const THEME_APP_BLOCK_HANDLE = "instagram_feed";
const THEME_APP_EMBED_HANDLE = "instagram_embed";

type AdminGraphql = (query: string, options?: { variables?: Record<string, unknown> }) => Promise<Response>;

export type ThemeStatus = {
  /** The Instagram Feed block is on at least one template / section group (not disabled). */
  blockAdded: boolean;
  /** The floating-feed app embed is switched on. */
  embedEnabled: boolean;
};

const LIST_QUERY = `#graphql
  query ThemeFileNames($after: String) {
    currentAppInstallation { app { handle } }
    themes(first: 1, roles: [MAIN]) {
      nodes {
        id
        files(first: 250, after: $after) {
          nodes { filename }
          pageInfo { hasNextPage endCursor }
        }
      }
    }
  }`;

const READ_QUERY = `#graphql
  query ThemeFileBodies($id: ID!, $filenames: [String!]!) {
    theme(id: $id) {
      files(filenames: $filenames, first: 50) {
        nodes {
          filename
          body {
            ... on OnlineStoreThemeFileBodyText { content }
            ... on OnlineStoreThemeFileBodyBase64 { contentBase64 }
            ... on OnlineStoreThemeFileBodyUrl { url }
          }
        }
      }
    }
  }`;

type FileBody = { content?: string; contentBase64?: string; url?: string } | null;

async function fileText(body: FileBody): Promise<string> {
  if (!body) return "";
  if (typeof body.content === "string") return body.content;
  if (typeof body.contentBase64 === "string") return Buffer.from(body.contentBase64, "base64").toString("utf8");
  if (typeof body.url === "string") {
    const res = await fetch(body.url).catch(() => null);
    return res && res.ok ? await res.text() : "";
  }
  return "";
}

// Theme JSON files may start with a /* ... */ comment written by Shopify.
function parseThemeJson(text: string): unknown {
  const body = text.replace(/^\s*\/\*[\s\S]*?\*\//, "");
  const start = body.indexOf("{");
  if (start < 0) return null;
  try {
    return JSON.parse(body.slice(start));
  } catch {
    return null;
  }
}

type Block = { type?: unknown; disabled?: unknown; blocks?: Record<string, Block> };
type Section = { disabled?: unknown; blocks?: Record<string, Block> };

// Blocks can be nested (theme blocks inside blocks), so walk them all.
type Match = (type: string) => boolean;

function anyEnabledBlock(blocks: Record<string, Block> | undefined, isOurs: Match): boolean {
  return Object.values(blocks ?? {}).some(
    (block) =>
      Boolean(block) &&
      block.disabled !== true &&
      ((typeof block.type === "string" && isOurs(block.type)) || anyEnabledBlock(block.blocks, isOurs)),
  );
}

function hasEnabledBlock(json: unknown, isOurs: Match): boolean {
  const sections = (json as { sections?: Record<string, Section> } | null)?.sections;
  if (!sections || typeof sections !== "object") return false;
  return Object.values(sections).some(
    (section) => Boolean(section) && section.disabled !== true && anyEnabledBlock(section.blocks, isOurs),
  );
}

function hasEnabledEmbed(json: unknown, isOurs: Match): boolean {
  const current = (json as { current?: { blocks?: Record<string, Block> } | string } | null)?.current;
  if (!current || typeof current !== "object") return false;
  return anyEnabledBlock(current.blocks, isOurs);
}

const WANTED = /^(templates\/.+\.json|sections\/.+\.json|config\/settings_data\.json)$/;

export async function getThemeStatus(graphql: AdminGraphql, shop = ""): Promise<ThemeStatus | null> {
  try {
    // 1. The main theme's file names (and the app handle used in block types).
    let handle: string | undefined;
    let themeId: string | undefined;
    const names: string[] = [];
    let after: string | null = null;
    for (let page = 0; page < 10; page++) {
      const res = await graphql(LIST_QUERY, { variables: { after } });
      const json = (await res.json()) as {
        data?: {
          currentAppInstallation?: { app?: { handle?: string } };
          themes?: {
            nodes?: {
              id: string;
              files?: { nodes?: { filename: string }[]; pageInfo?: { hasNextPage: boolean; endCursor: string | null } };
            }[];
          };
        };
      };
      handle = handle ?? json.data?.currentAppInstallation?.app?.handle;
      const theme = json.data?.themes?.nodes?.[0];
      if (!handle || !theme?.files?.nodes) return null;
      themeId = theme.id;
      for (const file of theme.files.nodes) if (WANTED.test(file.filename)) names.push(file.filename);
      if (!theme.files.pageInfo?.hasNextPage) break;
      after = theme.files.pageInfo.endCursor;
    }
    if (!themeId) return null;

    // Block types look like shopify://apps/<app handle>/blocks/<block handle>/<uuid>.
    // The handle in the theme can differ from currentAppInstallation's (e.g. while
    // `shopify app dev` serves the extension), so match on our block handles.
    const isOurBlock = (type: string) => type.includes(`/blocks/${THEME_APP_BLOCK_HANDLE}/`);
    const isOurEmbed = (type: string) => type.includes(`/blocks/${THEME_APP_EMBED_HANDLE}/`);
    let blockAdded = false;
    let embedEnabled = false;
    const appTypes = new Set<string>();
    let read = 0;
    const errors: string[] = [];

    // 2. Read them by exact name, 50 at a time.
    for (let i = 0; i < names.length && !(blockAdded && embedEnabled); i += 50) {
      const res = await graphql(READ_QUERY, { variables: { id: themeId, filenames: names.slice(i, i + 50) } });
      const json = (await res.json()) as {
        data?: { theme?: { files?: { nodes?: { filename: string; body: FileBody }[] } } };
        errors?: { message?: string }[];
      };
      for (const e of json.errors ?? []) errors.push(String(e.message ?? e));
      for (const file of json.data?.theme?.files?.nodes ?? []) {
        const text = await fileText(file.body);
        if (text) read++;
        if (!text.includes("shopify://apps/")) continue;
        for (const match of text.match(/shopify:\/\/apps\/[^"\s]+/g) ?? []) {
          appTypes.add(match.split("/").slice(0, 6).join("/"));
        }
        const data = parseThemeJson(text);
        if (file.filename === "config/settings_data.json") {
          embedEnabled = embedEnabled || hasEnabledEmbed(data, isOurEmbed);
        } else {
          blockAdded = blockAdded || hasEnabledBlock(data, isOurBlock);
        }
      }
    }

    // One line per check, to see what was found (no theme content is logged).
    console.info(
      `[theme-status] ${shop} handle=${handle} files=${names.length} read=${read} block=${blockAdded} embed=${embedEnabled} appTypes=${[...appTypes].join(",") || "none"}${errors.length ? ` errors=${errors.join(" | ").slice(0, 300)}` : ""}`,
    );
    return { blockAdded, embedEnabled };
  } catch (error) {
    // Missing read_themes (merchant hasn't approved it yet) or a network error.
    console.info(`[theme-status] ${shop} unavailable: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`);
    return null;
  }
}
