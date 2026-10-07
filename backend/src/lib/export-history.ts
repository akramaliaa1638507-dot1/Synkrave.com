import { eq } from "drizzle-orm";
import { db, exportHistory, type ExportChannel } from "../db";

/**
 * Records every export to a remote service in the export_history table (it already exists).
 *
 *   const id = await startExport({ userId, projectId, channel: "github", destination: "my-repo" })
 *   await completeExport(id, "https://github.com/me/my-repo")      // on success
 *   await failExport(id, "GitHub no longer accepts your saved token.") // on failure
 *
 * The table's own rules shape this file: a remote export must have a destination from the
 * start, and a failed row must carry an error message. failExport never throws, so a problem
 * writing the history can never hide the real error the person needs to see.
 */

const MAX_MESSAGE_CHARS = 500;

export async function startExport(input: {
  userId: string;
  projectId: string;
  channel: ExportChannel;
  destination: string;
}): Promise<string> {
  const [row] = await db
    .insert(exportHistory)
    .values({
      userId: input.userId,
      projectId: input.projectId,
      channel: input.channel,
      status: "pending",
      destination: input.destination,
    })
    .returning({ id: exportHistory.id });
  return (row as { id: string }).id;
}

export async function completeExport(id: string, destination: string): Promise<void> {
  await db
    .update(exportHistory)
    .set({ status: "completed", destination, completedAt: new Date() })
    .where(eq(exportHistory.id, id));
}

export async function failExport(id: string, message: string): Promise<void> {
  try {
    await db
      .update(exportHistory)
      .set({
        status: "failed",
        errorMessage: message.trim().slice(0, MAX_MESSAGE_CHARS) || "Export failed.",
        completedAt: new Date(),
      })
      .where(eq(exportHistory.id, id));
  } catch {
    // Deliberately ignored. See the note at the top of this file.
  }
}
