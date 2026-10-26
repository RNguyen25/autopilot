import { expect, test, type Page, type Route } from "@playwright/test";

const WEB_PORT = process.env.E2E_WEB_PORT ?? "3000";
const CORS_HEADERS = {
  "access-control-allow-origin": `http://127.0.0.1:${WEB_PORT}`,
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "content-type": "application/json",
};

type DayType = "lazy" | "focus" | "recovery" | "social" | "errands" | "active";
type GenerateRequest = {
  start_time: string;
  end_time: string;
  locked_activities: { title: string; description: string; start_time: string; end_time: string }[];
  excluded_titles: string[];
  previous_titles: string[];
  mode: "demo" | "ai";
  day_type: DayType;
  preferences: {
    energy: "low" | "medium" | "high";
    budget: "free" | "low" | "flexible";
    place: "anywhere" | "home" | "outside";
    must_dos: { title: string; duration_minutes: number }[];
  };
};
type GenerateReply = { status?: number; body: unknown };

const modes: { dayType: DayType; label: string }[] = [
  { dayType: "lazy", label: "Lazy day" },
  { dayType: "focus", label: "Goal grind" },
  { dayType: "recovery", label: "Recovery" },
  { dayType: "social", label: "Social" },
  { dayType: "errands", label: "Errand blitz" },
  { dayType: "active", label: "Active recovery" },
];

function jsonResponse(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, headers: CORS_HEADERS, body: JSON.stringify(body) });
}

async function mockApi(page: Page, options: {
  aiAvailable?: boolean;
  generate?: (request: GenerateRequest) => GenerateReply;
} = {}) {
  const requests: GenerateRequest[] = [];
  await page.route("**/health", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }
    await jsonResponse(route, { status: "ok", source: "demo", ai_available: options.aiAvailable ?? true });
  });
  await page.route("**/plans/generate", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: CORS_HEADERS });
      return;
    }
    const request = route.request().postDataJSON() as GenerateRequest;
    requests.push(request);
    const reply = options.generate?.(request) ?? {
      body: {
        activities: [{
          title: `AI ${request.day_type}`,
          description: "An idea tailored to this day and your preferences.",
          start_time: request.start_time,
          end_time: request.end_time,
        }],
        source: "ai",
      },
    };
    await jsonResponse(route, reply.body, reply.status);
  });
  return requests;
}

async function prepareAiPlan(page: Page, dayType: DayType, label: string) {
  await page.goto("/");
  await page.getByLabel("From").fill("14:00");
  await page.getByLabel("Until").fill("16:00");
  await page.getByRole("button", { name: new RegExp(label) }).click();
  const aiButton = page.getByRole("button", { name: /AI ideas/ });
  await expect(aiButton).toBeEnabled();
  await aiButton.click();
  await expect(aiButton).toHaveAttribute("aria-pressed", "true");
  return dayType;
}

for (const mode of modes) {
  test(`sends ${mode.dayType} as the AI day type`, async ({ page }) => {
    const requests = await mockApi(page);
    await prepareAiPlan(page, mode.dayType, mode.label);
    await page.getByRole("button", { name: /Make my plan/ }).click();

    await expect(page.locator(".session-mode strong")).toHaveText(mode.label);
    await expect(page.locator(".session-mode small")).toContainText("AI");
    await expect(page.locator(".activity-card h3")).toHaveText(`AI ${mode.dayType}`);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      start_time: "14:00",
      end_time: "16:00",
      locked_activities: [],
      excluded_titles: [],
      previous_titles: [],
      mode: "ai",
      day_type: mode.dayType,
      preferences: { energy: "low", budget: "free", place: "anywhere", must_dos: [] },
    });
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("autopilot-product-v1") ?? "null"));
    expect(saved.session.source).toBe("ai");
  });
}

test("sends preferences and editable durations for up to four must-dos", async ({ page }) => {
  const requests = await mockApi(page);
  await prepareAiPlan(page, "focus", "Goal grind");
  await page.getByRole("button", { name: "+ Add a must-do" }).click();
  await expect(page.getByLabel("Duration for must-do 1 in minutes")).toHaveValue("15");
  await page.getByLabel("Must-do 1").fill("Draft the proposal");
  await page.getByLabel("Duration for must-do 1 in minutes").fill("45");
  await page.getByRole("button", { name: "+ Add a must-do" }).click();
  await page.getByLabel("Must-do 2").fill("Call Sam");
  await page.getByLabel("Duration for must-do 2 in minutes").fill("20");
  await page.locator(".personal-details summary").click();
  await page.getByRole("button", { name: "high", exact: true }).click();
  await page.getByRole("button", { name: "flexible", exact: true }).click();
  await page.getByRole("button", { name: "outside", exact: true }).click();
  await page.getByRole("button", { name: /Make my plan/ }).click();

  await expect(page.locator(".activity-card h3")).toHaveText("AI focus");
  expect(requests).toHaveLength(1);
  expect(requests[0].preferences).toEqual({
    energy: "high",
    budget: "flexible",
    place: "outside",
    must_dos: [
      { title: "Draft the proposal", duration_minutes: 45 },
      { title: "Call Sam", duration_minutes: 20 },
    ],
  });
});

test("shows an explicit AI error and never creates a curated fallback", async ({ page }) => {
  const requests = await mockApi(page, {
    generate: () => ({ status: 422, body: { error: "Must-dos and locked activities cannot fit." } }),
  });
  await prepareAiPlan(page, "social", "Social");
  await page.getByRole("button", { name: /Make my plan/ }).click();

  await expect(page.getByRole("alert")).toHaveText("Must-dos and locked activities cannot fit.");
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({ mode: "ai", day_type: "social" });
  await expect(page.locator(".session-view")).toHaveCount(0);
  await expect(page.locator(".activity-row")).toHaveCount(0);
});

test("curated mode honors the chosen must-do duration without AI availability", async ({ page }) => {
  const requests = await mockApi(page, { aiAvailable: false });
  await page.goto("/");
  await page.getByLabel("From").fill("14:00");
  await page.getByLabel("Until").fill("16:00");
  await expect(page.getByRole("button", { name: /AI ideas/ })).toBeDisabled();
  await expect(page.getByRole("status")).toContainText("Curated plans work on this device.");
  await page.getByRole("button", { name: "+ Add a must-do" }).click();
  await page.getByLabel("Must-do 1").fill("Draft the proposal");
  await page.getByLabel("Duration for must-do 1 in minutes").fill("35");
  await page.getByRole("button", { name: /Make my plan/ }).click();

  const requiredRow = page.locator(".activity-row").filter({ has: page.getByRole("heading", { name: "Draft the proposal" }) });
  await expect(requiredRow).toHaveCount(1);
  await expect(requiredRow.locator(".activity-time time")).toHaveAttribute("dateTime", "14:00");
  await expect(requiredRow.locator(".activity-meta span").nth(1)).toHaveText("35 min");
  expect(requests).toHaveLength(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("autopilot-product-v1") ?? "null"));
  expect(saved.session.source).toBe("curated");
});

test("invalid must-do titles or durations block submission", async ({ page }) => {
  await mockApi(page);
  await page.goto("/");
  const submit = page.getByRole("button", { name: /Make my plan/ });
  await page.getByRole("button", { name: "+ Add a must-do" }).click();
  await expect(submit).toBeDisabled();
  await expect(page.getByText(/title of 1–80 characters/)).toBeVisible();
  await page.getByLabel("Must-do 1").fill("A task");
  await page.getByLabel("Duration for must-do 1 in minutes").fill("481");
  await expect(submit).toBeDisabled();
  await page.getByLabel("Duration for must-do 1 in minutes").fill("15");
  await expect(submit).toBeEnabled();
});
