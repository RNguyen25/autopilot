"use client";

import { useEffect, useRef, type ComponentPropsWithoutRef } from "react";

/**
 * A section whose shapes and `.rv` pieces slap in when it scrolls into view.
 * Server HTML renders everything visible; only sections that start below the fold are
 * held back after hydration, so nothing on screen ever blinks out.
 */
export function RevealSection(props: ComponentPropsWithoutRef<"section">) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || !("IntersectionObserver" in window)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (element.getBoundingClientRect().top < window.innerHeight * 0.9) return;
    element.dataset.reveal = "wait";
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        element.dataset.reveal = "in";
        observer.disconnect();
      },
      { threshold: 0.12 },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return <section ref={ref} {...props} />;
}
