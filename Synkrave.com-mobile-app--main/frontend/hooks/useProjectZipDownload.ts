import { useCallback, useRef, useState } from "react";
import { useToast } from "@/components/ui/Toast";
import { isUnauthenticated, userFacingMessage } from "@/lib/api";
import { downloadProjectZip } from "@/lib/projectExport";

/**
 * React access to the project ZIP download.
 *
 *   const zip = useProjectZipDownload();
 *   await zip.download(projectId, projectName);
 *   zip.busy   // true while the file is being fetched, use it to disable the button
 *
 * Shows its own success and error messages. A second press while one download is running is
 * ignored. A signed-out error is left to the app's sign-in handling, like the other screens.
 */

export interface UseProjectZipDownload {
  busy: boolean;
  download: (projectId: string, projectName: string) => Promise<void>;
}

export function useProjectZipDownload(): UseProjectZipDownload {
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const download = useCallback(async (projectId: string, projectName: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const outcome = await downloadProjectZip(projectId, projectName);
      if (outcome === "downloaded") {
        toastRef.current.success("ZIP downloaded", "Look in your downloads.");
      } else {
        toastRef.current.info("Open synkrave.com to download", "ZIP download works in the browser for now.");
      }
    } catch (e) {
      if (!isUnauthenticated(e)) {
        toastRef.current.error("Couldn't download ZIP", userFacingMessage(e));
      }
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  return { busy, download };
}
