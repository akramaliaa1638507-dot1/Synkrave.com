"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_PHOTOS, type PhotoPayload } from "@/lib/api/read-images";
import { ACCEPTED_TYPES, PictureError, preparePhoto, type PreparedPhoto } from "@/lib/images/prepare-image";

/**
 * The pictures attached to the prompt box. At most three. Each one is scaled down in the browser
 * before it is kept (lib/images/prepare-image.ts), so what is held here is already small.
 *
 * Nothing is saved anywhere: the pictures live in this component's memory until the AI has read
 * them or the person removes them. Thumbnail URLs are released when a picture goes away and when
 * the screen closes.
 */
export interface Attachment extends PreparedPhoto {
  id: string;
}

export function usePhotoAttachments() {
  const [items, setItems] = useState<Attachment[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // What is held right now, for the cleanup below and to count without waiting for a re-render.
  const heldRef = useRef<Attachment[]>([]);
  const counterRef = useRef(0);

  useEffect(() => {
    return () => {
      for (const item of heldRef.current) URL.revokeObjectURL(item.previewUrl);
    };
  }, []);

  const commit = useCallback((next: Attachment[]) => {
    heldRef.current = next;
    setItems(next);
  }, []);

  const add = useCallback(
    async (files: readonly File[]) => {
      setProblem(null);
      const pictures = files.filter((file) => file.type.startsWith("image/"));
      if (pictures.length === 0) {
        if (files.length > 0) setProblem("Only JPG, PNG and WebP pictures work.");
        return;
      }
      const room = MAX_PHOTOS - heldRef.current.length;
      if (room <= 0) {
        setProblem(`You can add up to ${MAX_PHOTOS} photos.`);
        return;
      }
      const chosen = pictures.slice(0, room);
      const skipped = pictures.length - chosen.length;

      setPreparing(true);
      const prepared: Attachment[] = [];
      let failure: string | null = null;
      for (const file of chosen) {
        if (!ACCEPTED_TYPES.includes(file.type)) {
          failure = "Only JPG, PNG and WebP pictures work.";
          continue;
        }
        try {
          const photo = await preparePhoto(file);
          counterRef.current += 1;
          prepared.push({ ...photo, id: `photo-${counterRef.current}` });
        } catch (error) {
          failure = error instanceof PictureError ? error.message : "Couldn't open that picture. Try another one.";
        }
      }
      // The screen may have closed while the pictures were being prepared.
      commit([...heldRef.current, ...prepared].slice(0, MAX_PHOTOS));
      setPreparing(false);
      if (failure !== null) setProblem(failure);
      else if (skipped > 0) setProblem(`Only the first ${MAX_PHOTOS} photos were added.`);
    },
    [commit],
  );

  const remove = useCallback(
    (id: string) => {
      const target = heldRef.current.find((item) => item.id === id);
      if (target !== undefined) URL.revokeObjectURL(target.previewUrl);
      commit(heldRef.current.filter((item) => item.id !== id));
      setProblem(null);
    },
    [commit],
  );

  const clear = useCallback(() => {
    for (const item of heldRef.current) URL.revokeObjectURL(item.previewUrl);
    commit([]);
    setProblem(null);
  }, [commit]);

  const payload = useCallback(
    (): PhotoPayload[] => heldRef.current.map(({ mediaType, data }) => ({ mediaType, data })),
    [],
  );

  return { items, preparing, problem, setProblem, add, remove, clear, payload, full: items.length >= MAX_PHOTOS };
}

export type PhotoAttachments = ReturnType<typeof usePhotoAttachments>;
