import sanitizeHtml from "sanitize-html";

/**
 * Cleans blog HTML. Used twice: when the admin saves (so the database never holds anything else) and again
 * when a post is rendered (so even a hand-edited database row cannot put a script on the site).
 * Allowed: headings 2-4, paragraphs, lists, bold/italic, links (http, https, mailto, same-site), quotes, rules
 * and images hosted ONLY in this project's public blog-images bucket. Everything else is removed.
 */
export function cleanBlogHtml(dirty: string, imageBase: string): string {
  return sanitizeHtml(dirty, {
    allowedTags: ["h2", "h3", "h4", "p", "br", "hr", "strong", "b", "em", "i", "u", "s", "ul", "ol", "li", "blockquote", "a", "img", "code", "pre"],
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      img: ["src", "alt", "width", "height", "loading"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesByTag: { img: ["https"] },
    allowProtocolRelative: false,
    disallowedTagsMode: "discard",
    exclusiveFilter: (frame) => {
      if (frame.tag === "img") {
        const src = frame.attribs.src ?? "";
        return !(imageBase && src.startsWith(imageBase));
      }
      return false;
    },
    transformTags: {
      a: (tagName, attribs) => {
        const href = attribs.href ?? "";
        const external = /^https?:\/\//i.test(href);
        const next: Record<string, string> = { href };
        if (attribs.title) next.title = attribs.title;
        if (external) {
          next.target = "_blank";
          next.rel = "noopener noreferrer";
        }
        return { tagName, attribs: next };
      },
      img: (tagName, attribs) => ({ tagName, attribs: { src: attribs.src ?? "", alt: attribs.alt ?? "", loading: "lazy" } }),
    },
  }).trim();
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'" };

/** Plain text for short fields: no tags, no control characters, single spaces. */
export function cleanText(input: unknown, max: number): string {
  if (typeof input !== "string") return "";
  return sanitizeHtml(input, { allowedTags: [], allowedAttributes: {} })
    .replace(/&(amp|lt|gt|quot|#39);/g, (_m, name: string) => ENTITIES[name])

    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
