import { useEffect, useState } from "react";

/**
 * Reactive observer for the `.dark` class on `<html>`.
 * Allows canvas, SVG, JSXGraph, Mafs, and Three.js views to dynamically switch
 * color palettes without threading theme props through MDX or lazy boundaries.
 */
export function useIsDarkTheme(): boolean {
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof document === "undefined") return false;
    return document.documentElement.classList.contains("dark");
  });

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setIsDark(root.classList.contains("dark"));
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  return isDark;
}
