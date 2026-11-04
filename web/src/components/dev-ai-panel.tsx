"use client";

import { useState, type FormEvent } from "react";
import { Check, CircleAlert, KeyRound, LoaderCircle } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { Input } from "@/components/motion/input";
import { MorphPopover, MorphPopoverContent, MorphPopoverTrigger } from "@/components/motion/popover-morph";
import { CLAUDE_EFFORTS, CLAUDE_MODELS, DEFAULT_DEV_AI, claudeModelLabel, maskKey, saveDevAi, useDevAi } from "@/lib/dev-ai";
import { getApiHealth } from "@/lib/plans";
import { cn } from "@/lib/utils";

type ApiStatus = "checking" | "ready" | "refused" | "offline";

const STATUS: Record<ApiStatus, { text: string; tone: string }> = {
  checking: { text: "Checking the local API…", tone: "text-muted-foreground" },
  ready: { text: "Local API accepts dev keys.", tone: "text-foreground" },
  refused: { text: "The API refuses dev keys from this origin. Start it with ALLOW_CLIENT_AI_KEYS=1.", tone: "text-destructive" },
  offline: { text: "Local API is not running. Start it with “go run .” in the api folder.", tone: "text-destructive" },
};

function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { id: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
      <div className="flex gap-0.5 rounded-md border border-border bg-muted p-0.5">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={value === option.id}
            onClick={() => onChange(option.id)}
            className={cn("flex-1 rounded-sm px-1.5 py-1.5 text-[11px] font-semibold transition-colors", value === option.id ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Dev-only panel for routing "AI ideas" through the developer's own Claude key. */
export function DevAiPanel() {
  const settings = useDevAi();
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<ApiStatus>("checking");
  const hasKey = settings.apiKey !== "";

  function checkApi() {
    setStatus("checking");
    void getApiHealth()
      .then((health) => setStatus(health.client_ai_keys ? "ready" : "refused"))
      .catch(() => setStatus("offline"));
  }

  function saveKey(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft.trim()) return;
    saveDevAi({ ...settings, apiKey: draft.trim() });
    setDraft("");
    checkApi();
  }

  const ready = hasKey && status === "ready";

  return (
    <MorphPopover onOpenChange={(open) => { if (open) checkApi(); }}>
      <MorphPopoverTrigger>
        <Button
          variant="secondary"
          aria-label={`Claude API dev settings: ${hasKey ? `${claudeModelLabel(settings.model)}, ${settings.effort} effort` : "no key"}`}
          className="h-11 gap-2 rounded-md pl-3 pr-3.5 shadow-lg shadow-black/10 backdrop-blur"
        >
          <KeyRound className="size-4" aria-hidden="true" />
          <span className="text-xs font-semibold">{hasKey ? `${claudeModelLabel(settings.model)} · ${settings.effort}` : "Claude key"}</span>
          <span aria-hidden="true" className={cn("size-2 rounded-[2px]", hasKey ? "bg-highlight" : "bg-foreground/25")} />
        </Button>
      </MorphPopoverTrigger>
      <MorphPopoverContent side="top" align="end" sideOffset={10} radius={8} className="dev-popover w-[20rem] border border-border bg-popover p-4 text-popover-foreground">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">Claude API</p>
            <p className="text-xs text-muted-foreground">Powers AI ideas through the local API.</p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-sm bg-muted px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Dev</span>
        </div>

        <form onSubmit={saveKey} className="flex items-end gap-2">
          <Input
            label={hasKey ? "Replace API key" : "API key"}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={hasKey ? maskKey(settings.apiKey) : "sk-ant-…"}
            value={draft}
            onChange={setDraft}
            className="min-w-0 flex-1"
            classNames={{ label: "px-0 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground", field: "h-9 rounded-md bg-background", input: "text-sm" }}
          />
          <Button type="submit" size="sm" className="h-9 rounded-md" disabled={!draft.trim()}>Save</Button>
        </form>

        <div className="mt-3 grid gap-3">
          <Segmented label="Model" options={CLAUDE_MODELS} value={settings.model as (typeof CLAUDE_MODELS)[number]["id"]} onChange={(model) => saveDevAi({ ...settings, model })} />
          <Segmented label="Effort" options={CLAUDE_EFFORTS.map((effort) => ({ id: effort, label: effort }))} value={settings.effort} onChange={(effort) => saveDevAi({ ...settings, effort })} />
        </div>

        <p role="status" className={cn("mt-3 flex items-start gap-1.5 text-[11px] leading-snug", STATUS[status].tone)}>
          {status === "checking" ? <LoaderCircle className="mt-px size-3.5 shrink-0 animate-spin" aria-hidden="true" /> : status === "ready" ? <Check className="mt-px size-3.5 shrink-0 text-highlight" aria-hidden="true" /> : <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />}
          <span>{STATUS[status].text}{ready ? " Choose AI ideas in the planner." : ""}</span>
        </p>

        <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
          <p className="text-[10px] leading-snug text-muted-foreground">Saved in this browser only. Sent to your local API, which forwards it to Anthropic.</p>
          <Button variant="outline" size="sm" className="shrink-0 rounded-md" disabled={!hasKey && settings.model === DEFAULT_DEV_AI.model && settings.effort === DEFAULT_DEV_AI.effort} onClick={() => saveDevAi(DEFAULT_DEV_AI)}>
            Reset
          </Button>
        </div>
      </MorphPopoverContent>
    </MorphPopover>
  );
}
