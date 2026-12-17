"use client";

import { ArrowUp, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useEditEstimate } from "@/hooks/use-project-edit";
import type { DiffLine } from "@/lib/blueprint-diff";
import { APP_LINKS } from "@/lib/app-links";
import { cn } from "@/lib/utils";

/**
 * Where one change request is:
 *   pending    the model is working on the preview
 *   preview    the result is shown and waits for Accept or Reject (nothing saved, nothing charged)
 *   saving     Accept was pressed and the server is saving
 *   saved      saved as a new version, credits taken
 *   rejected   dropped by the person
 *   unchanged  the model found nothing to change
 *   stale      the project moved to a newer version first, nothing saved or charged
 *   expired    the preview waited too long, nothing saved or charged
 *   error      something else went wrong
 */
export type TurnStatus = "pending" | "preview" | "saving" | "saved" | "rejected" | "unchanged" | "stale" | "expired" | "error";

/** One question and its answer in the edit chat. Kept in the screen's state, so a reload starts clean (History keeps the saved ones). */
export interface ChatTurn {
  id: number;
  /** What the person asked. For Check and fix, the label "Check & fix: N issues". */
  instruction: string;
  /** True for a turn made by Check and fix. "Run again" then asks for a new fix, not a chat edit. */
  isFix?: boolean;
  status: TurnStatus;
  /** The server's id of the preview, needed for Accept and Reject. */
  proposalId?: string;
  summary?: string;
  lines?: DiffLine[];
  fromRevision?: number;
  revision?: number;
  /** The price shown with the preview, then the amount taken once saved. */
  credits?: number;
  error?: string;
  /** A problem with the last Accept or Reject. The preview stays open so the person can try again. */
  notice?: string;
  needsUpgrade?: boolean;
}

const MAX_INSTRUCTION_CHARS = 2000;
/** The character count appears from here, so it is not noise while typing normally. */
const SHOW_COUNT_AT = 1800;
/** Three lines of text-sm (20px each) plus 8px of padding above and below. */
const MAX_FIELD_HEIGHT_PX = 76;

function fitHeight(field: HTMLTextAreaElement) {
  field.style.height = "auto";
  field.style.height = `${Math.min(field.scrollHeight, MAX_FIELD_HEIGHT_PX)}px`;
}

function creditsText(amount: number): string {
  return `${amount.toLocaleString("en-US")} ${amount === 1 ? "credit" : "credits"}`;
}

function DiffCard({ turn }: { turn: ChatTurn }) {
  const lines = turn.lines ?? [];
  if (lines.length === 0) return null;
  return (
    <div className="rounded-xl border font-mono text-xs">
      <p className="border-b px-3 py-2 text-muted-foreground">
        Changes{turn.fromRevision !== undefined && turn.revision !== undefined ? ` · v${turn.fromRevision} to v${turn.revision}` : ""}
      </p>
      <ul>
        {lines.map((line, index) => (
          <li
            key={`${index}-${line.text}`}
            className={cn(
              "px-3 py-1.5 break-words",
              line.sign === "+" && "text-success",
              line.sign === "-" && "text-destructive",
              line.sign === "~" && "text-warning",
            )}
          >
            {line.sign} {line.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

interface AnswerActions {
  onAccept: (turnId: number) => void;
  onReject: (turnId: number) => void;
  onRunAgain: (turnId: number) => void;
  /** True while a request is running, so a second press does nothing. */
  locked: boolean;
  /** The version the project is at now, for the "Run again" label. */
  latestRevision: number | null;
}

function Answer({ turn, actions }: { turn: ChatTurn; actions: AnswerActions }) {
  const runAgain = (
    <Button variant="outline" size="sm" className="self-start" onClick={() => actions.onRunAgain(turn.id)} disabled={actions.locked}>
      {actions.latestRevision === null ? "Run again" : `Run again on v${actions.latestRevision}`}
    </Button>
  );

  switch (turn.status) {
    case "pending":
      return (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-busy="true">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          Working on it
        </p>
      );
    case "preview":
      return (
        <div className="flex flex-col gap-3">
          <p className="text-sm leading-6">{turn.summary === undefined || turn.summary === "" ? "Here is the change." : turn.summary}</p>
          <DiffCard turn={turn} />
          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>Preview only. Not saved yet.</span>
            {turn.credits !== undefined && <span className="text-foreground">{creditsText(turn.credits)}</span>}
          </div>
          {turn.notice !== undefined && (
            <div className="flex flex-col gap-1">
              <p role="status" className="text-sm text-destructive">
                {turn.notice}
              </p>
              {turn.needsUpgrade === true && (
                <Link href={APP_LINKS.plans} className="text-sm text-brand underline-offset-4 hover:underline">
                  See plans
                </Link>
              )}
            </div>
          )}
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => actions.onReject(turn.id)} disabled={actions.locked}>
              Reject
            </Button>
            <Button size="sm" onClick={() => actions.onAccept(turn.id)} disabled={actions.locked}>
              Accept and save
            </Button>
          </div>
        </div>
      );
    case "saving":
      return (
        <div className="flex flex-col gap-3" aria-busy="true">
          <p className="text-sm leading-6">{turn.summary ?? "Done."}</p>
          <DiffCard turn={turn} />
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
            Saving
          </p>
        </div>
      );
    case "saved":
      return (
        <div className="flex flex-col gap-3">
          <p className="text-sm leading-6">{turn.summary ?? "Done."}</p>
          <DiffCard turn={turn} />
          <p className="text-xs text-muted-foreground">
            Saved as v{turn.revision}
            {turn.credits !== undefined ? ` · ${creditsText(turn.credits)}` : ""}
          </p>
        </div>
      );
    case "rejected":
      return <p className="text-sm text-muted-foreground">Rejected. Nothing was saved and no credits were used.</p>;
    case "unchanged":
      return <p className="text-sm leading-6">Nothing needed to change, so nothing was saved and no credits were used.</p>;
    case "stale":
      return (
        <div className="flex flex-col gap-3 rounded-xl border border-warning p-3">
          <p className="text-sm text-warning">This project changed somewhere else</p>
          <p className="text-xs text-muted-foreground">
            This preview was made from an older version. Nothing was saved and no credits were used.
          </p>
          {runAgain}
        </div>
      );
    case "expired":
      return (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">This preview expired. Nothing was saved and no credits were used.</p>
          {runAgain}
        </div>
      );
    case "error":
      return (
        <div className="flex flex-col gap-2">
          <p role="status" className="text-sm text-destructive">
            {turn.error}
          </p>
          {turn.needsUpgrade === true && (
            <Link href={APP_LINKS.plans} className="text-sm text-brand underline-offset-4 hover:underline">
              See plans
            </Link>
          )}
        </div>
      );
    default:
      return null;
  }
}

/** The conversation (the Changes tab): each question on the right in an outline, the answer under it. */
export function EditChat({ turns, ...actions }: { turns: readonly ChatTurn[] } & AnswerActions) {
  if (turns.length === 0) {
    return (
      <p className="rounded-xl border p-4 text-sm text-muted-foreground">
        Changes you ask for show up here. Saved ones from earlier are in History.
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-5" aria-live="polite">
      {turns.map((turn) => (
        <li key={turn.id} className="flex flex-col gap-3">
          <p className="max-w-[85%] self-end rounded-2xl border px-3.5 py-2.5 text-sm break-words whitespace-pre-wrap">
            {turn.instruction}
          </p>
          <Answer turn={turn} actions={actions} />
        </li>
      ))}
    </ul>
  );
}

/**
 * The "Ask for a change" bar at the bottom of the project screen. A text area that grows to three
 * lines: Enter sends, Shift+Enter starts a new line. Under it, once something is typed, the most
 * the change could cost (the exact price comes with the preview).
 */
export function EditBar({
  userId,
  projectId,
  onSend,
  busy,
  disabledReason,
}: {
  userId: string;
  projectId: string;
  onSend: (instruction: string) => void;
  busy: boolean;
  disabledReason: string | null;
}) {
  const [value, setValue] = useState("");
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const blocked = busy || disabledReason !== null;
  const estimate = useEditEstimate(userId, projectId, value, disabledReason === null);
  const estimateData = value.trim() === "" ? undefined : estimate.data;

  const submit = () => {
    const instruction = value.trim();
    if (instruction === "" || blocked) return;
    onSend(instruction);
    setValue("");
    if (fieldRef.current !== null) fieldRef.current.style.height = "auto";
  };

  return (
    <div className="sticky bottom-0 -mx-4 bg-background px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:mx-0 md:px-0">
      {disabledReason !== null && <p className="mb-2 text-center text-xs text-muted-foreground">{disabledReason}</p>}
      <div className="flex items-end gap-2 rounded-3xl border py-1.5 pr-1.5 pl-4 focus-within:ring-2 focus-within:ring-ring">
        <label htmlFor="edit-instruction" className="sr-only">
          Ask for a change
        </label>
        <textarea
          id="edit-instruction"
          ref={fieldRef}
          rows={1}
          value={value}
          maxLength={MAX_INSTRUCTION_CHARS}
          disabled={disabledReason !== null}
          onChange={(event) => {
            setValue(event.target.value);
            fitHeight(event.currentTarget);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit();
            }
          }}
          placeholder="Ask for a change..."
          className="min-w-0 flex-1 resize-none overflow-y-auto bg-transparent py-2 text-sm leading-5 outline-none placeholder:text-muted-foreground disabled:opacity-60"
        />
        <button
          type="button"
          onClick={submit}
          disabled={blocked || value.trim() === ""}
          aria-label="Send change request"
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
        >
          {busy ? (
            <LoaderCircle aria-hidden="true" className="size-[18px] animate-spin" />
          ) : (
            <ArrowUp aria-hidden="true" className="size-[18px]" />
          )}
        </button>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-3 px-4 text-[11px] text-muted-foreground">
        {estimateData === undefined ? (
          <span>Uses credits only if you accept</span>
        ) : estimateData.enough ? (
          <span>Uses up to {creditsText(estimateData.maxCredits)} if you accept</span>
        ) : (
          <span className="text-warning">
            Could need up to {creditsText(estimateData.maxCredits)}. You have {estimateData.balance.toLocaleString("en-US")}.
          </span>
        )}
        {value.length >= SHOW_COUNT_AT && (
          <span className={cn("shrink-0", value.length >= MAX_INSTRUCTION_CHARS && "text-warning")}>
            {value.length.toLocaleString("en-US")} / {MAX_INSTRUCTION_CHARS.toLocaleString("en-US")}
          </span>
        )}
      </div>
    </div>
  );
}
