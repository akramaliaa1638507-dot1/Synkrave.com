"use client";

import { Camera, Image as ImageIcon, Lock, Mic, Square, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type ReactNode } from "react";
import { TemplateIcon } from "@/components/home/template-icon";
import { Button } from "@/components/ui/button";
import type { PhotoAttachments } from "@/hooks/use-photo-attachments";
import { useVoiceInput } from "@/hooks/use-voice-input";
import { MAX_PHOTOS } from "@/lib/api/read-images";
import { ACCEPTED_TYPES } from "@/lib/images/prepare-image";
import type { Template } from "@/lib/api/templates";
import { APP_LINKS } from "@/lib/app-links";
import type { CategoryCopy } from "@/lib/category-copy";
import { useVoiceStore } from "@/lib/stores/voice-store";
import { cn } from "@/lib/utils";

/** Must equal MAX_CUSTOM_PROMPT_CHARS in backend/src/config/template-types.ts. The server enforces it. */
export const MAX_PROMPT_CHARS = 1000;

/** The counter only shows from here on, so an ordinary short prompt has no number beside it. */
const COUNTER_FROM_CHARS = 800;

const PLACEHOLDER = "Describe what you want to build";

/**
 * The prompt area:
 *   a describe-your-own template  a small black box that starts at two lines and grows with the
 *                                 text until it has used all the free height, then scrolls inside.
 *                                 Inside it, at the bottom: the model chip (left), the counter (only
 *                                 near the limit), the camera and the microphone (right).
 *   the same, on a tier without it  a locked card (never a box that cannot be submitted)
 *   a fixed template              a summary card with a Change button
 * Photos: the camera button adds up to three pictures (phone: Take a photo or Choose from gallery,
 * desktop: the file picker, drag and drop onto the box, or paste). They show as small thumbnails at
 * the top of the box, each with a remove button. The pictures are read by the AI when Generate is
 * pressed (components/home/home-screen.tsx), never stored. The camera is switched off while the
 * chosen model cannot read pictures (cameraBlockedReason says why).
 * Voice input (the browser's speech recognition, hidden where it does not exist) sits in the box.
 * The voice language is chosen in the main menu. The Generate button and the example chips live in
 * the home screen and its template sheet. The model chip is passed in as modelSlot.
 */
export function PromptCard({
  copy,
  template,
  prompt,
  onChangePrompt,
  canUseFreeform,
  onChangeTemplate,
  modelSlot = null,
  isGenerating = false,
  photos,
  cameraBlockedReason = null,
  photoNotice = null,
}: {
  copy: CategoryCopy;
  template: Template | null;
  prompt: string;
  onChangePrompt: (value: string) => void;
  canUseFreeform: boolean;
  onChangeTemplate: () => void;
  modelSlot?: ReactNode;
  isGenerating?: boolean;
  /** The pictures attached to the box. */
  photos: PhotoAttachments;
  /** Why the camera is off right now (model cannot read pictures, or the plan does not include it). */
  cameraBlockedReason?: string | null;
  /** A line shown under the box, such as "From your photos..." after a read. */
  photoNotice?: string | null;
}) {
  const isFreeform = template?.promptMode === "freeform";

  return (
    <section className="flex min-h-0 shrink flex-col gap-3">
      {template !== null && isFreeform && canUseFreeform && (
        <FreeformBox
          prompt={prompt}
          onChangePrompt={onChangePrompt}
          disabled={isGenerating}
          modelSlot={modelSlot}
          photos={photos}
          cameraBlockedReason={cameraBlockedReason}
          photoNotice={photoNotice}
        />
      )}
      {template !== null && isFreeform && canUseFreeform && prompt === "" && (
        <div className="hidden shrink-0 md:block">
          <p className="mb-2 text-xs text-muted-foreground">Try an example</p>
          <div className="flex flex-wrap gap-2">
            {copy.examples.slice(0, 3).map((example) => (
              <button
                key={example}
                type="button"
                disabled={isGenerating}
                onClick={() => onChangePrompt(example)}
                className="rounded-full border bg-card px-3 py-2 text-left text-sm outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                {example}
              </button>
            ))}
          </div>
        </div>
      )}
      {template !== null && isFreeform && !canUseFreeform && <LockedCustom />}
      {template !== null && !isFreeform && (
        <FixedTemplateCard template={template} canUseFreeform={canUseFreeform} onChange={onChangeTemplate} />
      )}
    </section>
  );
}

function FreeformBox({
  prompt,
  onChangePrompt,
  disabled,
  modelSlot,
  photos,
  cameraBlockedReason,
  photoNotice,
}: {
  prompt: string;
  onChangePrompt: (value: string) => void;
  disabled: boolean;
  modelSlot: ReactNode;
  photos: PhotoAttachments;
  cameraBlockedReason: string | null;
  photoNotice: string | null;
}) {
  const language = useVoiceStore((state) => state.language);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dragging, setDragging] = useState(false);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const voice = useVoiceInput({
    language,
    disabled,
    // What was said is added after what is already typed, and the box limit still applies.
    onTranscript: (text) => {
      const combined = [prompt.trim(), text].filter((part) => part !== "").join(" ");
      onChangePrompt(combined.slice(0, MAX_PROMPT_CHARS));
    },
  });

  // The box is as tall as its text. When the free height runs out the parent shrinks the box and
  // the text scrolls inside it (the textarea has min-h-0 and overflow-y-auto).
  useEffect(() => {
    const area = areaRef.current;
    if (area === null) return;
    area.style.height = "auto";
    area.style.height = `${area.scrollHeight}px`;
  }, [prompt]);

  const showCounter = !voice.listening && prompt.length >= COUNTER_FROM_CHARS;

  const photosOff = disabled || photos.preparing;

  const flash = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const onCameraPress = () => {
    if (cameraBlockedReason !== null) {
      flash(cameraBlockedReason);
      return;
    }
    if (photos.full) {
      flash(`You can add up to ${MAX_PHOTOS} photos.`);
      return;
    }
    // A phone (touch screen) asks Camera or Gallery. A computer goes straight to the file picker.
    const touch = window.matchMedia("(pointer: coarse)").matches;
    if (touch) setSheetOpen(true);
    else galleryInputRef.current?.click();
  };

  const takeFiles = (list: FileList | null) => {
    setSheetOpen(false);
    if (list === null || list.length === 0) return;
    void photos.add(Array.from(list));
  };

  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    if (cameraBlockedReason !== null || photosOff) return;
    const files = Array.from(event.clipboardData.files).filter((file) => file.type.startsWith("image/"));
    if (files.length === 0) return; // plain text paste stays normal
    event.preventDefault();
    void photos.add(files);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (photosOff) return;
    if (cameraBlockedReason !== null) {
      flash(cameraBlockedReason);
      return;
    }
    void photos.add(Array.from(event.dataTransfer.files));
  };

  const dragHasFiles = (event: DragEvent<HTMLDivElement>) => Array.from(event.dataTransfer.types).includes("Files");

  return (
    <div
      className={cn("flex min-h-0 shrink flex-col rounded-2xl border bg-card", dragging && "border-brand")}
      onDragOver={(event) => {
        if (!dragHasFiles(event)) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
    >
      {photos.items.length > 0 && (
        <ul className="flex shrink-0 gap-2 px-3 pt-3" aria-label="Attached photos">
          {photos.items.map((photo, index) => (
            <li key={photo.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL, not a remote image */}
              <img src={photo.previewUrl} alt={`Photo ${index + 1}`} className="size-16 rounded-lg border object-cover" />
              <button
                type="button"
                onClick={() => photos.remove(photo.id)}
                disabled={disabled}
                aria-label={`Remove photo ${index + 1}`}
                className="absolute -top-2 -right-2 flex size-6 items-center justify-center rounded-full border bg-background text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <label htmlFor="prompt" className="sr-only">
        {PLACEHOLDER}
      </label>
      <textarea
        ref={areaRef}
        id="prompt"
        rows={2}
        value={prompt}
        maxLength={MAX_PROMPT_CHARS}
        placeholder={PLACEHOLDER}
        disabled={disabled}
        onChange={(event) => onChangePrompt(event.target.value)}
        onPaste={onPaste}
        className="min-h-0 w-full resize-none overflow-y-auto bg-transparent px-4 pt-3.5 pb-1 text-base leading-6 outline-none placeholder:text-muted-foreground disabled:opacity-60 md:max-h-80 md:min-h-24"
      />
      {voice.debug.length > 0 && (
        <pre className="shrink-0 whitespace-pre-wrap rounded-lg border p-2 text-xs text-muted-foreground">{voice.debug.join("\n")}</pre>
      )}
      {(voice.problem !== null || notice !== null || photos.problem !== null) && (
        <p role="status" className="px-4 pb-1 text-sm text-muted-foreground">
          {voice.problem ?? notice ?? photos.problem}
        </p>
      )}
      {photos.items.length > 0 && photoNotice === null && (
        <p className="px-4 pb-1 text-xs text-muted-foreground">
          {photos.items.length}/{MAX_PHOTOS} photos. Press Generate and the AI reads them first, using credits.
        </p>
      )}
      {photoNotice !== null && <p className="px-4 pb-1 text-xs text-muted-foreground">{photoNotice}</p>}
      <div className="flex shrink-0 items-center gap-1.5 px-2.5 pt-1 pb-2.5">
        {modelSlot}
        <div className="ml-auto flex shrink-0 items-center gap-1 text-xs">
          {(voice.listening || voice.transcribing) && (
            <span aria-live="polite" className="mr-1 text-brand">
              {voice.transcribing ? "Writing it down…" : "Listening…"}
            </span>
          )}
          {showCounter && (
            <span className={cn("mr-1", prompt.length >= MAX_PROMPT_CHARS ? "text-destructive" : "text-muted-foreground")}>
              {prompt.length}/{MAX_PROMPT_CHARS}
            </span>
          )}
          <button
            type="button"
            onClick={onCameraPress}
            disabled={photosOff}
            aria-label="Add a photo"
            aria-disabled={cameraBlockedReason !== null}
            className={cn(
              "flex size-10 items-center justify-center rounded-full outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
              cameraBlockedReason !== null ? "text-muted-foreground/50" : photos.items.length > 0 ? "text-brand" : "text-muted-foreground",
            )}
          >
            <Camera aria-hidden="true" className="size-5" />
          </button>
          {voice.supported && (
            <button
              type="button"
              onClick={voice.toggle}
              disabled={disabled || voice.transcribing}
              aria-pressed={voice.listening}
              aria-label={voice.listening ? "Stop voice input" : "Start voice input"}
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                voice.listening ? "bg-primary text-primary-foreground" : "bg-accent hover:bg-accent/70",
              )}
            >
              {voice.listening ? <Square aria-hidden="true" className="size-[18px]" /> : <Mic aria-hidden="true" className="size-[18px]" />}
            </button>
          )}
        </div>
      </div>
      <input
        ref={cameraInputRef}
        type="file"
        accept={ACCEPTED_TYPES.join(",")}
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          takeFiles(event.target.files);
          event.target.value = "";
        }}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept={ACCEPTED_TYPES.join(",")}
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          takeFiles(event.target.files);
          event.target.value = "";
        }}
      />
      {sheetOpen && (
        <div className="px-2.5 pb-2.5">
          <div role="menu" aria-label="Add a photo" className="ml-auto w-full max-w-64 overflow-hidden rounded-xl border bg-background">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setSheetOpen(false);
                cameraInputRef.current?.click();
              }}
              className="flex h-12 w-full items-center gap-3 px-4 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent"
            >
              <Camera aria-hidden="true" className="size-4" />
              Take a photo
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setSheetOpen(false);
                galleryInputRef.current?.click();
              }}
              className="flex h-12 w-full items-center gap-3 border-t px-4 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent"
            >
              <ImageIcon aria-hidden="true" className="size-4" />
              Choose from gallery
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function LockedCustom() {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-xs font-semibold tracking-widest text-muted-foreground">CUSTOM BLUEPRINT</p>
      <UpsellRow>
        Describing your own system in plain language unlocks on Starter and above. Pick a starter template below, or upgrade to write your
        own prompt.
      </UpsellRow>
    </div>
  );
}

function FixedTemplateCard({ template, canUseFreeform, onChange }: { template: Template; canUseFreeform: boolean; onChange: () => void }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold tracking-widest text-muted-foreground">SELECTED TEMPLATE</p>
        <Button variant="link" size="sm" onClick={onChange} className="h-auto p-0 text-brand">
          Change
        </Button>
      </div>
      <div className="mt-3 flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-accent">
          <TemplateIcon name={template.icon} className="size-5 text-brand" />
        </span>
        <div className="min-w-0">
          <p className="text-base font-semibold">{template.title}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{template.summary}</p>
        </div>
      </div>
      {template.tags.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {template.tags.map((tag) => (
            <li key={tag} className="rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
              {tag}
            </li>
          ))}
        </ul>
      )}
      {!canUseFreeform && <UpsellRow>Custom prompts and every other template unlock on Starter and above.</UpsellRow>}
    </div>
  );
}

function UpsellRow({ children }: { children: string }) {
  return (
    <div className="mt-3 flex items-start gap-2 rounded-lg border bg-background p-3">
      <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <p className="flex-1 text-sm text-muted-foreground">{children}</p>
      <Link
        href={APP_LINKS.plans}
        className="shrink-0 text-sm font-medium text-brand underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      >
        See plans
      </Link>
    </div>
  );
}
