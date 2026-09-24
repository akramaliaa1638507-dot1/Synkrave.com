import { Platform, Share } from "react-native";
import type { BlueprintView } from "./api";

/**
 * Turns a blueprint into a downloadable JSON file.
 *
 * - toExportFile is pure: it decides the file name and content.
 * - deliverExportFile hands the file to the person. In a browser it starts a download.
 *   On a phone it opens the system share sheet with the JSON text, because saving straight to the
 *   phone's storage needs a sharing module this project does not include yet.
 */

export interface ExportFile {
  filename: string;
  content: string;
  mimeType: string;
}

export type DeliveryResult = "downloaded" | "shared" | "dismissed";

const MAX_SLUG_LENGTH = 48;

export function slugify(value: string): string {
  const slug = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, "");
  return slug === "" ? "blueprint" : slug;
}

export function toExportFile(blueprint: BlueprintView): ExportFile {
  return {
    filename: `${slugify(blueprint.app_name)}-blueprint.json`,
    content: `${JSON.stringify(blueprint, null, 2)}\n`,
    mimeType: "application/json;charset=utf-8",
  };
}

export async function deliverExportFile(file: ExportFile): Promise<DeliveryResult> {
  if (Platform.OS === "web" && typeof document !== "undefined" && typeof URL !== "undefined") {
    const blob = new Blob([file.content], { type: file.mimeType });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = file.filename;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    // Give the browser a moment to start the download before the address is released.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return "downloaded";
  }

  const result = await Share.share({ title: file.filename, message: file.content });
  return result.action === Share.dismissedAction ? "dismissed" : "shared";
}

/** Copies text to the clipboard where the platform allows it. Returns false when it cannot. */
export async function copyText(text: string): Promise<boolean> {
  if (
    Platform.OS === "web" &&
    typeof navigator !== "undefined" &&
    navigator.clipboard !== undefined &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}
