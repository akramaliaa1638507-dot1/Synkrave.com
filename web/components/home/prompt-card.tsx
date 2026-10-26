"use client";

import { ChevronDown, Globe, LoaderCircle, Lock, Mic, Square } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { TemplateIcon } from "@/components/home/template-icon";
import { VoiceLanguageDialog } from "@/components/home/voice-language-dialog";
import { Button } from "@/components/ui/button";
import { useVoiceInput } from "@/hooks/use-voice-input";
import type { Template } from "@/lib/api/templates";
import { APP_LINKS } from "@/lib/app-links";
import type { CategoryCopy } from "@/lib/category-copy";
import { useVoiceStore } from "@/lib/stores/voice-store";
import { voiceLanguageLabel } from "@/lib/voice-languages";
import { cn } from "@/lib/utils";

/** Must equal MAX_CUSTOM_PROMPT_CHARS in backend/src/config/template-types.ts. The server enforces it. */
export const MAX_PROMPT_CHARS = 1000;

/**
 * The prompt area, ported from frontend/components/promptWorkbench.tsx:
 *   a describe-your-own template  a text box with a counter and example chips
 *   the same, on a tier without it  a locked card (never a box that cannot be submitted)
 *   a fixed template              a summary card with a Change button
 * Voice input (the browser's speech recognition, hidden where it does not exist) sits in the text
 * box. Without onSubmit the Generate button stays off: generation is wired in the next step.
 */
export function PromptCard({
  copy,
  template,
  prompt,
  onChangePrompt,
  canUseFreeform,
  onChangeTemplate,
  onSubmit,
  isGenerating = false,
}: {
  copy: CategoryCopy;
  template: Template | null;
  prompt: string;
  onChangePrompt: (value: string) => void;
  canUseFreeform: boolean;
  onChangeTemplate: () => void;
  onSubmit?: (() => void) | undefined;
  isGenerating?: boolean;
}) {
  const isFreeform = template?.promptMode === "freeform";
  const canSubmit =
    template !== null &&
    onSubmit !== undefined &&
    !isGenerating &&
    (isFreeform ? canUseFreeform && prompt.trim() !== "" : true);

  return (
    <section className="flex flex-col gap-3">
      {template !== null && isFreeform && canUseFreeform && (
        <FreeformBox
          copy={copy}
          prompt={prompt}
          onChangePrompt={onChangePrompt}
          disabled={isGenerating}
        />
      )}
      {template !== null && isFreeform && !canUseFreeform && <LockedCustom />}
      {template !== null && !isFreeform && (
        <FixedTemplateCard
          template={template}
          canUseFreeform={canUseFreeform}
          onChange={onChangeTemplate}
        />
      )}

      <Button
        size="lg"
        disabled={!canSubmit}
        onClick={onSubmit}
        aria-busy={isGenerating}
        className="h-12 w-full rounded-xl text-base"
      >
        {isGenerating && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
        Generate Blueprint
      </Button>
      {onSubmit === undefined && (
        <p className="text-center text-xs text-muted-foreground">Generating is connected in the next step.</p>
      )}
    </section>
  );
}

function FreeformBox({
  copy,
  prompt,
  onChangePrompt,
  disabled,
}: {
  copy: CategoryCopy;
  prompt: string;
  onChangePrompt: (value: string) => void;
  disabled: boolean;
}) {
  const language = useVoiceStore((state) => state.language);
  const setLanguage = useVoiceStore((state) => state.setLanguage);
  const [languageOpen, setLanguageOpen] = useState(false);

  const voice = useVoiceInput({
    language,
    disabled,
    // What was said is added after what is already typed, and the box limit still applies.
    onTranscript: (text) => {
      const combined = [prompt.trim(), text].filter((part) => part !== "").join(" ");
      onChangePrompt(combined.slice(0, MAX_PROMPT_CHARS));
    },
  });

  const chooseLanguage = (value: string) => {
    setLanguage(value);
    setLanguageOpen(false);
    if (voice.listening) voice.stop();
  };

  return (
    <>
      <div className="rounded-xl border bg-card p-4">
        <label htmlFor="prompt" className="sr-only">
          {copy.placeholder}
        </label>
        <textarea
          id="prompt"
          value={prompt}
          rows={5}
          maxLength={MAX_PROMPT_CHARS}
          placeholder={copy.placeholder}
          disabled={disabled}
          onChange={(event) => onChangePrompt(event.target.value)}
          className="w-full resize-none bg-transparent text-base leading-6 outline-none placeholder:text-muted-foreground disabled:opacity-60"
        />
        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
          <div className="flex min-w-0 items-center gap-3">
            <span className={prompt.length >= MAX_PROMPT_CHARS ? "text-destructive" : "text-muted-foreground"}>
              {prompt.length}/{MAX_PROMPT_CHARS}
            </span>
            {voice.listening && (
              <span aria-live="polite" className="text-brand">
                Listening... tap to stop
              </span>
            )}
          </div>
          {voice.supported && (
            <button
              type="button"
              onClick={voice.toggle}
              disabled={disabled}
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

      {voice.problem !== null && (
        <p role="status" className="text-sm text-muted-foreground">
          {voice.problem}
        </p>
      )}

      {voice.supported && (
        <div className="flex items-center gap-2.5">
          <span className="text-xs text-muted-foreground">Voice</span>
          <button
            type="button"
            onClick={() => setLanguageOpen(true)}
            aria-label={`Voice language: ${voiceLanguageLabel(language)}`}
            className="flex h-10 min-w-0 items-center gap-2 rounded-xl border bg-card px-3 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Globe aria-hidden="true" className="size-4 shrink-0 text-brand" />
            <span className="truncate">{voiceLanguageLabel(language)}</span>
            <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          </button>
          <VoiceLanguageDialog
            open={languageOpen}
            value={language}
            onSelect={chooseLanguage}
            onClose={() => setLanguageOpen(false)}
          />
        </div>
      )}

      <div>
        <p className="mb-2 text-xs text-muted-foreground">Try an example</p>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {copy.examples.map((example) => (
            <button
              key={example}
              type="button"
              disabled={disabled}
              onClick={() => onChangePrompt(example)}
              className="h-9 shrink-0 rounded-full border bg-card px-3 text-sm whitespace-nowrap transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              {example}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function LockedCustom() {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-xs font-semibold tracking-widest text-muted-foreground">CUSTOM BLUEPRINT</p>
      <UpsellRow>
        Describing your own system in plain language unlocks on Starter and above. Pick a starter template
        below, or upgrade to write your own prompt.
      </UpsellRow>
    </div>
  );
}

function FixedTemplateCard({
  template,
  canUseFreeform,
  onChange,
}: {
  template: Template;
  canUseFreeform: boolean;
  onChange: () => void;
}) {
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
