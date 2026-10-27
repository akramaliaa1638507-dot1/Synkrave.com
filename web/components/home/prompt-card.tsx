"use client";

import { Globe, Lock, Mic, Square } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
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
 *   a describe-your-own template  a text box that grows to fill the screen, with the counter, the
 *                                 voice buttons and (through footerLeft) the model chip inside it
 *   the same, on a tier without it  a locked card (never a box that cannot be submitted)
 *   a fixed template              a summary card with a Change button
 * Voice input (the browser's speech recognition, hidden where it does not exist) sits in the text
 * box. The Generate button and the example chips live in the home screen and its template sheet.
 */
export function PromptCard({
  copy,
  template,
  prompt,
  onChangePrompt,
  canUseFreeform,
  onChangeTemplate,
  isGenerating = false,
  footerLeft,
}: {
  copy: CategoryCopy;
  template: Template | null;
  prompt: string;
  onChangePrompt: (value: string) => void;
  canUseFreeform: boolean;
  onChangeTemplate: () => void;
  isGenerating?: boolean;
  footerLeft?: ReactNode;
}) {
  const isFreeform = template?.promptMode === "freeform";

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3">
      {template !== null && isFreeform && canUseFreeform && (
        <FreeformBox
          copy={copy}
          prompt={prompt}
          onChangePrompt={onChangePrompt}
          disabled={isGenerating}
          footerLeft={footerLeft}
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
        <FixedTemplateCard
          template={template}
          canUseFreeform={canUseFreeform}
          onChange={onChangeTemplate}
        />
      )}
    </section>
  );
}

function FreeformBox({
  copy,
  prompt,
  onChangePrompt,
  disabled,
  footerLeft,
}: {
  copy: CategoryCopy;
  prompt: string;
  onChangePrompt: (value: string) => void;
  disabled: boolean;
  footerLeft?: ReactNode;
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
      <div className="flex min-h-0 flex-1 flex-col rounded-xl border bg-card md:flex-none">
        <label htmlFor="prompt" className="sr-only">
          {copy.placeholder}
        </label>
        <textarea
          id="prompt"
          value={prompt}
          maxLength={MAX_PROMPT_CHARS}
          placeholder={copy.placeholder}
          disabled={disabled}
          onChange={(event) => onChangePrompt(event.target.value)}
          className="min-h-24 w-full flex-1 resize-none md:min-h-52 bg-transparent p-4 text-base leading-6 outline-none placeholder:text-muted-foreground disabled:opacity-60"
        />
        {voice.problem !== null && (
          <p role="status" className="px-4 pb-2 text-sm text-muted-foreground">
            {voice.problem}
          </p>
        )}
        <div className="flex items-center justify-between gap-2 border-t px-3 py-2 text-xs">
          <div className="flex min-w-0 items-center">{footerLeft}</div>
          <div className="flex shrink-0 items-center gap-1.5">
            {voice.listening ? (
              <span aria-live="polite" className="text-brand">
                Listening…
              </span>
            ) : (
              <span className={prompt.length >= MAX_PROMPT_CHARS ? "text-destructive" : "text-muted-foreground"}>
                {prompt.length}/{MAX_PROMPT_CHARS}
              </span>
            )}
            {voice.supported && (
              <>
                <button
                  type="button"
                  onClick={() => setLanguageOpen(true)}
                  aria-label={`Voice language: ${voiceLanguageLabel(language)}`}
                  title={voiceLanguageLabel(language)}
                  className="flex size-9 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Globe aria-hidden="true" className="size-4" />
                </button>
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
              </>
            )}
          </div>
        </div>
      </div>

      {voice.supported && (
        <VoiceLanguageDialog
          open={languageOpen}
          value={language}
          onSelect={chooseLanguage}
          onClose={() => setLanguageOpen(false)}
        />
      )}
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
