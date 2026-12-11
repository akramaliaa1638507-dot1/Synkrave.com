import { ExportBundleError } from "./export-bundle";
import { HttpError } from "./http";

/**
 * Turns the pure export builder's errors into HTTP errors. Shared by every export route
 * (ZIP download, GitHub, and later Bitbucket and Deploy).
 *
 *   try { bundle = buildProjectExport(...) } catch (error) { throw exportErrorToHttp(error) }
 *
 * Anything that is not an ExportBundleError is a bug and is returned unchanged, so the normal
 * error handler turns it into a 500.
 */
export function exportErrorToHttp(error: unknown): unknown {
  if (!(error instanceof ExportBundleError)) {
    return error;
  }
  switch (error.code) {
    case "invalid_blueprint":
      return new HttpError(422, "nothing_to_export", error.message);
    case "bundle_too_large":
      return new HttpError(413, "export_too_large", error.message);
    default:
      // invalid_path / duplicate_path mean our own file list is wrong, not that the caller erred.
      return new HttpError(500, "export_failed", "Couldn't build the export.");
  }
}
