import type { PhotoPayload } from "@/lib/api/read-images";

/**
 * Gets one picture ready to send: scaled down so the long side is at most 1500 px, saved again as
 * a JPEG, and squeezed until it is under the size limit.
 *
 * Saving it again through a canvas does two useful things besides the size: it removes the hidden
 * data a phone puts in a photo (where it was taken, the camera model), and it turns every accepted
 * type into one the server can check. Nothing leaves the browser unscaled.
 *
 * The limit must stay in step with the server (backend/src/routes/readImages.ts allows 960,000
 * base64 characters per picture, about 720 KB of picture). This keeps 700 KB.
 */

export const MAX_LONG_SIDE_PX = 1500;
export const MAX_PICTURE_BYTES = 700 * 1024;
/** What a person may pick. The server accepts the same three. */
export const ACCEPTED_TYPES: readonly string[] = ["image/jpeg", "image/png", "image/webp"];
/** A picture file larger than this is refused before decoding it, so a huge file cannot freeze the page. */
const MAX_INPUT_BYTES = 25 * 1024 * 1024;

export class PictureError extends Error {}

export interface PreparedPhoto extends PhotoPayload {
  /** An object URL for the thumbnail. The owner must call URL.revokeObjectURL when done. */
  previewUrl: string;
}

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      // Fall through to the slower path below.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new PictureError("Couldn't read that picture."));
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma === -1 ? "" : result.slice(comma + 1));
    };
    reader.readAsDataURL(blob);
  });
}

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  if (!ACCEPTED_TYPES.includes(file.type)) {
    throw new PictureError("Only JPG, PNG and WebP pictures work.");
  }
  if (file.size > MAX_INPUT_BYTES) {
    throw new PictureError("That picture is too large. Pick one under 25 MB.");
  }

  let source: ImageBitmap | HTMLImageElement;
  try {
    source = await decode(file);
  } catch {
    throw new PictureError("Couldn't open that picture. Try another one.");
  }

  const width = "naturalWidth" in source ? source.naturalWidth : source.width;
  const height = "naturalHeight" in source ? source.naturalHeight : source.height;
  if (width < 1 || height < 1) {
    throw new PictureError("Couldn't open that picture. Try another one.");
  }

  let scale = Math.min(1, MAX_LONG_SIDE_PX / Math.max(width, height));
  let quality = 0.85;
  let blob: Blob | null = null;

  // Up to six tries: first lower the quality, then the size, until it fits.
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const context = canvas.getContext("2d");
    if (context === null) throw new PictureError("This browser can't prepare pictures.");
    // JPEG has no transparency, so a transparent PNG would turn black without this.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    blob = await toBlob(canvas, quality);
    if (blob !== null && blob.size <= MAX_PICTURE_BYTES) break;
    if (quality > 0.6) {
      quality -= 0.1;
    } else {
      scale *= 0.8;
    }
  }

  if ("close" in source) source.close();
  if (blob === null || blob.size > MAX_PICTURE_BYTES) {
    throw new PictureError("Couldn't make that picture small enough. Try another one.");
  }

  const data = await blobToBase64(blob);
  if (data === "") throw new PictureError("Couldn't read that picture.");
  return { mediaType: "image/jpeg", data, previewUrl: URL.createObjectURL(blob) };
}
