import { useSyncExternalStore } from "react";
import { DEV_TOOLS } from "./dev-tools";

export type ClaudeEffort = "low" | "medium" | "high" | "xhigh" | "max";
export type DevAiSettings = { apiKey: string; model: string; effort: ClaudeEffort };

export const CLAUDE_MODELS = [
  { id: "claude-haiku-5-5", label: "Haiku 5.5" },
  { id: "claude-sonnet-5-5", label: "Sonnet 5.5" },
  { id: "claude-opus-5-5", label: "Opus 5.5" },
] as const;
export const CLAUDE_EFFORTS: readonly ClaudeEffort[] = ["low", "medium", "high", "xhigh", "max"];
export const DEFAULT_DEV_AI: DevAiSettings = { apiKey: "", model: CLAUDE_MODELS[0].id, effort: "high" };

const STORAGE_KEY = "autopilot-dev-claude-v1";
const CHANGE_EVENT = "autopilot-dev-ai-change";
const MODEL_PATTERN = /^[a-z0-9][a-z0-9.-]{0,99}$/;

let cache: { raw: string | null; value: DevAiSettings } = { raw: null, value: DEFAULT_DEV_AI };

function parse(raw: string | null): DevAiSettings {
  if (!raw) return DEFAULT_DEV_AI;
  try {
    const value = JSON.parse(raw) as Partial<DevAiSettings>;
    return {
      apiKey: typeof value.apiKey === "string" ? value.apiKey.trim() : "",
      model: typeof value.model === "string" && MODEL_PATTERN.test(value.model) ? value.model : DEFAULT_DEV_AI.model,
      effort: CLAUDE_EFFORTS.includes(value.effort as ClaudeEffort) ? (value.effort as ClaudeEffort) : DEFAULT_DEV_AI.effort,
    };
  } catch {
    return DEFAULT_DEV_AI;
  }
}

/** Current dev Claude settings. Stable object identity between changes. */
export function readDevAi(): DevAiSettings {
  if (!DEV_TOOLS || typeof window === "undefined") return DEFAULT_DEV_AI;
  let raw: string | null = null;
  try { raw = localStorage.getItem(STORAGE_KEY); } catch { /* storage unavailable */ }
  if (raw !== cache.raw) cache = { raw, value: parse(raw) };
  return cache.value;
}

export function saveDevAi(next: DevAiSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...next, apiKey: next.apiKey.trim() }));
  } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function subscribeDevAi(onChange: () => void) {
  const onStorage = (event: StorageEvent) => { if (event.key === STORAGE_KEY) onChange(); };
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

export function useDevAi(): DevAiSettings {
  return useSyncExternalStore(subscribeDevAi, readDevAi, () => DEFAULT_DEV_AI);
}

/** Headers that route an AI request through the developer's Claude key. */
export function devAiHeaders(): Record<string, string> {
  const settings = readDevAi();
  if (!settings.apiKey) return {};
  return { "X-Claude-Api-Key": settings.apiKey, "X-Claude-Model": settings.model, "X-Claude-Effort": settings.effort };
}

export const claudeModelLabel = (model: string) => CLAUDE_MODELS.find((item) => item.id === model)?.label ?? model;
export const maskKey = (key: string) => (key.length > 14 ? `${key.slice(0, 10)}…${key.slice(-4)}` : "•".repeat(key.length));
