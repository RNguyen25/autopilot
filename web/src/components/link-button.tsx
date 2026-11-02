"use client";

import { useRouter } from "next/navigation";
import type { MouseEvent } from "react";
import { ButtonLink, type ButtonLinkProps } from "@/components/motion/button/base";

export type LinkButtonProps = ButtonLinkProps & { href: string };

/** beUI ButtonLink that navigates client-side for in-app routes. */
export function LinkButton({ href, onClick, onMouseEnter, ...props }: LinkButtonProps) {
  const router = useRouter();
  const internal = href.startsWith("/") && !href.startsWith("//");

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    onClick?.(event);
    if (!internal || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    router.push(href);
  }

  return (
    <ButtonLink
      href={href}
      onClick={handleClick}
      onMouseEnter={(event) => {
        onMouseEnter?.(event);
        if (internal) router.prefetch(href);
      }}
      {...props}
    />
  );
}
