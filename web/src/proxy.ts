import type { NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/middleware";

// Next.js 16 runs proxy.ts (formerly middleware.ts) before each matched request.
export async function proxy(request: NextRequest) {
  return createClient(request);
}

export const config = {
  matcher: [
    // Skip static files and images; they never read the session.
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|webmanifest)$).*)",
  ],
};
