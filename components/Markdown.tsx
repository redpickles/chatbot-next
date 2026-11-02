"use client";

import { useState } from "react";
import type { ReactElement } from "react";
import ReactMarkdown from "react-markdown";
import gfm from "remark-gfm";
import math from "remark-math";
import sanitize from "rehype-sanitize";
import katex from "rehype-katex";

/**
 * Renders assistant markdown as HTML, sanitized so nothing can escape.
 *
 * `rehype-sanitize` uses a conservative allowlist: it strips <script>,
 * <iframe>, event handlers (on*), javascript:/data: URLs, and any element or
 * attribute not on the list. Combined with the CSS below (capped code blocks,
 * max-width images, scrollable tables), replies can't break the layout.
 *
 * `remark-math` + `rehype-katex` render the LaTeX an LLM loves ($x$, $x_1$,
 * $…$, $$…$$) as real math instead of literal text whose underscores got
 * eaten as <em> italics. Dollar delimiters only: a model that writes \(…\) or
 * \[…\] still shows those literally. The plugin ORDER is what makes it safe:
 * sanitize whitelists everything the model wrote FIRST, then katex replaces the
 * math nodes it left marked with KaTeX's own markup. KaTeX's output is a fixed
 * vocabulary — spans, class names, and its own inline height/alignment styles —
 * so there is nothing for the model's text to smuggle through that side door;
 * sanitizing AFTER katex would instead strip that markup and break rendering.
 */
// KaTeX settings for the markup below. `output: "html"` skips KaTeX's extra
// MathML copy: KaTeX's own stylesheet hides it, and React would have built
// those <math>/<semantics> tags in the HTML namespace anyway, so the html-only
// tree is smaller and looks identical. `strict: "ignore"` stops KaTeX logging
// its "this macro is non-standard" warnings for the ad-hoc LaTeX LLMs emit —
// they would otherwise spam the dev console once per throttled commit.
const katexOptions = { output: "html", strict: "ignore" };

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
      <ReactMarkdown
        remarkPlugins={[gfm, math]}
        rehypePlugins={[sanitize, [katex, katexOptions]]}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
  setParsed(content);
  setNodes(rendered);
  return rendered;
}
