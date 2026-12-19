import { useEffect, useRef } from "react";
import type { MathfieldElement } from "mathlive";
import "mathlive";

interface MathLiveInputProps {
  value: string;
  onChange: (latex: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  compact?: boolean;
  ariaLabel?: string;
}

/**
 * Lazy-loaded WYSIWYG formula input backed by MathLive (<math-field>).
 * Imported dynamically via React.lazy() so MathLive stays out of the initial bundle.
 */
export function MathLiveInput({
  value,
  onChange,
  onSubmit,
  placeholder = "Wpisz wzór matematyczny...",
  compact = false,
  ariaLabel = "Pole wzoru matematycznego",
}: MathLiveInputProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<MathfieldElement | null>(null);
  const onChangeRef = useRef(onChange);
  const onSubmitRef = useRef(onSubmit);

  onChangeRef.current = onChange;
  onSubmitRef.current = onSubmit;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const mf = document.createElement("math-field") as MathfieldElement;
    mf.setAttribute("aria-label", ariaLabel);
    mf.setAttribute("placeholder", placeholder);
    mf.value = value;
    mf.style.width = "100%";
    mf.style.display = "block";
    mf.style.minHeight = compact ? "2.4rem" : "3.1rem";
    mf.style.padding = compact ? "0.35rem 0.65rem" : "0.55rem 0.85rem";
    mf.style.borderRadius = "0.65rem";

    const handleInput = () => {
      onChangeRef.current(mf.value);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        onSubmitRef.current?.();
      }
    };

    mf.addEventListener("input", handleInput);
    mf.addEventListener("keydown", handleKeyDown);
    host.replaceChildren(mf);
    fieldRef.current = mf;

    return () => {
      mf.removeEventListener("input", handleInput);
      mf.removeEventListener("keydown", handleKeyDown);
      fieldRef.current = null;
      host.replaceChildren();
    };
    // Mount math-field once per host instance; external value synced below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ariaLabel, compact, placeholder]);

  useEffect(() => {
    const mf = fieldRef.current;
    if (mf && mf.value !== value) {
      mf.value = value;
    }
  }, [value]);

  return (
    <div
      ref={hostRef}
      className="w-full rounded-xl border border-slate-300 bg-white text-slate-900 shadow-xs transition focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
    />
  );
}
