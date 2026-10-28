"use client";

import ReactMarkdown from "react-markdown";
import gfm from "remark-gfm";
import sanitize from "rehype-sanitize";

/**
 * Renders assistant markdown as HTML, sanitized so nothing can escape.
 *
 * `rehype-sanitize` uses a conservative allowlist: it strips <script>,
 * <iframe>, event handlers (on*), javascript:/data: URLs, and any element or
 * attribute not on the list. Combined with the CSS below (capped code blocks,
 * max-width images, scrollable tables), replies can't break the layout.
 */
export default function Markdown({ content }: { content: string }) {
  return (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={[gfm]} rehypePlugins={[sanitize]}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
