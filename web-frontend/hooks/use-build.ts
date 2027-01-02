"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBuildSpec,
  decideFix,
  fetchBuild,
  fetchBuildFile,
  fetchBuildSpec,
  fetchBuilds,
  fetchFixes,
  probeModeA,
  proposeFix,
  startBuild,
  type BuildJob,
  type CapabilityReport,
} from "@/lib/api/build";

/**
 * Mode A builds on the web. Everything here is only used for testers: useModeA answers false for everyone
 * else, so the Create screen and the project list stay exactly as they are.
 */

/** Whether the person may use Mode A. Asked once, then remembered for the session. */
export function useModeA(userId: string): { available: boolean; loaded: boolean } {
  const query = useQuery({
    queryKey: ["mode-a", userId],
    queryFn: ({ signal }) => probeModeA(signal),
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  return { available: query.data === true, loaded: !query.isPending };
}

/** Describe it, get a spec, start the build. Resolves with the id of the new build. */
export function useStartBuild(userId: string, confirm: (report: CapabilityReport) => Promise<boolean>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { prompt: string; model?: string }): Promise<{ jobId: string } | null> => {
      const { specId, capabilities } = await createBuildSpec(input.prompt, input.model);
      if (capabilities !== undefined && !(await confirm(capabilities))) return null;
      return startBuild(specId);
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["builds", userId] }),
  });
}

export function useBuilds(userId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["builds", userId],
    queryFn: ({ signal }) => fetchBuilds(signal),
    enabled,
    staleTime: 15_000,
    retry: false,
  });
}

const POLL_MS = 3000;

/** One build. Checks again every few seconds until it has finished or failed. */
export function useBuild(userId: string, jobId: string) {
  return useQuery({
    queryKey: ["build", userId, jobId],
    queryFn: ({ signal }) => fetchBuild(jobId, signal),
    refetchInterval: (query) => {
      const job: BuildJob | undefined = query.state.data;
      return job !== undefined && (job.status === "completed" || job.status === "failed") ? false : POLL_MS;
    },
    refetchOnWindowFocus: false,
  });
}

export function useBuildName(specId: string | undefined) {
  return useQuery({
    queryKey: ["build-spec", specId],
    queryFn: ({ signal }) => fetchBuildSpec(specId as string, signal),
    enabled: specId !== undefined,
    staleTime: Infinity,
    retry: false,
  });
}

export function useBuildFile(jobId: string, path: string | null) {
  return useQuery({
    queryKey: ["build-file", jobId, path],
    queryFn: ({ signal }) => fetchBuildFile(jobId, path as string, signal),
    enabled: path !== null,
    staleTime: 30_000,
    retry: false,
  });
}

export function useFixes(userId: string, jobId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["build-fixes", userId, jobId],
    queryFn: ({ signal }) => fetchFixes(jobId, signal),
    enabled,
    retry: false,
  });
}

/** Ask for a fix, then accept, reject or undo it. Any change of the files refreshes the file list and the opened files. */
export function useFixActions(userId: string, jobId: string) {
  const queryClient = useQueryClient();
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["build-fixes", userId, jobId] });
    await queryClient.invalidateQueries({ queryKey: ["build", userId, jobId] });
    await queryClient.invalidateQueries({ queryKey: ["build-file", jobId] });
  };
  const propose = useMutation({ mutationFn: (instruction: string) => proposeFix(jobId, instruction), onSettled: refresh });
  const decide = useMutation({
    mutationFn: (input: { fixId: string; action: "accept" | "reject" | "undo" }) => decideFix(jobId, input.fixId, input.action),
    onSettled: refresh,
  });
  return { propose, decide };
}
