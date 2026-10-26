import { expect, test, type Page, type Route } from "@playwright/test";
import path from "node:path";

const WEB_PORT = process.env.E2E_WEB_PORT ?? "3000";
const API_PORT = process.env.E2E_API_PORT ?? "8080";
const CORS_HEADERS = {
  "access-control-allow-origin": `http://127.0.0.1:${WEB_PORT}`,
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
  day_type: "lazy" | "focus" | "recovery" | "social" | "errands" | "active";
  preferences: {
    energy: "low" | "medium" | "high";
    budget: "free" | "low" | "flexible";
    place: "anywhere" | "home" | "outside";
    must_dos: { title: string; duration_minutes: number }[];
  };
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
      ai_available: options.aiAvailable ?? true,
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

async function setFixedTimes(page: Page, end = "15:30") {
  await page.getByLabel("From").fill("14:00");
  await page.getByLabel("Until").fill(end);
}

async function selectAi(page: Page) {
  const aiButton = page.getByRole("button", { name: /AI ideas/ });
  await expect(aiButton).toBeEnabled();
  await aiButton.click();
}

async function makePlan(page: Page) {
  await page.getByRole("button", { name: /Make my plan/ }).click();
  await expect(page.locator(".session-view")).toBeVisible();
}

test("defaults to curated planning and works without an API generation request", async ({ page }) => {
  const requests = await mockApi(page, { aiAvailable: true });
  await page.goto("/");
  await setFixedTimes(page);

  await expect(page.getByRole("button", { name: /Curated/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: /AI ideas/ })).toBeEnabled();
  if (process.env.E2E_SCREENSHOT_DIR) {
    await page.screenshot({ path: path.join(process.env.E2E_SCREENSHOT_DIR, "autopilot-setup.png"), fullPage: true, animations: "disabled" });
  }
  await makePlan(page);

  await expect(page.locator(".session-heading h1")).toContainText("Here’s your plan");
  await expect(page.locator(".session-mode strong")).toHaveText("Lazy day");
  expect(requests).toHaveLength(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("autopilot-product-v1") ?? "null"));
  expect(saved.session.source).toBe("curated");
});

test("AI can be selected when available and is sent to the API", async ({ page }) => {
  const requests = await mockApi(page, { aiAvailable: true });
  await page.goto("/");
  await setFixedTimes(page);
  await selectAi(page);
  await makePlan(page);

  await expect(page.locator(".activity-card h3")).toHaveText([
    "Ease into it",
    "Make a cozy drink",
    "Step outside",
  ]);
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({
    mode: "ai",
    day_type: "lazy",
    preferences: { energy: "low", budget: "free", place: "anywhere", must_dos: [] },
  });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("autopilot-product-v1") ?? "null"));
  expect(saved.session.source).toBe("ai");
});

test("editing preserves times and explicit locks survive regeneration", async ({ page }) => {
  const requests = await mockApi(page);
  await page.goto("/");
  await setFixedTimes(page);
  await selectAi(page);
  await makePlan(page);
  const rows = page.locator(".activity-row");
  await rows.nth(0).getByRole("button", { name: /Lock$/ }).click();
  await rows.nth(1).getByRole("button", { name: /Edit/ }).click();
  await page.getByLabel("Activity", { exact: true }).fill("My custom pause");
  await page.getByLabel("Details").fill("A quiet moment I chose.");
  await page.getByRole("button", { name: "Save changes" }).click();

  await expect(rows.nth(1).getByRole("button", { name: /Locked/ })).toBeVisible();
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
  await expect(rows.nth(0).getByRole("button", { name: /Locked/ })).toBeVisible();
  await expect(rows.nth(1).getByRole("button", { name: /Locked/ })).toBeVisible();
});

test("replace regenerates the open slot and keeps explicit locks", async ({ page }) => {
  const requests = await mockApi(page);
  await page.goto("/");
  await setFixedTimes(page);
  await selectAi(page);
  await makePlan(page);
  const rows = page.locator(".activity-row");
  await rows.nth(0).getByRole("button", { name: /Lock$/ }).click();
  await rows.nth(2).getByRole("button", { name: /Swap/ }).click();

  expect(requests).toHaveLength(2);
  expect(requests[1].locked_activities).toEqual(initialActivities.slice(0, 2));
  expect(requests[1].excluded_titles).toEqual(["Step outside"]);
  expect(requests[1].previous_titles).toEqual([]);
  await expect(page.getByText("Replacement 1", { exact: true })).toBeVisible();
  const nextRows = page.locator(".activity-row");
  await expect(nextRows.nth(0).getByRole("button", { name: /Locked/ })).toBeVisible();
  await expect(nextRows.nth(1).getByRole("button", { name: /Lock$/ })).toBeVisible();
  await expect(nextRows.nth(1).getByRole("button", { name: /Locked/ })).toHaveCount(0);
});

test("AI explains that it is unavailable when the API has no key", async ({ page }) => {
  await mockApi(page, { aiAvailable: false });
  await page.goto("/");

  await expect(page.getByRole("status")).toContainText("OPENAI_API_KEY");
  await expect(page.getByRole("button", { name: /AI ideas/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: /Curated/ })).toHaveAttribute("aria-pressed", "true");
});

test("an API generation failure is shown without a browser-generated fallback", async ({ page }) => {
  const requests = await mockApi(page, {
    generate: () => ({ status: 503, body: { error: "AI generation is not configured on the API server." } }),
  });
  await page.goto("/");
  await setFixedTimes(page);
  await selectAi(page);
  await page.getByRole("button", { name: /Make my plan/ }).click();

  await expect(page.locator('.error[role="alert"]')).toHaveText("AI generation is not configured on the API server.");
  expect(requests).toHaveLength(1);
  await expect(page.locator(".session-view")).toHaveCount(0);
  await expect(page.getByText("Ease into it", { exact: true })).toHaveCount(0);
});

test("keeps curated planning available when the health check cannot reach the API", async ({ page }) => {
  let healthChecks = 0;
  await page.route("**/health", async (route) => {
    healthChecks += 1;
    await route.abort();
  });
  await page.goto("/");

  await expect(page.getByRole("status")).toContainText("Curated plans work on this device.");
  await expect(page.getByRole("button", { name: /AI ideas/ })).toBeDisabled();
  await expect(page.getByRole("button", { name: /Curated/ })).toBeEnabled();
  await setFixedTimes(page);
  await makePlan(page);
  expect(healthChecks).toBe(1);
});

test("mode controls and timeline stay usable on a mobile viewport", async ({ page }) => {
  await mockApi(page, { aiAvailable: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: /Curated/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /AI ideas/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Curated/ })).toHaveAttribute("aria-pressed", "true");
  await setFixedTimes(page);
  await makePlan(page);

  await expect(page.getByRole("heading", { name: "Your timeline" })).toBeVisible();
  await expect(page.locator(".activity-row").first().getByRole("button", { name: /Lock$/ })).toBeVisible();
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
  await setFixedTimes(page);
  await selectAi(page);
  await page.getByRole("button", { name: /Make my plan/ }).click();

  await expect(page.locator('.error[role="alert"]')).toHaveText("The plan service took too long to respond.");
  await expect(page.locator(".session-view")).toHaveCount(0);
});

test("the real local Go API still returns an exact demo plan without an OpenAI key", async ({ page }) => {
  const generationRequests: GenerateRequest[] = [];
  const baseRequest = {
    start_time: "14:00",
    end_time: "17:00",
    locked_activities: [],
    excluded_titles: [],
    previous_titles: [],
    mode: "demo" as const,
    day_type: "lazy" as const,
    preferences: { energy: "low" as const, budget: "free" as const, place: "anywhere" as const, must_dos: [] },
  };
  const response = await page.request.post(`http://127.0.0.1:${API_PORT}/plans/generate`, { data: baseRequest });
  expect(response.ok()).toBe(true);
  const initialPlan = await response.json() as { activities: Activity[]; source: "demo" | "ai" };
  expect(initialPlan.source).toBe("demo");
  expect(initialPlan.activities.length).toBeGreaterThan(1);
  generationRequests.push(baseRequest);
  const firstActivity = initialPlan.activities[0];
  const vetoedActivity = initialPlan.activities[1];
  const followUpRequest: GenerateRequest = {
    ...baseRequest,
    locked_activities: [firstActivity],
    excluded_titles: [vetoedActivity.title],
    previous_titles: initialPlan.activities.slice(1).map((item) => item.title),
  };
  const followUpResponse = await page.request.post(`http://127.0.0.1:${API_PORT}/plans/generate`, { data: followUpRequest });
  expect(followUpResponse.ok()).toBe(true);
  generationRequests.push(followUpRequest);
  const finalPlan = await followUpResponse.json() as { activities: Activity[]; source: "demo" | "ai" };
  expect(finalPlan.source).toBe("demo");
  expect(finalPlan.activities).toContainEqual(firstActivity);
  expect(finalPlan.activities.some((item) => item.title === vetoedActivity.title)).toBe(false);
  expect(finalPlan.activities[0].start_time).toBe("14:00");
  expect(finalPlan.activities[finalPlan.activities.length - 1].end_time).toBe("17:00");
  for (let index = 1; index < finalPlan.activities.length; index += 1) expect(finalPlan.activities[index].start_time).toBe(finalPlan.activities[index - 1].end_time);
  expect(generationRequests).toHaveLength(2);
});
