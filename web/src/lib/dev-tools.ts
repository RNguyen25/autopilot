/**
 * Developer tools (palette switcher, Claude key panel) ship in `next dev` only.
 * Set NEXT_PUBLIC_DEV_TOOLS=1 to include them in a production build.
 */
export const DEV_TOOLS =
  process.env.NODE_ENV !== "production" ||
  process.env.NEXT_PUBLIC_DEV_TOOLS === "1" ||
  process.env.NEXT_PUBLIC_PALETTE_SWITCHER === "1";
