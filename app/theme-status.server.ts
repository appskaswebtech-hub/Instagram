// Is our theme app block / app embed actually in the store's live theme?
// Reads the main theme's JSON templates, section groups and settings_data
// (needs the read_themes scope). Returns null when it can't tell (scope not
// granted yet, API error), so callers fall back to the old "I've added it" flow.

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

const QUERY = `#graphql
  query ThemeBlockStatus {
    currentAppInstallation { app { handle } }
    themes(first: 1, roles: [MAIN]) {
      nodes {
        files(filenames: ["templates/*.json", "sections/*.json", "config/settings_data.json"], first: 250) {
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
  const start = text.indexOf("{");
  if (start < 0) return null;
  try {
    return JSON.parse(text.slice(start));
  } catch {
    return null;
  }
}

type Block = { type?: unknown; disabled?: unknown };
type Section = { disabled?: unknown; blocks?: Record<string, Block> };

function hasEnabledBlock(json: unknown, typePrefix: string): boolean {
  const sections = (json as { sections?: Record<string, Section> } | null)?.sections;
  if (!sections || typeof sections !== "object") return false;
  return Object.values(sections).some(
    (section) =>
      section &&
      section.disabled !== true &&
      Object.values(section.blocks ?? {}).some(
        (block) => typeof block?.type === "string" && block.type.startsWith(typePrefix) && block.disabled !== true,
      ),
  );
}

function hasEnabledEmbed(json: unknown, typePrefix: string): boolean {
  const blocks = (json as { current?: { blocks?: Record<string, Block> } | string } | null)?.current;
  if (!blocks || typeof blocks !== "object") return false;
  return Object.values(blocks.blocks ?? {}).some(
    (block) => typeof block?.type === "string" && block.type.startsWith(typePrefix) && block.disabled !== true,
  );
}

export async function getThemeStatus(graphql: AdminGraphql): Promise<ThemeStatus | null> {
  try {
    const res = await graphql(QUERY);
    const json = (await res.json()) as {
      data?: {
        currentAppInstallation?: { app?: { handle?: string } };
        themes?: { nodes?: { files?: { nodes?: { filename: string; body: FileBody }[] } }[] };
      };
      errors?: unknown;
    };
    const handle = json.data?.currentAppInstallation?.app?.handle;
    const theme = json.data?.themes?.nodes?.[0];
    if (!handle || !theme?.files?.nodes) return null;

    // Block types look like shopify://apps/<app handle>/blocks/<block handle>/<uuid>.
    const blockPrefix = `shopify://apps/${handle}/blocks/${THEME_APP_BLOCK_HANDLE}/`;
    const embedPrefix = `shopify://apps/${handle}/blocks/${THEME_APP_EMBED_HANDLE}/`;
    let blockAdded = false;
    let embedEnabled = false;
    for (const file of theme.files.nodes) {
      const text = await fileText(file.body);
      if (!text.includes(`/blocks/`)) continue;
      const data = parseThemeJson(text);
      if (file.filename === "config/settings_data.json") {
        embedEnabled = embedEnabled || hasEnabledEmbed(data, embedPrefix);
      } else {
        blockAdded = blockAdded || hasEnabledBlock(data, blockPrefix);
      }
    }
    return { blockAdded, embedEnabled };
  } catch {
    // Missing read_themes (merchant hasn't approved it yet) or a network error.
    return null;
  }
}
