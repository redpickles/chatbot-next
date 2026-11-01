"use client";

import { useState } from "react";
import type { ReactElement } from "react";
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
// react-markdown 9.x builds its remark→rehype→sanitize processor INSIDE every
// call to the exported render function — there is no factory to hoist a
// configured pipeline once (verified against the installed lib). A plain
// wrapper therefore re-parsed AND rebuilt the whole pipeline on every Chat
// re-render: every streamed throttled commit, every keystroke (autoResize
// → setInput), theme/context-menu changes… all re-rendered every displayed
// reply. So this component keeps its last subtree in hook state and returns
// the referentially identical subtree while `content` is unchanged: the
// processor is rebuilt and the text re-parsed only when a bubble's text
// actually changes — during streaming, once per throttled commit (see
// runStream's flush cadence in Chat.tsx).
export default function Markdown({ content }: { content: string }) {
  const [parsed, setParsed] = useState("");
  const [nodes, setNodes] = useState<ReactElement | null>(null);

  if (content === parsed && nodes !== null) return nodes;

  const rendered = (
    <div className="markdown">
      <ReactMarkdown remarkPlugins={[gfm]} rehypePlugins={[sanitize]}>
        {content}
      </ReactMarkdown>
    </div>
  );
  setParsed(content);
  setNodes(rendered);
  return rendered;
}
