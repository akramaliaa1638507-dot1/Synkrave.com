import { apiFetch } from "@/lib/api/client";

/**
 * Asks the server to read photos into text. Written by hand from backend/src/routes/readImages.ts.
 *
 *   POST /api/generate/read-images   { images: [{ mediaType, data }], prompt?, model? }
 *     -> { success: true, text, creditsCharged }
 *
 * Paid plans only. It spends credits (the real cost of the read, at least one). The pictures are
 * not stored by the server.
 */

/** Must equal MAX_IMAGES in backend/src/routes/readImages.ts. */
export const MAX_PHOTOS = 3;

export interface PhotoPayload {
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  /** Base64 only, no data: prefix. */
  data: string;
}

export interface ReadImagesResult {
  text: string;
  creditsCharged: number;
}

export async function readImagesRequest(
  input: { images: PhotoPayload[]; prompt: string; model: string | undefined },
  signal?: AbortSignal,
): Promise<ReadImagesResult> {
  const data = await apiFetch<{ success: true; text: string; creditsCharged: number }>("/api/generate/read-images", {
    method: "POST",
    body: {
      images: input.images,
      ...(input.prompt.trim() !== "" ? { prompt: input.prompt.trim() } : {}),
      ...(input.model !== undefined ? { model: input.model } : {}),
    },
    signal,
  });
  return { text: data.text, creditsCharged: data.creditsCharged };
}
