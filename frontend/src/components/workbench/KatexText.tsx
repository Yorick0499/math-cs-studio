import { useMemo } from "react";
import katex from "katex";

interface KatexTextProps {
  text: string;
  className?: string;
}

interface KatexFormulaProps {
  latex: string;
  displayMode?: boolean;
  className?: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderInlineMarkdownAndMath(text: string): string {
  // Split display math $$...$$, inline math $...$, and inline code `...`
  const tokenRe = /(\$\$[\s\S]+?\$\$|\$(?:\\.|[^$\n])+\$|`[^`\n]+`)/g;
  const parts = text.split(tokenRe);
  return parts
    .map((part) => {
      if (part.startsWith("$$") && part.endsWith("$$")) {
        const inner = part.slice(2, -2);
        return katex.renderToString(inner, { displayMode: true, throwOnError: false });
      }
      if (part.startsWith("$") && part.endsWith("$")) {
        const inner = part.slice(1, -1);
        return katex.renderToString(inner, { displayMode: false, throwOnError: false });
      }
      if (part.startsWith("`") && part.endsWith("`")) {
        const inner = escapeHtml(part.slice(1, -1));
        return `<code class="rounded bg-slate-200/80 px-1 py-0.5 font-mono text-[0.88em] dark:bg-slate-800 dark:text-sky-300">${inner}</code>`;
      }
      const escaped = escapeHtml(part)
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/\*([^*]+)\*/g, "<em>$1</em>");
      return escaped;
    })
    .join("");
}

export function KatexText({ text, className = "" }: KatexTextProps) {
  const html = useMemo(() => renderInlineMarkdownAndMath(text), [text]);
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}

export function KatexFormula({
  latex,
  displayMode = false,
  className = "",
}: KatexFormulaProps) {
  const html = useMemo(
    () => katex.renderToString(latex, { displayMode, throwOnError: false }),
    [latex, displayMode],
  );
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />;
}
