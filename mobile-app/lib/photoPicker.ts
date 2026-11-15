import * as ImagePicker from "expo-image-picker";
import { MAX_PHOTOS, type PhotoPayload } from "./api";

/**
 * Picks pictures from the gallery or the camera and turns them into what the server accepts
 * (POST /api/generate/read-images): base64 only, JPEG, PNG or WebP.
 *
 * The server allows 960,000 base64 characters per picture (backend/src/routes/readImages.ts).
 * The phone is asked to compress at pick time (quality below). expo-image-manipulator is not
 * installed, so the app cannot scale a picture down by size. A picture that is still too big is
 * refused with a clear message instead of being sent and rejected.
 *
 * Nothing is saved: the pictures live in memory until the AI has read them or the person removes them.
 */

/** Same limit as the server. Keep in step with backend/src/routes/readImages.ts. */
export const MAX_BASE64_CHARS = 960_000;
const PICK_QUALITY = 0.5;
const ACCEPTED: readonly string[] = ["image/jpeg", "image/png", "image/webp"];

export class PictureError extends Error {}

export interface PickedPhoto extends PhotoPayload {
  /** Local address for the thumbnail. */
  uri: string;
}

type Source = "gallery" | "camera";

function toPhoto(asset: ImagePicker.ImagePickerAsset): PickedPhoto {
  const mediaType = asset.mimeType ?? "image/jpeg";
  if (!ACCEPTED.includes(mediaType)) {
    throw new PictureError("Only JPG, PNG and WebP pictures work.");
  }
  const data = asset.base64 ?? "";
  if (data === "") {
    throw new PictureError("Couldn't read that picture. Try another one.");
  }
  if (data.length > MAX_BASE64_CHARS) {
    throw new PictureError("That picture is too large. Try a smaller one, or take a screenshot of it.");
  }
  return { mediaType: mediaType as PhotoPayload["mediaType"], data, uri: asset.uri };
}

/**
 * Returns the pictures the person chose (at most `room`). An empty list means they cancelled.
 * Throws PictureError with a sentence that is safe to show.
 */
export async function pickPhotos(source: Source, room: number): Promise<PickedPhoto[]> {
  const limit = Math.max(0, Math.min(room, MAX_PHOTOS));
  if (limit === 0) {
    return [];
  }

  if (source === "camera") {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      throw new PictureError("Camera access is off. Allow it in your phone settings, or pick from the gallery.");
    }
  }

  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ["images"],
    quality: PICK_QUALITY,
    base64: true,
    exif: false,
  };

  const result =
    source === "camera"
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync({
          ...options,
          allowsMultipleSelection: limit > 1,
          selectionLimit: limit,
        });

  if (result.canceled) {
    return [];
  }

  const photos: PickedPhoto[] = [];
  let failure: PictureError | null = null;
  for (const asset of result.assets.slice(0, limit)) {
    try {
      photos.push(toPhoto(asset));
    } catch (error) {
      failure = error instanceof PictureError ? error : new PictureError("Couldn't open that picture. Try another one.");
    }
  }
  if (photos.length === 0 && failure !== null) {
    throw failure;
  }
  return photos;
}
