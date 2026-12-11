import { useCallback, useRef, useState } from "react";
import { MAX_PHOTOS, type PhotoPayload } from "@/lib/api";
import { PictureError, pickPhotos, type PickedPhoto } from "@/lib/photoPicker";

/**
 * The pictures attached to the prompt box. At most three. Nothing is saved anywhere: they live in
 * this hook's memory until the AI has read them or the person removes them.
 * Same behaviour as the website (web-frontend/hooks/use-photo-attachments.ts).
 */
export interface Attachment extends PickedPhoto {
  id: string;
}

export function usePhotoAttachments() {
  const [items, setItems] = useState<Attachment[]>([]);
  const [picking, setPicking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // What is held right now, to count without waiting for a re-render.
  const heldRef = useRef<Attachment[]>([]);
  const counterRef = useRef(0);

  const commit = useCallback((next: Attachment[]) => {
    heldRef.current = next;
    setItems(next);
  }, []);

  const add = useCallback(
    async (source: "gallery" | "camera") => {
      setProblem(null);
      const room = MAX_PHOTOS - heldRef.current.length;
      if (room <= 0) {
        setProblem(`You can add up to ${MAX_PHOTOS} photos.`);
        return;
      }
      setPicking(true);
      try {
        const picked = await pickPhotos(source, room);
        const withIds = picked.map((photo) => {
          counterRef.current += 1;
          return { ...photo, id: `photo-${counterRef.current}` };
        });
        commit([...heldRef.current, ...withIds].slice(0, MAX_PHOTOS));
      } catch (error) {
        setProblem(error instanceof PictureError ? error.message : "Couldn't open that picture. Try another one.");
      } finally {
        setPicking(false);
      }
    },
    [commit],
  );

  const remove = useCallback(
    (id: string) => {
      commit(heldRef.current.filter((item) => item.id !== id));
      setProblem(null);
    },
    [commit],
  );

  const clear = useCallback(() => {
    commit([]);
    setProblem(null);
  }, [commit]);

  const payload = useCallback(
    (): PhotoPayload[] => heldRef.current.map(({ mediaType, data }) => ({ mediaType, data })),
    [],
  );

  return { items, picking, problem, setProblem, add, remove, clear, payload, full: items.length >= MAX_PHOTOS };
}

export type PhotoAttachments = ReturnType<typeof usePhotoAttachments>;
