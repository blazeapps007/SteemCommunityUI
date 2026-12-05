/**
 * A post body (Steem markdown with inline HTML) as safe HTML, for the pages served to search engines.
 * Raw HTML is parsed and then sanitized (GitHub's rules: no scripts, styles, event handlers, iframes or
 * javascript: links), so nothing in a post can run on this site. Images load lazily.
 */

import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import { normalizeSteemMarkdown } from "../src/lib/steemMarkdown.js";

interface HastNode {
  type: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

/** After sanitizing: lazy images, and external links that open safely */
function finishElements() {
  return (tree: HastNode) => {
    const visit = (node: HastNode) => {
      if (node.type === "element" && node.properties) {
        if (node.tagName === "img") Object.assign(node.properties, { loading: "lazy", decoding: "async" });
        if (node.tagName === "a" && /^https?:\/\//.test(String(node.properties.href ?? ""))) {
          node.properties.rel = ["noopener"];
        }
      }
      node.children?.forEach(visit);
    };
    visit(tree);
  };
}

const schema = {
  ...defaultSchema,
  // Steem posts commonly use <center>; keep its content (the tag itself becomes a div)
  tagNames: [...(defaultSchema.tagNames ?? []), "center"],
  // Don't prefix heading ids with "user-content-": keeps #anchors in posts working
  clobberPrefix: "",
};

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(rehypeRaw)
  .use(rehypeSanitize, schema)
  .use(finishElements)
  .use(rehypeStringify);

export async function markdownToHtml(body: string): Promise<string> {
  const html = String(await processor.process(normalizeSteemMarkdown(body || "")));
  return html.replace(/<center>/g, '<div style="text-align:center">').replace(/<\/center>/g, "</div>");
}
