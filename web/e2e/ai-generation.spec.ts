import { expect, test, type Page, type Route } from "@playwright/test";
import { generateLocalPlan, normalizeActivityTitle, timeToMinutes, type DayMode } from "../src/lib/local-planner";
import { fitRemaining, type ReflowItem } from "../src/lib/adaptive-plan";
import type { Activity, PlanMode } from "../src/lib/plans";
import type { Preferences, Session } from "../src/lib/product-types";

const WEB_PORT = process.env.E2E_WEB_PORT ?? "3003";
const CORS_HEADERS = {
  "access-control-allow-origin": `http://127.0.0.1:${WEB_PORT}`,
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type",
  "content-type": "application/json",
};

type DayType = DayMode;
type GenerateRequest = {
  start_time: string;
  end_time: string;
  locked_activities: Activity[];
  excluded_titles: string[];
  previous_titles: string[];
  mode: PlanMode;
  day_type: DayType;
  preferences: Omit<Preferences, "day_type">;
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

function addMinutes(time: string, duration: number) {
  const [hours, minutes] = time.split(":").map(Number);
  const total = hours * 60 + minutes + duration;
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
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
    const reply: GenerateReply = options.generate?.(request) ?? (() => {
      const activities: Activity[] = [];
      let cursor = request.start_time;
      for (const mustDo of request.preferences.must_dos) {
        const next = addMinutes(cursor, mustDo.duration_minutes);
        activities.push({ title: mustDo.title, description: "A required activity from your preferences.", start_time: cursor, end_time: next });
        cursor = next;
      }
      if (cursor < request.end_time) {
        activities.push({ title: `AI ${request.day_type}`, description: "An idea tailored to this day and your preferences.", start_time: cursor, end_time: request.end_time });
      }
      return { body: { activities, source: "ai" } };
    })();
    await jsonResponse(route, reply.body, reply.status);
  });
  return requests;
}

async function prepareAiPlan(page: Page, label: string) {
  await page.goto("/plan");
  await page.getByLabel("From", { exact: true }).fill("14:00");
  await page.getByLabel("Until", { exact: true }).fill("16:00");
  await page.getByRole("button", { name: new RegExp(label) }).click();
  const aiButton = page.getByRole("button", { name: /AI ideas/ });
  await expect(aiButton).toBeEnabled();
  await aiButton.click();
  await expect(aiButton).toHaveAttribute("aria-pressed", "true");
}

for (const mode of modes) {
  test(`sends ${mode.dayType} as the AI day type`, async ({ page }) => {
    const requests = await mockApi(page);
    await prepareAiPlan(page, mode.label);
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
  await prepareAiPlan(page, "Goal grind");
  await page.getByRole("button", { name: "+ Add a must-do" }).click();
  await expect(page.getByLabel("Duration for must-do 1 in minutes")).toHaveValue("15");
  await page.getByLabel("Must-do 1", { exact: true }).fill("Draft the proposal");
  await page.getByLabel("Duration for must-do 1 in minutes").fill("45");
  await page.getByRole("button", { name: "+ Add a must-do" }).click();
  await page.getByLabel("Must-do 2", { exact: true }).fill("Call Sam");
  await page.getByLabel("Duration for must-do 2 in minutes").fill("20");
  await page.locator(".personal-details summary").click();
  await page.getByRole("button", { name: "high", exact: true }).click();
  await page.getByRole("button", { name: "flexible", exact: true }).click();
  await page.getByRole("button", { name: "outside", exact: true }).click();
  await page.getByRole("button", { name: /Make my plan/ }).click();

  await expect(page.locator(".activity-card h3")).toHaveText(["Draft the proposal", "Call Sam", "AI focus"]);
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
  await prepareAiPlan(page, "Social");
  await page.getByRole("button", { name: /Make my plan/ }).click();

  await expect(page.locator('.error[role="alert"]')).toHaveText("Must-dos and locked activities cannot fit.");
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({ mode: "ai", day_type: "social" });
  await expect(page.locator(".session-view")).toHaveCount(0);
  await expect(page.locator(".activity-row")).toHaveCount(0);
});

test("curated mode honors the chosen must-do duration without AI availability", async ({ page }) => {
  const requests = await mockApi(page, { aiAvailable: false });
  await page.goto("/plan");
  await page.getByLabel("From", { exact: true }).fill("14:00");
  await page.getByLabel("Until", { exact: true }).fill("16:00");
  await expect(page.getByRole("button", { name: /AI ideas/ })).toBeDisabled();
  await expect(page.getByRole("status")).toContainText("Curated plans work on this device.");
  await page.getByRole("button", { name: "+ Add a must-do" }).click();
  await page.getByLabel("Must-do 1", { exact: true }).fill("Draft the proposal");
  await page.getByLabel("Duration for must-do 1 in minutes").fill("35");
  await page.getByRole("button", { name: /Make my plan/ }).click();

  const requiredRow = page.locator(".activity-row").filter({ has: page.getByRole("heading", { name: "Draft the proposal" }) });
  await expect(requiredRow).toHaveCount(1);
  const requiredStart = timeToMinutes((await requiredRow.locator(".activity-time time").getAttribute("datetime"))!);
  expect(requiredStart).toBeGreaterThanOrEqual(14*60);
  expect(requiredStart+35).toBeLessThanOrEqual(16*60);
  await expect(requiredRow.locator(".activity-meta span").nth(1)).toHaveText("35 min");
  expect(requests).toHaveLength(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("autopilot-product-v1") ?? "null"));
  expect(saved.session.source).toBe("curated");
});

test("invalid must-do titles or durations block submission", async ({ page }) => {
  await mockApi(page);
  await page.goto("/plan");
  const submit = page.getByRole("button", { name: /Make my plan/ });
  await page.getByRole("button", { name: "+ Add a must-do" }).click();
  await expect(submit).toBeDisabled();
  await expect(page.getByText(/title of 1–120 characters/)).toBeVisible();
  await page.getByLabel("Must-do 1", { exact: true }).fill("A task");
  await page.getByLabel("Duration for must-do 1 in minutes").fill("481");
  await expect(submit).toBeDisabled();
  await page.getByLabel("Duration for must-do 1 in minutes").fill("15");
  await expect(submit).toBeEnabled();
});

test("keeps the selected AI engine across day-type changes and reload", async ({ page }) => {
  const requests = await mockApi(page);
  await page.goto("/plan");
  const aiButton = page.getByRole("button", { name: /AI ideas/ });
  await expect(aiButton).toBeEnabled();
  await aiButton.click();
  await page.getByRole("button", { name: /Recovery Reset gently/ }).click();
  await expect(aiButton).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("autopilot-product-v1") ?? "null");
    return saved?.engine;
  })).toBe("ai");

  await page.reload();
  const restoredAiButton = page.getByRole("button", { name: /AI ideas/ });
  await expect(restoredAiButton).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: /Active recovery Move lightly/ }).click();
  await expect(restoredAiButton).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("From", { exact: true }).fill("14:00");
  await page.getByLabel("Until", { exact: true }).fill("16:00");
  await page.getByRole("button", { name: /Make my plan/ }).click();

  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({ mode: "ai", day_type: "active" });
});

test("restores the engine from a saved session before an unsaved preference", async ({ page }) => {
  await mockApi(page);
  const session: Session = {
    id: "saved-curated-plan",
    createdAt: 1,
    mode: "lazy",
    start: "14:00",
    end: "14:30",
    source: "curated",
    phase: "review",
    items: [{ id: "saved-item", title: "Saved activity", description: "A saved plan.", start_time: "14:00", end_time: "14:30", locked: false, status: "pending" }],
    priorities: "",
    budget: "free",
    energy: "low",
  };
  await page.addInitScript((saved) => localStorage.setItem("autopilot-product-v1", JSON.stringify({ session: saved, history: [saved], engine: "ai" })), session);
  await page.goto("/plan");
  await expect(page.getByRole("heading", { name: "Saved activity", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /New plan/ }).click();

  await expect(page.getByRole("button", { name: /AI ideas/ })).toHaveAttribute("aria-pressed", "false");
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("autopilot-product-v1") ?? "null")?.engine)).toBe("curated");
});

test("curated placement backtracks around a lock and counts a matching must-do once", () => {
  const locked = {
    title: "Call—Sam",
    description: "A booked call.",
    start_time: "14:50",
    end_time: "15:20",
  };
  const activities = generateLocalPlan({
    mode: "lazy",
    startTime: "14:00",
    endTime: "16:00",
    seed: 0,
    lockedActivities: [locked],
    mustDos: [
      { title: "Draft proposal", duration_minutes: 40 },
      { title: "Build slides", duration_minutes: 50 },
      { title: "Call Sam", duration_minutes: 30 },
    ],
  });

  expect(activities.map(({ title, start_time, end_time }) => ({ title, start_time, end_time }))).toEqual([
    { title: "Build slides", start_time: "14:00", end_time: "14:50" },
    { title: "Call—Sam", start_time: "14:50", end_time: "15:20" },
    { title: "Draft proposal", start_time: "15:20", end_time: "16:00" },
  ]);
  expect(activities.filter((item) => normalizeActivityTitle(item.title) === normalizeActivityTitle("Call Sam"))).toHaveLength(1);
  expect(activities[0].start_time).toBe("14:00");
  expect(activities.at(-1)?.end_time).toBe("16:00");
});

test("renaming a required activity updates its preference and preserves one renamed lock on regeneration", async ({ page }) => {
  const requests = await mockApi(page, {
    generate: (request) => {
      if (request.locked_activities.length > 0) {
        const locked = request.locked_activities;
        return {
          body: {
            activities: [
              ...locked,
              {
                title: "Regenerated focus block",
                description: "A fresh idea for the remaining time.",
                start_time: locked.at(-1)?.end_time ?? request.start_time,
                end_time: request.end_time,
              },
            ],
            source: "ai",
          },
        };
      }

      const required = request.preferences.must_dos[0];
      return {
        body: {
          activities: [
            {
              title: required?.title ?? "Unexpected missing must-do",
              description: "The required activity from the request.",
              start_time: request.start_time,
              end_time: "14:30",
            },
            {
              title: "Optional pause",
              description: "A flexible activity.",
              start_time: "14:30",
              end_time: request.end_time,
            },
          ],
          source: "ai",
        },
      };
    },
  });
  await prepareAiPlan(page, "Goal grind");
  await page.getByRole("button", { name: "+ Add a must-do" }).click();
  await page.getByLabel("Must-do 1", { exact: true }).fill("Draft proposal");
  await page.getByLabel("Duration for must-do 1 in minutes").fill("30");
  await page.getByRole("button", { name: /Make my plan/ }).click();

  const optionalRow = page.locator(".activity-row").filter({ has: page.getByRole("heading", { name: "Optional pause", exact: true }) });
  await optionalRow.getByRole("button", { name: /Edit/ }).click();
  await page.getByLabel("Activity", { exact: true }).fill("Draft proposal");
  await page.getByRole("button", { name: /Save changes/ }).click();
  await expect(page.getByRole("dialog").locator('.error[role="alert"]')).toHaveText("Another activity already uses that title.");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  const requiredRow = page.locator(".activity-row").filter({ has: page.getByRole("heading", { name: "Draft proposal", exact: true }) });
  await requiredRow.getByRole("button", { name: /Edit/ }).click();
  await page.getByLabel("Activity", { exact: true }).fill("Optional pause");
  await page.getByRole("button", { name: /Save changes/ }).click();
  await expect(page.getByRole("dialog").locator('.error[role="alert"]')).toHaveText("Another activity already uses that title.");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await requiredRow.getByRole("button", { name: /Edit/ }).click();
  await page.getByLabel("Activity", { exact: true }).fill("Prepare proposal");
  await page.getByRole("dialog").getByRole("textbox", { name: "Details", exact: true }).fill("Prepare the proposal draft.");
  await page.getByRole("button", { name: /Save changes/ }).click();

  await expect.poll(() => page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem("autopilot-product-v1") ?? "null");
    return { mustDos: saved?.session?.mustDos, priorities: saved?.session?.priorities };
  })).toEqual({
    mustDos: [{ title: "Prepare proposal", duration_minutes: 30 }],
    priorities: "Prepare proposal",
  });
  await page.getByRole("button", { name: "Regenerate unlocked" }).click();

  await expect.poll(() => requests.length).toBe(2);
  expect(requests[1].preferences.must_dos).toEqual([{ title: "Prepare proposal", duration_minutes: 30 }]);
  expect(requests[1].preferences.must_dos.some((item) => item.title === "Draft proposal")).toBe(false);
  expect(requests[1].locked_activities).toEqual([{
    title: "Prepare proposal",
    description: "Prepare the proposal draft.",
    start_time: "14:00",
    end_time: "14:30",
  }]);
  expect(requests[1].locked_activities.some((item) => item.title === "Draft proposal")).toBe(false);
  await expect(page.locator(".activity-row").filter({ has: page.getByRole("heading", { name: "Prepare proposal", exact: true }) })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Draft proposal", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Regenerated focus block", exact: true })).toHaveCount(1);
});

test("fitRemaining preserves must-do and locked durations and rejects less than their combined time", () => {
  const items: ReflowItem[] = [
    { id: "required", title: "Draft proposal", description: "Required work.", start_time: "14:00", end_time: "14:25", locked: false, status: "pending" },
    { id: "locked", title: "Booked call", description: "A fixed appointment.", start_time: "14:25", end_time: "14:55", locked: true, status: "pending" },
    { id: "optional-one", title: "Optional one", description: "Flexible.", start_time: "14:55", end_time: "15:25", locked: false, status: "pending" },
    { id: "optional-two", title: "Optional two", description: "Flexible.", start_time: "15:25", end_time: "15:50", locked: false, status: "pending" },
  ];

  const mustDos = [{ title: "Draft proposal", duration_minutes: 35 }];
  const result = fitRemaining(items, "14:00", 80, ["Draft proposal"], mustDos);
  expect(result.items.map(({ id, start_time, end_time }) => ({ id, start_time, end_time }))).toEqual([
    { id: "required", start_time: "14:00", end_time: "14:35" },
    { id: "locked", start_time: "14:35", end_time: "15:05" },
    { id: "optional-one", start_time: "15:05", end_time: "15:20" },
  ]);
  expect(result.dropped).toEqual(["Optional two"]);
  expect(result.end).toBe("15:20");
  expect(() => fitRemaining(items, "14:00", 64, ["Draft proposal"], mustDos)).toThrow(/too short for your must-do durations and locked activities/i);
  const onlyFixed = fitRemaining(items.slice(0, 2), "14:00", 80, ["Draft proposal"], mustDos);
  expect(onlyFixed.end).toBe("15:05");
  expect(onlyFixed.items.map((item) => item.end_time)).toEqual(["14:35", "15:05"]);
});

test("editing a required title cannot restore an excluded activity or drop the requirement", async ({ page }) => {
  const requests = await mockApi(page, {
    generate: (request) => {
      if (request.excluded_titles.some((title) => normalizeActivityTitle(title) === normalizeActivityTitle("Read"))) {
        const activities = [...request.locked_activities];
        let cursor = activities.at(-1)?.end_time ?? request.start_time;
        for (const required of request.preferences.must_dos) {
          if (activities.some((activity) => normalizeActivityTitle(activity.title) === normalizeActivityTitle(required.title))) continue;
          const next = addMinutes(cursor, required.duration_minutes);
          activities.push({ title: required.title, description: "A required activity.", start_time: cursor, end_time: next });
          cursor = next;
        }
        if (cursor < request.end_time) activities.push({ title: "Fresh idea", description: "A new flexible idea.", start_time: cursor, end_time: request.end_time });
        return {
          body: {
            activities,
            source: "ai",
          },
        };
      }
      return {
        body: {
          activities: [
            { title: "Call friend", description: "A required activity.", start_time: "14:00", end_time: "14:30" },
            { title: "Read", description: "A flexible activity.", start_time: "14:30", end_time: "16:00" },
          ],
          source: "ai",
        },
      };
    },
  });
  await prepareAiPlan(page, "Social");
  await page.getByRole("button", { name: "+ Add a must-do" }).click();
  await page.getByLabel("Must-do 1", { exact: true }).fill("Call friend");
  await page.getByLabel("Duration for must-do 1 in minutes").fill("30");
  await page.getByRole("button", { name: /Make my plan/ }).click();

  const readRow = page.locator(".activity-row").filter({ has: page.getByRole("heading", { name: "Read", exact: true }) });
  await readRow.getByRole("button", { name: /Swap/ }).click();
  await expect(page.getByRole("heading", { name: "Fresh idea", exact: true })).toBeVisible();
  const requiredRow = page.locator(".activity-row").filter({ has: page.getByRole("heading", { name: "Call friend", exact: true }) });
  await requiredRow.getByRole("button", { name: /Edit/ }).click();
  await page.getByLabel("Activity", { exact: true }).fill("Read");
  await page.getByRole("button", { name: /Save changes/ }).click();
  await expect(page.getByRole("dialog").locator('.error[role="alert"]')).toHaveText("That title was already excluded from this plan. Choose a different title.");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();

  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("autopilot-product-v1") ?? "null")?.session?.mustDos)).toEqual([{ title: "Call friend", duration_minutes: 30 }]);
  await page.getByRole("button", { name: "Regenerate unlocked" }).click();
  await expect.poll(() => requests.length).toBe(3);
  expect(requests[2].preferences.must_dos).toEqual([{ title: "Call friend", duration_minutes: 30 }]);
  expect(requests[2].excluded_titles).toContain("Read");
  await expect(page.getByRole("heading", { name: "Call friend", exact: true })).toHaveCount(1);
});

test("required activities cannot be swapped out of a plan", async ({ page }) => {
  await mockApi(page, {
    generate: (request) => {
      const required = request.preferences.must_dos[0];
      return {
        body: {
          activities: [
            { title: required?.title ?? "Missing required activity", description: "Required.", start_time: "14:00", end_time: "14:30" },
            { title: "Optional pause", description: "Flexible.", start_time: "14:30", end_time: "16:00" },
          ],
          source: "ai",
        },
      };
    },
  });
  await prepareAiPlan(page, "Goal grind");
  await page.getByRole("button", { name: "+ Add a must-do" }).click();
  await page.getByLabel("Must-do 1", { exact: true }).fill("Draft proposal");
  await page.getByLabel("Duration for must-do 1 in minutes").fill("30");
  await page.getByRole("button", { name: /Make my plan/ }).click();

  const requiredRow = page.locator(".activity-row").filter({ has: page.getByRole("heading", { name: "Draft proposal", exact: true }) });
  const optionalRow = page.locator(".activity-row").filter({ has: page.getByRole("heading", { name: "Optional pause", exact: true }) });
  await expect(requiredRow.getByRole("button", { name: /Swap/ })).toBeDisabled();
  await expect(optionalRow.getByRole("button", { name: /Swap/ })).toBeEnabled();
});

test("normalizes dotted capital I the same as plain capital I", () => {
  expect(normalizeActivityTitle("İ")).toBe(normalizeActivityTitle("I"));
});
