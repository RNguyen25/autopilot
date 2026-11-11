import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { STAGE_LABEL, dateLabel, modeOf, timeLabel } from "@/lib/post-templates";
import type { PostCard, PostKind, PostStage, PostTemplate } from "@/lib/social-api";

const STAMP_WORD: Record<PostStage, string> = { planned: "Planned", progress: "On it", complete: "Done" };
const POSTER_COLORS = ["var(--hot)", "var(--paper)", "var(--cool)", "var(--pop)"];

export type TemplateProps = { kind: PostKind; stage: PostStage; template: PostTemplate; card: PostCard; className?: string };

/** A one-line description of what a template card shows, for screen readers. */
export function cardSummary({ kind, stage, card }: Omit<TemplateProps, "template">) {
  const mode = modeOf(card.mode);
  return `${kind === "day" ? "Day" : mode.name}, ${STAGE_LABEL[stage].toLowerCase()}: ${card.done} of ${card.total} done, ${timeLabel(kind, card)}, ${dateLabel(card)}${card.current ? `, now ${card.current}` : ""}${card.fit ? `, fit ${card.fit} of 5` : ""}.`;
}

/**
 * The automatic post templates. Rendered from the card data rather than baked
 * into an image, so they stay crisp at any size and follow the active theme.
 * All sizes are in container units, so thumbnails are exact miniatures.
 */
export function TemplateCard({ kind, stage, template, card, className }: TemplateProps) {
  const mode = modeOf(card.mode);
  const title = kind === "day" ? "Today" : mode.name;
  const time = timeLabel(kind, card);
  const date = dateLabel(card);
  const pct = Math.round((card.done / card.total) * 100);
  return (
    <div className={cn("tpl", `tpl-${template}`, `tone-${mode.tone}`, `stage-${stage}`, className)} role="img" aria-label={cardSummary({ kind, stage, card })}>
      <div className="tpl-in" aria-hidden="true">
        {template === "ticket" && (
          <>
            <div className="tk">
              <div className="tk-main">
                <span className="tk-kicker">Admit one · autopilot</span>
                <span className="tk-symbol">{mode.symbol}</span>
                <strong className="tk-title">{title}</strong>
                <span className="tk-time">{time}</span>
                <span className="tk-date">{date}{kind === "day" ? ` · mostly ${mode.name.toLowerCase()}` : ""}</span>
                <ul className="tk-items">{card.items.slice(0, 3).map((item, i) => <li key={i} className={item.status}>{item.title}</li>)}</ul>
              </div>
              <div className="tk-stub">
                <span>{STAGE_LABEL[stage]}</span>
                <b>{card.done}/{card.total}</b>
              </div>
            </div>
            <div className="tk-barcode" />
          </>
        )}
        {template === "poster" && (
          <div className="ps">
            <i className="ps-dot" /><i className="ps-tri" /><i className="ps-zig" />
            <span className="ps-kicker">{date}</span>
            <strong className="ps-word">
              {Array.from(`${STAMP_WORD[stage]}.`).map((char, i) => (
                <span key={i} style={{ "--c": POSTER_COLORS[i % POSTER_COLORS.length], "--r": ((i * 37) % 7) - 3 } as CSSProperties}>{char === " " ? " " : char}</span>
              ))}
            </strong>
            <span className="ps-mode">{mode.symbol} {title}</span>
            <span className="ps-time">{time}</span>
            <span className="ps-bar"><i style={{ width: `${pct}%` }} /></span>
            <span className="ps-count">{card.done}/{card.total} done{card.current ? ` · now: ${card.current}` : ""}</span>
          </div>
        )}
        {template === "checklist" && (
          <div className="ck">
            <div className="ck-head"><span>{mode.symbol}</span><strong>{title}</strong><em>{STAGE_LABEL[stage]}</em></div>
            <span className="ck-sub">{time} · {date}</span>
            <ul>{card.items.map((item, i) => <li key={i} className={item.status}><i />{item.title}</li>)}</ul>
            {card.total > card.items.length && <span className="ck-more">+ {card.total - card.items.length} more</span>}
            <div className="ck-foot">{card.done}/{card.total} done{card.fit ? ` · felt ${card.fit}/5` : ""}</div>
          </div>
        )}
        {template === "stamp" && (
          <div className="st">
            <div className="st-stamp"><b>{STAMP_WORD[stage]}</b><span>{card.done} of {card.total}</span></div>
            <strong className="st-title">{mode.symbol} {title}</strong>
            <span className="st-time">{time} · {date}</span>
            {card.fit ? <span className="st-fit">Felt {card.fit}/5</span> : card.current ? <span className="st-fit">Now: {card.current}</span> : null}
          </div>
        )}
      </div>
    </div>
  );
}

/** A small sticker summarising the plan, slapped onto a photo post. */
export function PostSticker({ kind, stage, card }: Omit<TemplateProps, "template" | "className">) {
  const mode = modeOf(card.mode);
  return (
    <div className={cn("pst", `tone-${mode.tone}`)} aria-hidden="true">
      <b>{STAMP_WORD[stage]}</b>
      <span>{mode.symbol} {kind === "day" ? "Today" : mode.name}</span>
      <span>{card.done}/{card.total}</span>
    </div>
  );
}
