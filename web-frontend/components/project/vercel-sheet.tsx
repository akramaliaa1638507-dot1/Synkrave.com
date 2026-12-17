"use client";

import { CircleCheck, ExternalLink, LoaderCircle, Rocket } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import type { VercelPreview } from "@/hooks/use-vercel-preview";
import { describeApiError } from "@/lib/api/describe-error";
import { VERCEL_TOKEN_URL, isOpenableDeploymentUrl, isValidTeamId, type VercelDeployment } from "@/lib/api/vercel";

function stateTitle(deployment: VercelDeployment): string {
  switch (deployment.state) {
    case "queued":
      return "Queued";
    case "building":
      return "Building";
    case "ready":
      return "Ready";
    case "error":
      return "The preview failed";
    case "canceled":
      return "The preview was canceled";
  }
}

/** Token and optional team id. Lives only while the sheet is open, so the token is gone when it closes. */
function ConnectForm({ busy, onConnect }: { busy: boolean; onConnect: (input: { token: string; teamId?: string }) => void }) {
  const [token, setToken] = useState("");
  const [teamId, setTeamId] = useState("");
  const teamIdBad = !isValidTeamId(teamId);
  const canSubmit = token.trim().length >= 8 && !teamIdBad && !busy;

  const submit = () => {
    if (!canSubmit) return;
    const trimmedTeam = teamId.trim();
    onConnect(trimmedTeam === "" ? { token } : { token, teamId: trimmedTeam });
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm leading-5 text-muted-foreground">
        Connect your Vercel account to see your website live. Create an access token on Vercel and paste it here. Pick the account or team
        you want previews to go to.
      </p>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="vercel-token" className="text-sm font-medium">
          Access token
        </label>
        <Input
          id="vercel-token"
          type="password"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={token}
          onChange={(event) => setToken(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              submit();
            }
          }}
          disabled={busy}
        />
        <a
          href={VERCEL_TOKEN_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 self-start text-sm text-brand underline-offset-4 hover:underline"
        >
          Create a token on Vercel
          <ExternalLink aria-hidden="true" className="size-3.5" />
        </a>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="vercel-team" className="text-sm font-medium">
          Team id <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Input
          id="vercel-team"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="team_abc123"
          value={teamId}
          onChange={(event) => setTeamId(event.target.value)}
          aria-invalid={teamIdBad}
          aria-describedby={teamIdBad ? "vercel-team-error" : undefined}
          disabled={busy}
        />
        {teamIdBad && (
          <p id="vercel-team-error" className="text-xs text-destructive">
            A team id looks like team_abc123.
          </p>
        )}
      </div>
      <Button onClick={submit} disabled={!canSubmit}>
        {busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
        Connect Vercel
      </Button>
    </div>
  );
}

/**
 * Preview on Vercel (website projects). All state and all waiting live in useVercelPreview, which
 * the project screen owns, so a deploy goes on while this sheet is closed. This only draws it:
 *   loading        asking whether Vercel is connected
 *   not connected  token and team id form
 *   connected      "Connected as <account>", Deploy preview / Deploy again, Disconnect
 *   deploying      Queued, Building, Ready (with "Open preview"), or "Check again" after a long wait
 */
export function VercelSheet({
  open,
  onOpenChange,
  vercel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  vercel: VercelPreview;
}) {
  const { connection, deployment } = vercel;
  const connected = connection.data ?? null;
  const canOpen = deployment !== null && deployment.ready && isOpenableDeploymentUrl(deployment.url);

  let body: ReactNode;
  if (connection.data === undefined && connection.isError) {
    body = (
      <div className="flex flex-col gap-3">
        <p role="status" className="text-sm text-destructive">
          Couldn&apos;t check your Vercel connection. {describeApiError(connection.error)}
        </p>
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={() => void connection.refetch()}
          disabled={connection.isFetching}
        >
          Try again
        </Button>
      </div>
    );
  } else if (connection.data === undefined) {
    body = (
      <p className="flex items-center gap-2 text-sm text-muted-foreground" aria-busy="true">
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
        Loading
      </p>
    );
  } else if (connected === null) {
    body = <ConnectForm busy={vercel.connecting} onConnect={vercel.connect} />;
  } else {
    body = (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">
            Connected as {connected.accountLogin}
            {connected.teamId !== null ? ` · team ${connected.teamId}` : ""}
          </p>
          <p className="text-sm leading-5 text-muted-foreground">
            Publishes a draft of your website to your Vercel account so you can look at it in a browser. Forms are not active in the
            preview, and the content comes straight from your saved blueprint.
          </p>
        </div>

        {deployment !== null && (
          <div className="flex flex-col gap-2 rounded-xl border p-3">
            <p className="flex items-center gap-2 text-sm font-medium" aria-live="polite">
              {deployment.ready ? (
                <CircleCheck aria-hidden="true" className="size-4 text-success" />
              ) : vercel.failed ? null : vercel.stillBuilding ? null : (
                <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
              )}
              {stateTitle(deployment)}
            </p>
            {vercel.building && (
              <p className="text-xs text-muted-foreground">This usually takes under a minute. You can close this and keep working.</p>
            )}
            {vercel.stillBuilding && (
              <>
                <p className="text-xs text-muted-foreground">It&apos;s taking longer than usual. The build is still running on Vercel.</p>
                <Button variant="outline" size="sm" className="self-start" onClick={vercel.checkAgain} disabled={vercel.working}>
                  Check again
                </Button>
              </>
            )}
            {canOpen && (
              <>
                <p className="text-xs break-all text-muted-foreground select-all">{deployment.url}</p>
                <a
                  href={deployment.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-brand underline-offset-4 hover:underline"
                >
                  <ExternalLink aria-hidden="true" className="size-4" />
                  Open preview
                </a>
                <p className="text-xs leading-5 text-muted-foreground">
                  If the link asks you or others to sign in to Vercel, change the project&apos;s Deployment Protection in your Vercel
                  settings.
                </p>
              </>
            )}
          </div>
        )}

        <Button onClick={vercel.deploy} disabled={vercel.working || vercel.building}>
          {vercel.deploying ? (
            <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />
          ) : (
            <Rocket aria-hidden="true" className="size-4" />
          )}
          {deployment === null ? "Deploy preview" : "Deploy again"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="self-center text-muted-foreground"
          onClick={vercel.disconnect}
          disabled={vercel.working}
        >
          {vercel.disconnecting && <LoaderCircle aria-hidden="true" className="size-4 animate-spin" />}
          Disconnect
        </Button>
      </div>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Preview on Vercel">
      {body}
      {vercel.error !== null && (
        <p role="status" className="text-sm text-destructive">
          {vercel.error}
        </p>
      )}
    </Sheet>
  );
}
