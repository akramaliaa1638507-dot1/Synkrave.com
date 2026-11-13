"use client";

import { LoaderCircle, Send, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useHelperStatus, useSendHelperMessage } from "@/hooks/use-helper";
import { describeApiError } from "@/lib/api/describe-error";
import { HELPER_HISTORY_SENT, HELPER_MAX_MESSAGE_CHARS, type HelperTurn } from "@/lib/api/helper";
import { BRAND } from "@/lib/brand";
import { NO_TURNS, useHelperChatStore } from "@/lib/stores/helper-chat-store";
import { cn } from "@/lib/utils";

/**
 * The free helper chatbot window, ported from mobile-app/components/HelperChat.tsx. It only
 * explains Synkrave's features and plans, and each person gets a limited number of messages per
 * day (the server counts and enforces it; the number shown is what the server last said). The
 * conversation is kept in lib/stores/helper-chat-store.ts, so it stays while the person moves
 * between pages (a reload starts a new one). The greeting is drawn here, not sent to the model.
 *
 * Only finished question and answer pairs are kept, so the history sent along always alternates
 * user / assistant and ends with an assistant turn, which is what the server requires. The
 * question being answered is held as `pending` and drawn as a bubble until its answer arrives; if
 * the request fails it goes back into the text box and never enters the history.
 */

const GREETING =
  "Hi! I can explain Synkrave's features and plans: templates, credits, editing, exporting and more. What would you like to know?";

function Bubble({ role, content }: { role: HelperTurn["role"]; content: string }) {
  const mine = role === "user";
  return (
    <li
      className={cn(
        "max-w-[88%] rounded-2xl border px-3 py-2 text-sm leading-5 break-words whitespace-pre-wrap",
        mine ? "self-end border-primary bg-primary text-primary-foreground" : "self-start bg-card",
      )}
    >
      {content}
    </li>
  );
}

export function HelperChat({ open, onClose, userId }: { open: boolean; onClose: () => void; userId: string }) {
  const turns = useHelperChatStore((state) => (state.ownerId === userId ? state.turns : NO_TURNS));
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const endRef = useRef<HTMLLIElement>(null);

  const status = useHelperStatus(userId, open);
  const send = useSendHelperMessage(userId);

  const remaining = status.data?.remaining ?? null;
  const outOfMessages = remaining !== null && remaining <= 0;
  const text = input.trim();
  const canSend = text.length > 0 && !send.isPending && !outOfMessages;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [turns, pending, send.isPending]);

  const submit = () => {
    if (!canSend) return;
    const question = text;
    const history = turns.slice(-HELPER_HISTORY_SENT);
    send.reset();
    setPending(question);
    setInput("");
    send.mutate(
      { message: question, history },
      {
        onError: () => {
          setInput(question);
        },
        onSettled: () => {
          setPending(null);
        },
      },
    );
  };

  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content
          className="fixed inset-y-0 left-1/2 z-50 flex w-full max-w-[480px] -translate-x-1/2 flex-col bg-background px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] outline-none"
          aria-describedby={undefined}
        >
          <div className="flex items-center gap-3 pb-2">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-[17px] font-bold">Synkrave helper</Dialog.Title>
              <p className="text-xs text-muted-foreground">
                {remaining === null ? "Free" : `Free · ${Math.max(remaining, 0)} messages left today`}
              </p>
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close helper">
                <X aria-hidden="true" className="size-5" />
              </Button>
            </Dialog.Close>
          </div>

          <ul role="log" aria-live="polite" aria-label="Conversation" className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto py-3">
            <Bubble role="assistant" content={GREETING} />
            {turns.map((turn, index) => (
              <Bubble key={index} role={turn.role} content={turn.content} />
            ))}
            {pending !== null && <Bubble role="user" content={pending} />}
            {send.isPending && (
              <li className="self-start" aria-busy="true">
                <LoaderCircle aria-hidden="true" className="size-5 animate-spin text-brand" />
              </li>
            )}
            <li ref={endRef} aria-hidden="true" />
          </ul>

          {send.isError && (
            <p role="status" className="mb-2 text-[13px] leading-[18px] text-destructive">
              {describeApiError(send.error, "The helper couldn't answer. Please try again.")}
            </p>
          )}
          {outOfMessages && (
            <p className="mb-2 text-[13px] leading-[18px] text-muted-foreground">
              You&apos;ve used today&apos;s free messages. They come back tomorrow. For anything urgent,{" "}
              <a
                href={`mailto:${BRAND.supportEmail}?subject=${encodeURIComponent("Synkrave support")}`}
                className="font-semibold text-primary underline underline-offset-2"
              >
                contact support
              </a>
              .
            </p>
          )}

          <div className="flex items-end gap-2">
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault();
                  submit();
                }
              }}
              disabled={send.isPending || outOfMessages}
              maxLength={HELPER_MAX_MESSAGE_CHARS}
              rows={1}
              aria-label="Your question"
              placeholder="Ask about plans, credits, templates..."
              className="max-h-28 min-h-11 min-w-0 flex-1 resize-none rounded-2xl border border-input bg-card px-3 py-2.5 text-base outline-none placeholder:text-muted-foreground/60 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20 disabled:opacity-60"
            />
            <Button onClick={submit} disabled={!canSend} aria-label="Send" className="size-11 rounded-full p-0">
              <Send aria-hidden="true" className="size-[18px]" />
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
