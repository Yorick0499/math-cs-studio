import { useEffect, useState, type ComponentType } from "react";
import * as jsxRuntime from "react/jsx-runtime";
import { evaluate } from "@mdx-js/mdx";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { pedagogicalMdxComponents } from "./PedagogicalBlocks";

interface MdxRendererProps {
  source: string;
}

type MdxComponent = ComponentType<{
  components?: Record<string, ComponentType<never>>;
}>;

export function MdxRenderer({ source }: MdxRendererProps) {
  const [Content, setContent] = useState<MdxComponent | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function compile() {
      try {
        setError(null);
        const evaluated = await evaluate(source, {
          Fragment: jsxRuntime.Fragment,
          jsx: jsxRuntime.jsx,
          jsxs: jsxRuntime.jsxs,
          remarkPlugins: [remarkGfm, remarkMath],
          rehypePlugins: [rehypeKatex],
        });
        if (!cancelled) {
          setContent(() => evaluated.default as MdxComponent);
        }
      } catch (err) {
        if (!cancelled) {
          setContent(null);
          setError(
            err instanceof Error ? err.message : "Nieznany błąd kompilacji treści MDX.",
          );
        }
      }
    }

    void compile();
    return () => {
      cancelled = true;
    };
  }, [source]);

  if (error) {
    return (
      <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-sm text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-200">
        <p className="font-semibold">Błąd renderowania lekcji MDX</p>
        <p className="mt-1 font-mono text-xs">{error}</p>
      </div>
    );
  }

  if (!Content) {
    return (
      <div className="space-y-4 py-6" aria-busy="true">
        <div className="h-24 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/60" />
        <div className="h-32 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/60" />
        <div className="h-28 animate-pulse rounded-xl bg-slate-200/70 dark:bg-slate-800/60" />
      </div>
    );
  }

  return (
    <div className="academic-prose">
      <Content
        components={
          pedagogicalMdxComponents as unknown as Record<string, ComponentType<never>>
        }
      />
    </div>
  );
}
