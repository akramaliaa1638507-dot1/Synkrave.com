import { apiFetch } from "@/lib/api/client";

/** Sends a short recording to the server and gets the words back (needs OPENAI_API_KEY on the server). */
export async function transcribeAudio(blob: Blob, language: string): Promise<string> {
  const audio = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("The recording could not be read."));
    reader.readAsDataURL(blob);
  });
  const result = await apiFetch<{ text: string }>("/api/voice/transcribe", {
    method: "POST",
    body: { audio, mimeType: blob.type || "audio/webm", language },
  });
  return result.text;
}
