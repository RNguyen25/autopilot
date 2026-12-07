import { normalizeActivityTitle, type DayMode } from "./local-planner";
import type { Preferences } from "./product-types";
import { devAiHeaders } from "./dev-ai";

export type Activity = {
  title: string;
  description: string;
  start_time: string;
  end_time: string;
};

export type PlanMode = "demo" | "ai";

export type PlanResult = {
  activities: Activity[];
  source: PlanMode;
};

export type ApiHealth = {
  status: "ok";
  source: PlanMode;
  ai_available: boolean;
  /** Whether this origin may send a developer Claude key (dev panel). */
  client_ai_keys: boolean;
};

export type PlanApiErrorKind = "network" | "timeout" | "server" | "response" | "aborted";

export class PlanApiError extends Error {
  constructor(
    message: string,
    readonly kind: PlanApiErrorKind,
    readonly statusCode?: number,
  ) {
    super(message);
    this.name = "PlanApiError";
  }
}

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8080").replace(/\/+$/, "");
const HEALTH_TIMEOUT_MS = 5_000;
const PLAN_TIMEOUT_MS = 30_000;
const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

type GeneratePlanOptions = {
  startTime: string;
  endTime: string;
  lockedActivities: Activity[];
  excludedTitles: string[];
  previousTitles?: string[];
  mode: PlanMode;
  dayType?: DayMode;
  preferences?: Omit<Preferences, "day_type">;
  personalization?: { favorite_titles: string[]; avoided_titles: string[]; notes?: string[] };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function minutes(time: string): number {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}

function isPlanMode(value: unknown): value is PlanMode {
  return value === "demo" || value === "ai";
}

function errorMessage(value: unknown, fallback: string): string {
  if (!isRecord(value)) return fallback;
  const message = value.error ?? value.message;
  return typeof message === "string" && message.trim() ? message.trim() : fallback;
}

async function requestJson(
  path: string,
  init: RequestInit,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ response: Response; body: unknown }> {
  const controller = new AbortController();
  let timedOut = false;
  const timeout = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const relayAbort = () => controller.abort();

  if (signal?.aborted) relayAbort();
  else signal?.addEventListener("abort", relayAbort, { once: true });

  try {
    let response: Response;
    try {
      response = await fetch(`${API_URL}${path}`, { ...init, signal: controller.signal });
    } catch (cause) {
      if (timedOut) throw new PlanApiError("The plan service took too long to respond.", "timeout");
      if (signal?.aborted) throw new PlanApiError("The request was cancelled.", "aborted");
      if (cause instanceof TypeError) {
        throw new PlanApiError("The plan service can’t be reached. Check that the API is running.", "network");
      }
      throw new PlanApiError("The plan service request failed. Try again.", "network");
    }

    try {
      const body: unknown = await response.json();
      return { response, body };
    } catch {
      if (timedOut) throw new PlanApiError("The plan service took too long to respond.", "timeout");
      if (signal?.aborted) throw new PlanApiError("The request was cancelled.", "aborted");
      if (controller.signal.aborted) {
        throw new PlanApiError("The plan service request was cancelled.", "aborted");
      }
      throw new PlanApiError("The plan service sent an unreadable response. Try again.", "response", response.status);
    }
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", relayAbort);
  }

}

export async function getApiHealth(signal?: AbortSignal): Promise<ApiHealth> {
  const { response, body } = await requestJson("/health", { cache: "no-store" }, HEALTH_TIMEOUT_MS, signal);
  if (!response.ok) {
    throw new PlanApiError(errorMessage(body, "The plan service health check failed."), "server", response.status);
  }
  if (!isRecord(body) || body.status !== "ok" || !isPlanMode(body.source) || typeof body.ai_available !== "boolean") {
    throw new PlanApiError("The plan service returned an unexpected health response.", "response", response.status);
  }
  return { status: "ok", source: body.source, ai_available: body.ai_available, client_ai_keys: body.client_ai_keys === true };
}

function validateActivities(value: unknown, startTime: string, endTime: string): Activity[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new PlanApiError("The plan service returned an empty plan. Try again.", "response");
  }

  const activities = value.map((item): Activity => {
    if (
      !isRecord(item) ||
      typeof item.title !== "string" ||
      !item.title.trim() ||
      typeof item.description !== "string" ||
      !item.description.trim() ||
      typeof item.start_time !== "string" ||
      !TIME_PATTERN.test(item.start_time) ||
      typeof item.end_time !== "string" ||
      !TIME_PATTERN.test(item.end_time)
    ) {
      throw new PlanApiError("The plan service returned an invalid activity. Try again.", "response");
    }
    if (minutes(item.end_time) <= minutes(item.start_time)) {
      throw new PlanApiError("The plan service returned an activity with invalid times. Try again.", "response");
    }
    return {
      title: item.title.trim(),
      description: item.description.trim(),
      start_time: item.start_time,
      end_time: item.end_time,
    };
  });

  let cursor = startTime;
  for (const activity of activities) {
    if (activity.start_time !== cursor) {
      throw new PlanApiError("The plan service returned a plan with a gap or overlap. Try again.", "response");
    }
    cursor = activity.end_time;
  }
  if (cursor !== endTime) {
    throw new PlanApiError("The plan service didn’t fill the full time block. Try again.", "response");
  }

  return activities;
}

export async function generatePlan(options: GeneratePlanOptions, signal?: AbortSignal): Promise<PlanResult> {
  const { startTime, endTime, lockedActivities, excludedTitles, previousTitles = [], mode } = options;
  const { response, body } = await requestJson(
    "/plans/generate",
    {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(mode === "ai" ? devAiHeaders() : {}) },
      body: JSON.stringify({
        start_time: startTime,
        end_time: endTime,
        locked_activities: lockedActivities,
        excluded_titles: excludedTitles,
        previous_titles: previousTitles,
        mode,
        day_type: options.dayType ?? "lazy",
        preferences: options.preferences,
        personalization: options.personalization,
      }),
    },
    PLAN_TIMEOUT_MS,
    signal,
  );

  if (!response.ok) {
    throw new PlanApiError(errorMessage(body, "We couldn’t make a plan. Try again."), "server", response.status);
  }
  if (!isRecord(body) || !isPlanMode(body.source)) {
    throw new PlanApiError("The plan service returned an unexpected plan response. Try again.", "response", response.status);
  }
  if (body.source !== mode) {
    throw new PlanApiError(`The plan service returned ${body.source} mode while ${mode} mode was selected.`, "response", response.status);
  }

  const activities = validateActivities(body.activities, startTime, endTime);
  for (const locked of lockedActivities) {
    if (!activities.some((activity) =>
      activity.title === locked.title &&
      activity.description === locked.description &&
      activity.start_time === locked.start_time &&
      activity.end_time === locked.end_time
    )) {
      throw new PlanApiError("The plan service changed an activity you locked. Try again.", "response", response.status);
    }
  }

  for (const mustDo of options.preferences?.must_dos ?? []) {
    if (!activities.some(activity => normalizeActivityTitle(activity.title) === normalizeActivityTitle(mustDo.title) && minutes(activity.end_time)-minutes(activity.start_time) === mustDo.duration_minutes)) {
      throw new PlanApiError("The plan service did not preserve a must-do and its duration. Try again.", "response", response.status);
    }
  }
  return { activities, source: body.source };
}
