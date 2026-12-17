"use client";

import { ExternalLink, GitBranch, LoaderCircle } from "lucide-react";
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import type { GitPush } from "@/hooks/use-git-push";
import { describeApiError } from "@/lib/api/describe-error";
import {
  GIT_PROVIDERS,
  GIT_PROVIDER_INFO,
  isValidRepoName,
  suggestedRepoName,
  type GitConnection,
  type GitProvider,
  type GitPushResult,
  type GitVisibility,
} from "@/lib/api/git";
import { cn } from "@/lib/utils";

function resultTitle(result: GitPushResult): string {
  if (result.unchanged) return "Nothing changed";
  return result.created ? "Created" : "Pushed a new commit";
}

/** Token (and the Atlassian email for Bitbucket). Lives only while the sheet is open, so the token is gone when it closes. */
function ConnectForm({
  provider,
  busy,
  onConnect,
}: {
  provider: GitProvider;
  busy: boolean;
  onConnect: (input: { token: string; email?: string }) => void;
}) {
  const info = GIT_PROVIDER_INFO[provider];
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const emailOk = !info.needsEmail || (email.trim() !== "" && email.includes("@"));
  const canSubmit = token.trim().length >= 8 && emailOk && !busy;

  const submit = () => {
    if (!canSubmit) return;
    onConnect(info.needsEmail ? { token, email: email.trim() } : { token });
  };
  const onEnter = (event: KeyboardEvent) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm leading-5 text-muted-foreground">{info.tokenHelp}</p>
      {info.needsEmail && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`git-email-${provider}`} className="text-sm font-medium">
            Atlassian email
          </label>
          <Input
            id={`git-email-${provider}`}
            type="email"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            onKeyDown={onEnter}
            disabled={busy}
          />
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`git-token-${provider}`} className="text-sm font-medium">
          Access token
        </label>
        <Input
          id={`git-token-${provider}`}
          type="password"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={token}
          onChange={(event) => setToken(event.target.value)}
          onKeyDown={onEnter}
          disabled={busy}
        />
        <a
          href={info.tokenUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 self-start text-sm text-brand underline-offset-4 hover:underline"
        >
          {info.tokenLabel}
          <ExternalLink aria-hidden="true" className="size-3.5" />
        </a>
      </div>
      <Button onClick={submit} disabled={!canSubmit}>
        {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
        Connect {info.label}
      </Button>
    </div>
  );
}

/** Repository name, Private or Public, Bitbucket workspace, and the push. */
function PushForm({
  provider,
  connection,
  projectName,
  git,
}: {
  provider: GitProvider;
  connection: GitConnection;
  projectName: string;
  git: GitPush;
}) {
  const info = GIT_PROVIDER_INFO[provider];
  const [repo, setRepo] = useState(() => suggestedRepoName(projectName));
  const [workspace, setWorkspace] = useState("");
  const [visibility, setVisibility] = useState<GitVisibility>("private");
  const valid = isValidRepoName(provider, repo);
  const pushing = git.pushing === provider;
  const result = git.results[provider];
  const canOpen = result !== undefined && result.repoUrl.startsWith(info.repoUrlPrefix);

  const push = () => {
    if (!valid || git.working) return;
    git.push(provider, { repo, visibility, ...(info.supportsWorkspace && workspace.trim() !== "" ? { workspace } : {}) });
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm font-medium">Connected as {connection.accountLogin}</p>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`git-repo-${provider}`} className="text-sm font-medium">
          Repository name
        </label>
        <Input
          id={`git-repo-${provider}`}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={repo}
          onChange={(event) => setRepo(event.target.value)}
          aria-invalid={!valid}
          aria-describedby={valid ? undefined : `git-repo-error-${provider}`}
          disabled={git.working}
        />
        {!valid && (
          <p id={`git-repo-error-${provider}`} className="text-xs text-destructive">
            {info.repoNameHint}
          </p>
        )}
      </div>

      {info.supportsWorkspace && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`git-workspace-${provider}`} className="text-sm font-medium">
            Workspace <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <Input
            id={`git-workspace-${provider}`}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="Leave empty to use your own workspace"
            value={workspace}
            onChange={(event) => setWorkspace(event.target.value)}
            disabled={git.working}
          />
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <span id={`git-visibility-${provider}`} className="text-sm font-medium">
          Visibility
        </span>
        <div role="radiogroup" aria-labelledby={`git-visibility-${provider}`} className="flex gap-2">
          {(["private", "public"] as const).map((option) => {
            const selected = visibility === option;
            return (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={git.working}
                onClick={() => setVisibility(option)}
                className={cn(
                  "h-9 flex-1 rounded-md border text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                  selected ? "border-primary text-foreground" : "text-muted-foreground hover:bg-accent",
                )}
              >
                {option === "private" ? "Private" : "Public"}
              </button>
            );
          })}
        </div>
      </div>

      <p className="text-xs leading-5 text-muted-foreground">The first push creates the repository. Later pushes add a commit.</p>

      {result !== undefined && (
        <div className="flex flex-col gap-1.5 rounded-xl border p-3" aria-live="polite">
          <p className="text-sm font-medium">{resultTitle(result)}</p>
          <p className="text-xs break-all text-muted-foreground">
            {result.owner}/{result.repo} · {result.branch}
          </p>
          {canOpen && (
            <a
              href={result.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-brand underline-offset-4 hover:underline"
            >
              <ExternalLink aria-hidden="true" className="size-4" />
              Open on {info.label}
            </a>
          )}
        </div>
      )}

      <Button onClick={push} disabled={!valid || git.working}>
        {pushing ? (
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        ) : (
          <GitBranch aria-hidden="true" className="size-4" />
        )}
        Push to {info.label}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="self-center text-muted-foreground"
        onClick={() => git.disconnect(provider)}
        disabled={git.working}
      >
        {git.busy === "disconnecting" && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
        Disconnect
      </Button>
    </div>
  );
}

/**
 * Git push: GitHub | Bitbucket. All state lives in useGitPush, which the project screen owns, so a
 * push that is running and its result survive closing this sheet. This only draws it:
 *   loading        asking which accounts are connected
 *   not connected  token form (Bitbucket also asks for the email)
 *   connected      repository name, Private or Public, Bitbucket workspace, Push, Disconnect
 */
export function GitSheet({
  open,
  onOpenChange,
  projectName,
  git,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectName: string;
  git: GitPush;
}) {
  const [provider, setProvider] = useState<GitProvider>("github");
  const { connections } = git;
  const connection = connections.data?.find((item) => item.provider === provider) ?? null;
  const error = git.errors[provider];

  let body: ReactNode;
  if (connections.data === undefined && connections.isError) {
    body = (
      <div className="flex flex-col gap-3">
        <p role="status" className="text-sm text-destructive">
          Couldn&apos;t check your connections. {describeApiError(connections.error)}
        </p>
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => void connections.refetch()}
          disabled={connections.isFetching}
        >
          Try again
        </Button>
      </div>
    );
  } else if (connections.data === undefined) {
    body = (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-busy="true">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        Loading
      </p>
    );
  } else if (connection === null) {
    body = (
      <ConnectForm
        key={provider}
        provider={provider}
        busy={git.busy === "connecting"}
        onConnect={(input) => git.connect(provider, input)}
      />
    );
  } else {
    body = <PushForm key={provider} provider={provider} connection={connection} projectName={projectName} git={git} />;
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Push to Git">
      <div role="tablist" aria-label="Git provider" className="flex gap-5 border-b">
        {GIT_PROVIDERS.map((item) => {
          const selected = item === provider;
          return (
            <button
              key={item}
              type="button"
              role="tab"
              id={`git-tab-${item}`}
              aria-selected={selected}
              aria-controls="git-tabpanel"
              onClick={() => setProvider(item)}
              className={cn(
                "-mb-px border-b-2 pb-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {GIT_PROVIDER_INFO[item].label}
            </button>
          );
        })}
      </div>
      <div id="git-tabpanel" role="tabpanel" aria-labelledby={`git-tab-${provider}`} className="flex flex-col gap-4">
        {body}
        {error !== undefined && (
          <p role="status" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
}
