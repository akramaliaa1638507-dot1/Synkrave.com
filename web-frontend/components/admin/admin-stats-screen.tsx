"use client";

import { LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";
import { AdminAiBalanceCard } from "@/components/admin/admin-ai-balance-card";
import { AdminHeader } from "@/components/admin/admin-parts";
import { useAdminStats } from "@/hooks/use-admin";
import { describeApiError } from "@/lib/api/describe-error";

const TIERS = ["free", "starter", "pro", "elite", "enterprise"];

function usd(value: number): string {
  return value >= 1 ? `$${value.toFixed(2)}` : `$${value.toFixed(4)}`;
}

function StatCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2 rounded-[14px] border bg-card p-3.5">
      <h2 className="mb-0.5 text-[15px] font-bold">{title}</h2>
      {children}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 text-[13px]">
      <span className="shrink text-muted-foreground">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  );
}

function SubHeading({ text }: { text: string }) {
  return <p className="mt-2 text-xs font-semibold tracking-[0.05em] text-muted-foreground uppercase">{text}</p>;
}

/**
 * Admin usage numbers, ported from mobile-app/app/admin/stats.tsx: users, generations over the last
 * 30 days, projects and feedback. No revenue yet. "Signed in (7 days)" counts last sign-ins, so
 * someone who stays signed in is undercounted. AI cost only includes runs that recorded one.
 */
export function AdminStatsScreen({ userId }: { userId: string }) {
  const query = useAdminStats(userId);
  const stats = query.data;

  const failureRate =
    stats !== undefined && stats.generations.last30 > 0
      ? `${Math.round((stats.generations.failed30 / stats.generations.last30) * 1000) / 10}%`
      : "n/a";

  return (
    <div className="flex flex-col gap-3 pb-12">
      <AdminHeader
        title="Admin: Stats"
        backHref="/admin"
        backLabel="Back to users"
        onRefresh={() => void query.refetch()}
        refreshing={query.isFetching}
      />

      {query.isPending && (
        <div className="flex justify-center py-8" aria-busy="true">
          <LoaderCircle aria-hidden="true" className="size-6 animate-spin text-brand" />
        </div>
      )}

      {query.isError && stats === undefined && (
        <p role="status" className="py-8 text-center text-sm text-destructive">
          Couldn&apos;t load stats. {describeApiError(query.error)}
        </p>
      )}

      <AdminAiBalanceCard userId={userId} />

      {stats !== undefined && (
        <>
          <StatCard title="Users">
            <Fact label="Total" value={String(stats.users.total)} />
            <Fact label="New (7 days)" value={String(stats.users.new7)} />
            <Fact label="New (30 days)" value={String(stats.users.new30)} />
            <Fact label="Signed in (7 days)" value={String(stats.users.active7)} />
            <Fact label="Disabled" value={String(stats.users.disabled)} />
            <SubHeading text="By plan" />
            {TIERS.map((tier) => (
              <Fact key={tier} label={tier} value={String(stats.users.byTier[tier] ?? 0)} />
            ))}
          </StatCard>

          <StatCard title="Generations (last 30 days)">
            <Fact label="Last 7 days" value={String(stats.generations.last7)} />
            <Fact label="Last 30 days" value={String(stats.generations.last30)} />
            <Fact label="Completed" value={String(stats.generations.completed30)} />
            <Fact label="Failed" value={`${stats.generations.failed30} (${failureRate})`} />
            <Fact label="Pending" value={String(stats.generations.pending30)} />
            <Fact label="AI cost, 7 days" value={usd(stats.generations.costUsd7)} />
            <Fact label="AI cost, 30 days" value={usd(stats.generations.costUsd30)} />
            {stats.generations.discardedPreviews !== undefined && (
              <>
                <Fact
                  label="Discarded previews, 30 days"
                  value={`${stats.generations.discardedPreviews.last30} previews, ${usd(stats.generations.discardedPreviews.costUsd30)}`}
                />
                <Fact
                  label="Total AI cost, 30 days"
                  value={usd(stats.generations.costUsd30 + stats.generations.discardedPreviews.costUsd30)}
                />
              </>
            )}
            <SubHeading text="Top models" />
            {stats.generations.topModels.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">No generations yet.</p>
            ) : (
              stats.generations.topModels.map((row) => (
                <Fact key={row.model} label={row.model} value={`${row.count} runs, ${usd(row.costUsd)}`} />
              ))
            )}
          </StatCard>

          <StatCard title="Projects">
            <Fact label="Total" value={String(stats.projects.total)} />
            <Fact label="New (7 days)" value={String(stats.projects.new7)} />
          </StatCard>

          <StatCard title="Feedback">
            <Fact label="Total" value={String(stats.feedback.total)} />
            <Fact label="Not yet reviewed" value={String(stats.feedback.unread)} />
            <Fact label="Average rating" value={stats.feedback.total > 0 ? `${stats.feedback.averageRating} / 5` : "none yet"} />
          </StatCard>

          <p className="mt-1 text-xs leading-[17px] text-muted-foreground">
            Updated {new Date(stats.generatedAt).toLocaleString()}. No revenue figures yet. &quot;Signed in&quot; counts last sign-ins only,
            and AI cost only includes generations that recorded one, so both can read low.
          </p>
        </>
      )}
    </div>
  );
}
