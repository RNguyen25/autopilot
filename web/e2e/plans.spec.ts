import { expect, test, type Page, type Route } from "@playwright/test";
import path from "node:path";

const CORS_HEADERS = {
  "access-control-allow-origin": "http://127.0.0.1:3000",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "content-type": "application/json",
};

type Activity = {
  title: string;
  description: string;
  start_time: string;
  end_time: string;
};

type GenerateRequest = {
  start_time: string;
  end_time: string;
  locked_activities: Activity[];
  excluded_titles: string[];
  previous_titles: string[];
  mode: "demo" | "ai";
};

type GenerateReply = { status?: number; body: unknown };
type GenerateHandler = (request: GenerateRequest) => GenerateReply;

const initialActivities: Activity[] = [
  { title: "Ease into it", description: "Take a breath and choose one small intention.", start_time: "14:00", end_time: "14:30" },
  { title: "Make a cozy drink", description: "Take a small pause at your own pace.", start_time: "14:30", end_time: "15:00" },
  { title: "Step outside", description: "Get a little fresh air.", start_time: "15:00", end_time: "15:30" },
];

function jsonResponse(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, headers: CORS_HEADERS, body: JSON.stringify(body) });
}

function planFor(request: GenerateRequest): Activity[] {
  if (request.locked_activities.length === 0) return initialActivities;

  const locked = [...request.locked_activities].sort((a, b) => a.start_time.localeCompare(b.start_time));
  const activities: Activity[] = [];
  let cursor = request.start_time;
  let replacementIndex = 1;
  for (const item of locked) {
    if (cursor < item.start_time) {
      activities.push({
        title: `Replacement ${replacementIndex++}`,
        description: "A small activity for the open part of your block.",
        start_time: cursor,
        end_time: item.start_time,
      });
    }
    activities.push(item);
    cursor = item.end_time;
  }
  if (cursor < request.end_time) {
    activities.push({
      title: `Replacement ${replacementIndex}`,
      description: "A small activity for the open part of your block.",
      start_time: cursor,
      end_time: request.end_time,
    });
  }
  return activities;
}

async function mockApi(
  page: Page,
  options: { aiAvailable?: boolean; generate?: GenerateHandler } = {},
) {
  const generateRequests: GenerateRequest[] = [];
  await page.route("**/health", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }
    await jsonResponse(route, {
      status: "ok",
      source: "demo",
      ai_available: options.aiAvailable ?? false,
    });
  });
  await page.route("**/plans/generate", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }
    const request = route.request().postDataJSON() as GenerateRequest;
    generateRequests.push(request);
    const reply = options.generate?.(request) ?? {
      body: { activities: planFor(request), source: request.mode },
    };
    await jsonResponse(route, reply.body, reply.status);
  });
  return generateRequests;
}

test("defaults to Demo and sends the selected mode with the time block", async ({ page }) => {
  const requests = await mockApi(page, { aiAvailable: true });
  await page.goto("/");

  await expect(page.getByRole("radio", { name: /Demo/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: /AI/ })).toBeEnabled();
  if (process.env.E2E_SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(process.env.E2E_SCREENSHOT_DIR, "autopilot-setup.png"), fullPage: true, animations: "disabled" });
  }
  await page.getByRole("button", { name: /Make plan/ }).click();

  await expect(page.getByRole("heading", { name: "Your plan" })).toBeVisible();
  await expect(page.locator(".plan-summary")).toContainText("Demo");
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({
    start_time: "14:00",
    end_time: "15:30",
    locked_activities: [],
    excluded_titles: [],
    previous_titles: [],
    mode: "demo",
  });
});

test("AI can be selected when available and is sent to the API", async ({ page }) => {
  const requests = await mockApi(page, { aiAvailable: true });
  await page.goto("/");
  const aiMode = page.getByRole("radio", { name: /AI/ });
  await expect(aiMode).toBeEnabled();
  await aiMode.check();
  await page.getByRole("button", { name: /Make AI plan/ }).click();

  await expect(page.locator(".plan-summary")).toContainText("AI");
  expect(requests).toHaveLength(1);
  expect(requests[0].mode).toBe("ai");
});

test("editing preserves times and explicit locks survive regeneration", async ({ page }) => {
  const requests = await mockApi(page);
  await page.goto("/");
  await page.getByRole("button", { name: /Make plan/ }).click();
  const rows = page.locator(".timeline-item");
  await rows.nth(0).getByRole("button", { name: "Lock" }).click();
  await rows.nth(1).getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Activity", { exact: true }).fill("My custom pause");
  await page.getByLabel("Description").fill("A quiet moment I chose.");
  await page.getByRole("button", { name: "Save changes" }).click();

  await expect(rows.nth(1).getByRole("button", { name: "✓ Locked" })).toBeVisible();
  await expect(rows.nth(1).locator("time")).toHaveAttribute("dateTime", "14:30");
  await page.getByRole("button", { name: "Regenerate unlocked" }).click();

  expect(requests).toHaveLength(2);
  expect(requests[0].previous_titles).toEqual([]);
  expect(requests[1].previous_titles).toEqual(["Step outside"]);
  expect(requests[1].locked_activities).toEqual([
    initialActivities[0],
    {
      ...initialActivities[1],
      title: "My custom pause",
      description: "A quiet moment I chose.",
    },
  ]);
  await expect(rows.nth(1).getByText("My custom pause")).toBeVisible();
  await expect(rows.nth(1).locator("time")).toHaveAttribute("dateTime", "14:30");
  await expect(rows.nth(0).getByRole("button", { name: "✓ Locked" })).toBeVisible();
  await expect(rows.nth(1).getByRole("button", { name: "✓ Locked" })).toBeVisible();
});

test("replace regenerates the open slot and keeps explicit locks", async ({ page }) => {
  const requests = await mockApi(page);
  await page.goto("/");
  await page.getByRole("button", { name: /Make plan/ }).click();
  const rows = page.locator(".timeline-item");
  await rows.nth(0).getByRole("button", { name: "Lock" }).click();
  await rows.nth(2).getByRole("button", { name: "Replace Step outside" }).click();

  expect(requests).toHaveLength(2);
  expect(requests[1].locked_activities).toEqual(initialActivities.slice(0, 2));
  expect(requests[1].excluded_titles).toEqual(["Step outside"]);
  expect(requests[1].previous_titles).toEqual([]);
  await expect(page.getByText("Replacement 1", { exact: true })).toBeVisible();
  const nextRows = page.locator(".timeline-item");
  await expect(nextRows.nth(0).getByRole("button", { name: "✓ Locked" })).toBeVisible();
  await expect(nextRows.nth(1).getByRole("button", { name: "Lock" })).toBeVisible();
  await expect(nextRows.nth(1).getByRole("button", { name: "✓ Locked" })).toHaveCount(0);
});

test("AI explains that it is unavailable when the API has no key", async ({ page }) => {
  await mockApi(page, { aiAvailable: false });
  await page.goto("/");

  await expect(page.getByText("AI unavailable. Set OPENAI_API_KEY on the API server.")).toBeVisible();
  await expect(page.getByRole("radio", { name: /AI/ })).toBeDisabled();
  await expect(page.getByRole("radio", { name: /Demo/ })).toBeChecked();
});

test("an API generation failure is shown without a browser-generated fallback", async ({ page }) => {
  const requests = await mockApi(page, {
    generate: () => ({ status: 503, body: { error: "AI generation is not configured on the API server." } }),
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Make plan/ }).click();

  await expect(page.locator(".error-message")).toHaveText("AI generation is not configured on the API server.");
  expect(requests).toHaveLength(1);
  await expect(page.locator(".plan-view")).toHaveCount(0);
  await expect(page.getByText("Ease into it", { exact: true })).toHaveCount(0);
});

test("retries an unreachable health check and enables AI after recovery", async ({ page }) => {
  let healthChecks = 0;
  await page.route("**/health", async (route) => {
    healthChecks += 1;
    if (healthChecks === 1) {
      await route.abort();
      return;
    }
    await jsonResponse(route, { status: "ok", source: "demo", ai_available: true });
  });
  await page.route("**/plans/generate", async (route) => {
    await jsonResponse(route, { activities: initialActivities, source: "demo" });
  });
  await page.goto("/");

  await expect(page.getByText("API unavailable. Start the API to make a plan.")).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("AI available")).toBeVisible();
  await expect(page.getByRole("radio", { name: /AI/ })).toBeEnabled();
  expect(healthChecks).toBe(2);
});

test("mode controls and timeline stay usable on a mobile viewport", async ({ page }) => {
  await mockApi(page, { aiAvailable: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("radio", { name: /Demo/ })).toBeVisible();
  await expect(page.getByRole("radio", { name: /AI/ })).toBeVisible();
  await expect(page.getByRole("radio", { name: /Demo/ })).toBeChecked();
  await page.getByRole("button", { name: /Make plan/ }).click();

  await expect(page.getByRole("heading", { name: "Timeline" })).toBeVisible();
  await expect(page.locator(".timeline-item").first().getByRole("button", { name: "Lock" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (process.env.E2E_SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(process.env.E2E_SCREENSHOT_DIR, "autopilot-plan-mobile.png"), fullPage: true, animations: "disabled" });
  }
});

test("times out while the response body is still streaming", async ({ page }) => {
  await mockApi(page, { aiAvailable: true });
  await page.addInitScript(() => {
    const nativeSetTimeout = window.setTimeout.bind(window);
    window.setTimeout = ((handler: TimerHandler, timeout?: number, ...args: unknown[]) =>
      nativeSetTimeout(handler, timeout === 30_000 ? 50 : timeout, ...args)) as typeof window.setTimeout;

    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const response = await nativeFetch(input, init);
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (!url.endsWith("/plans/generate")) return response;

      return new Response(new ReadableStream({
        start(controller) {
          const abort = () => controller.error(new DOMException("Request aborted", "AbortError"));
          if (init?.signal?.aborted) abort();
          else init?.signal?.addEventListener("abort", abort, { once: true });
        },
      }), { status: response.status, headers: { "content-type": "application/json" } });
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: /Make plan/ }).click();

  await expect(page.locator(".error-message")).toHaveText("The plan took longer than 30 seconds to generate. Try again.");
  await expect(page.locator(".plan-view")).toHaveCount(0);
});

test("creates a Demo plan through the real local Go API", async ({ page }) => {
  const generationRequests: GenerateRequest[] = [];
  const generationResponses: Array<Promise<{ activities: Activity[]; source: "demo" | "ai" }>> = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/plans/generate" && request.method() === "POST") {
      generationRequests.push(request.postDataJSON() as GenerateRequest);
    }
  });
  page.on("response", (response) => {
    if (new URL(response.url()).pathname === "/plans/generate" && response.request().method() === "POST") {
      generationResponses.push(response.json());
    }
  });

  await page.goto("/");
  await expect(page.getByText("API connected", { exact: true })).toBeVisible();
  await page.getByLabel("End time").fill("17:00");
  await page.getByRole("button", { name: /Make plan/ }).click();

  await expect(page.getByRole("heading", { name: "Your plan" })).toBeVisible();
  await expect(page.locator(".plan-summary")).toContainText("Demo");
  await expect.poll(() => generationRequests.length).toBe(1);
  await expect.poll(() => generationResponses.length).toBe(1);
  const initialPlan = await generationResponses[0];
  expect(initialPlan.source).toBe("demo");
  expect(initialPlan.activities.length).toBeGreaterThan(1);

  const rows = page.locator(".timeline-item");
  await rows.nth(0).getByRole("button", { name: "Lock" }).click();
  await page.getByRole("button", { name: "Regenerate unlocked" }).click();
  await expect.poll(() => generationRequests.length).toBe(2);
  await expect.poll(() => generationResponses.length).toBe(2);
  const firstActivity = initialPlan.activities[0];
  expect(generationRequests[1].locked_activities).toEqual([firstActivity]);
  expect(generationRequests[1].previous_titles).toEqual(
    initialPlan.activities.slice(1).map((item) => item.title),
  );
  const regeneratedPlan = await generationResponses[1];
  expect(regeneratedPlan.activities).toContainEqual(firstActivity);
  const regeneratedUnlocked = regeneratedPlan.activities.filter((item) =>
    item.title !== firstActivity.title ||
    item.description !== firstActivity.description ||
    item.start_time !== firstActivity.start_time ||
    item.end_time !== firstActivity.end_time,
  );
  expect(regeneratedUnlocked.every((item) => !generationRequests[1].previous_titles.includes(item.title))).toBe(true);

  const vetoedActivity = regeneratedPlan.activities[1];
  await page.locator(".timeline-item").nth(1).getByRole("button", { name: `Replace ${vetoedActivity.title}` }).click();
  await expect.poll(() => generationRequests.length).toBe(3);
  await expect.poll(() => generationResponses.length).toBe(3);
  expect(generationRequests[2].locked_activities).toEqual(
    regeneratedPlan.activities.filter((_, index) => index !== 1),
  );
  expect(generationRequests[2].excluded_titles).toEqual([vetoedActivity.title]);
  expect(generationRequests[2].previous_titles).toEqual([]);
  const finalPlan = await generationResponses[2];
  expect(finalPlan.source).toBe("demo");
  const retainedActivities = regeneratedPlan.activities.filter((_, index) => index !== 1);
  expect(finalPlan.activities).toEqual(expect.arrayContaining(retainedActivities));
  const replacements = finalPlan.activities.filter((item) => !retainedActivities.some((retained) =>
    item.title === retained.title &&
    item.description === retained.description &&
    item.start_time === retained.start_time &&
    item.end_time === retained.end_time
  ));
  expect(replacements.length).toBeGreaterThan(0);
  expect(replacements.every((item) =>
    item.start_time >= vetoedActivity.start_time &&
    item.end_time <= vetoedActivity.end_time &&
    item.title !== vetoedActivity.title
  )).toBe(true);
  expect(finalPlan.activities[0].start_time).toBe("14:00");
  expect(finalPlan.activities[finalPlan.activities.length - 1].end_time).toBe("17:00");
  for (let index = 1; index < finalPlan.activities.length; index += 1) {
    expect(finalPlan.activities[index].start_time).toBe(finalPlan.activities[index - 1].end_time);
  }
  await expect(page.locator(".timeline-item").first().getByRole("button", { name: "✓ Locked" })).toBeVisible();
  await expect(page.locator(".timeline-item").getByRole("button", { name: "Lock" }).first()).toBeVisible();

  expect(generationRequests).toHaveLength(3);
  expect(generationRequests[0]).toMatchObject({
    mode: "demo",
    start_time: "14:00",
    end_time: "17:00",
    locked_activities: [],
    previous_titles: [],
  });
});
