"use client";

import { LoaderCircle } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useSubmitFeedback } from "@/hooks/use-account-actions";
import { ApiError } from "@/lib/api/client";
import { describeApiError } from "@/lib/api/describe-error";
import { cn } from "@/lib/utils";

const RATINGS = [1, 2, 3, 4, 5] as const;
const COMMENT_MAX = 2000;

function errorText(error: unknown): string {
  if (error instanceof ApiError && error.code === "feedback_limit") {
    return "You already sent feedback today. Please try again tomorrow.";
  }
  return `Couldn't send your feedback. ${describeApiError(error)}`;
}

/**
 * Send feedback: a rating from 1 to 5 (required) and an optional comment. The server allows one
 * message per person per 24 hours. Ported from mobile-app/components/FeedbackModal.tsx, as a panel
 * on the page instead of a pop-up.
 */
function FeedbackCard({ onClose }: { onClose: () => void }) {
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const send = useSubmitFeedback();

  if (send.isSuccess) {
    return (
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
        <p role="status" className="text-sm">
          Thank you. Your feedback was sent.
        </p>
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
      </div>
    );
  }

  const submit = () => {
    if (rating === null || send.isPending) return;
    const trimmed = comment.trim();
    send.mutate({ rating, comment: trimmed === "" ? undefined : trimmed });
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <h2 className="text-base font-semibold">Send feedback</h2>
      <p className="text-sm text-muted-foreground">How is Synkrave working for you? You can send one message a day.</p>

      <p className="text-sm font-medium">Rating (required)</p>
      <div className="flex gap-2" role="radiogroup" aria-label="Rating from 1 to 5">
        {RATINGS.map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={rating === value}
            onClick={() => setRating(value)}
            className={cn(
              "size-11 rounded-lg border text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring",
              rating === value ? "border-brand bg-accent text-brand" : "text-muted-foreground hover:bg-accent",
            )}
          >
            {value}
          </button>
        ))}
      </div>

      <label className="text-sm font-medium" htmlFor="feedback-comment">
        Comment (optional)
      </label>
      <textarea
        id="feedback-comment"
        value={comment}
        maxLength={COMMENT_MAX}
        onChange={(event) => setComment(event.target.value)}
        rows={4}
        className="w-full resize-y rounded-lg border border-input bg-background px-3.5 py-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/20"
      />

      {send.isError && (
        <p role="status" className="text-sm text-destructive">
          {errorText(send.error)}
        </p>
      )}

      <div className="flex gap-2">
        <Button onClick={submit} disabled={rating === null || send.isPending} className="h-11 flex-1">
          {send.isPending && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          Send
        </Button>
        <Button variant="outline" onClick={onClose} disabled={send.isPending} className="h-11 flex-1">
          Cancel
        </Button>
      </div>
    </div>
  );
}

/**
 * Opens the feedback form as a dialog over the page, like the other menu actions. Escape, the
 * overlay and Cancel all close it.
 */
export function FeedbackForm({ onClose }: { onClose: () => void }) {
  return (
    <Dialog.Root
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 outline-none">
          <Dialog.Title className="sr-only">Send feedback</Dialog.Title>
          <FeedbackCard onClose={onClose} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
