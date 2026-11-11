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
  checking: { text: "Checking the local API…", tone: "text-foreground" },
  ready: { text: "Local API accepts dev keys.", tone: "text-foreground" },
  refused: { text: "The API refuses dev keys from this origin. Start it with ALLOW_CLIENT_AI_KEYS=1.", tone: "text-destructive" },
  offline: { text: "Local API is not running. Start it with “go run .” in the api folder.", tone: "text-destructive" },
};

function Segmented<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { id: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mono mb-1.5 text-[10px]">{label}</p>
      <div className="flex gap-1.5">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-pressed={value === option.id}
            onClick={() => onChange(option.id)}
            className={cn("mono flex-1 border-[2.5px] border-ink px-1 py-1.5 text-[10px] transition-[translate,box-shadow]", value === option.id ? "translate-x-[3px] translate-y-[3px] bg-fill-cool" : "bg-paper shadow-[3px_3px_0_var(--ink)] hover:-translate-x-px hover:-translate-y-px")}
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
          className="brut-btn h-11 gap-2 pl-3 pr-3.5"
        >
          <KeyRound className="size-4" aria-hidden="true" />
          <span className="text-xs">{hasKey ? `${claudeModelLabel(settings.model)} · ${settings.effort}` : "Claude key"}</span>
          <span aria-hidden="true" className={cn("size-2.5 border-2 border-ink", hasKey ? "bg-hot" : "bg-paper")} />
        </Button>
      </MorphPopoverTrigger>
      <MorphPopoverContent side="top" align="end" sideOffset={14} radius={0} shadow={false} className="dev-popover brut-pop w-[20rem] p-4">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <p className="disp text-2xl">Claude API</p>
            <p className="mt-1 text-xs font-medium">Powers AI ideas through the local API.</p>
          </div>
          <span className="dev-chip">Dev</span>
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
            classNames={{ label: "mono px-0 text-[10px]", field: "brut-field h-9", input: "text-sm" }}
          />
          <Button type="submit" size="sm" className="brut-btn h-9" disabled={!draft.trim()}>Save</Button>
        </form>

        <div className="mt-3 grid gap-3">
          <Segmented label="Model" options={CLAUDE_MODELS} value={settings.model as (typeof CLAUDE_MODELS)[number]["id"]} onChange={(model) => saveDevAi({ ...settings, model })} />
          <Segmented label="Effort" options={CLAUDE_EFFORTS.map((effort) => ({ id: effort, label: effort }))} value={settings.effort} onChange={(effort) => saveDevAi({ ...settings, effort })} />
        </div>

        <p role="status" className={cn("mt-3 flex items-start gap-1.5 text-[11px] leading-snug", STATUS[status].tone)}>
          {status === "checking" ? <LoaderCircle className="mt-px size-3.5 shrink-0 animate-spin" aria-hidden="true" /> : status === "ready" ? <Check className="mt-px size-3.5 shrink-0" aria-hidden="true" /> : <CircleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />}
          <span>{STATUS[status].text}{ready ? " Choose AI ideas in the planner." : ""}</span>
        </p>

        <div className="mt-3 flex items-center justify-between gap-2 border-t-[3px] border-dashed border-ink pt-3">
          <p className="text-[11px] font-medium leading-snug">Saved in this browser only. Sent to your local API, which forwards it to Anthropic.</p>
          <Button variant="outline" size="sm" className="brut-btn shrink-0" disabled={!hasKey && settings.model === DEFAULT_DEV_AI.model && settings.effort === DEFAULT_DEV_AI.effort} onClick={() => saveDevAi(DEFAULT_DEV_AI)}>
            Reset
          </Button>
        </div>
      </MorphPopoverContent>
    </MorphPopover>
  );
}
