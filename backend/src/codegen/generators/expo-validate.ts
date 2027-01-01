import type { StoredBuildSpec } from "../spec-schema";
import type { FileProblem, GeneratedFile } from "../validate-files";
import { EXPO_ACCOUNT_PATHS, hasExpoAccounts } from "./expo-accounts";
import { importsOf } from "./web-validate";
import { camelOf } from "./web-names";

/**
 * Checks specific to a generated Expo app (phase 14), on top of the general file checks. They look for
 * the mistakes that make the app fail to bundle or run on a phone: packages the project does not have,
 * web-only code, HTML tags and className (which React Native ignores or rejects), a screen without a
 * default export, network requests. They read text only, nothing is run. A real bundle in the preview
 * machine is the final word.
 */

const ALLOWED_IMPORT =
  /^(?:\.{1,2}\/|@\/|react(?:\/|$)|react-native(?:\/|$)|expo-router(?:\/|$)|expo-status-bar$|react-native-safe-area-context$|@react-native-async-storage\/async-storage$)/;

const HTML_TAG =
  /(?<![\w$])<(?:div|span|p|h[1-6]|img|button|input|form|ul|ol|li|a|section|main|nav|header|footer|label|textarea|select|table)[\s>/]/;
const BROWSER_API = /\b(?:document|window|localStorage|sessionStorage)\./;

function problem(path: string, code: string, message: string, severity: FileProblem["severity"] = "error"): FileProblem {
  return { path, code, message, severity };
}

export function validateExpoFiles(files: readonly GeneratedFile[], spec: StoredBuildSpec): FileProblem[] {
  const problems: FileProblem[] = [];
  const byPath = new Map(files.map((f) => [f.path, f.content]));

  for (const { path, content } of files) {
    if (!/\.(?:ts|tsx)$/.test(path)) continue;
    // Synkrave's own account code. The model cannot plan or edit these paths.
    if (hasExpoAccounts(spec) && (EXPO_ACCOUNT_PATHS as readonly string[]).includes(path)) continue;

    for (const specifier of importsOf(content)) {
      if (!ALLOWED_IMPORT.test(specifier)) {
        problems.push(
          problem(
            path,
            "unknown_dependency",
            `Imports "${specifier}". Only react, react-native, expo-router, expo-status-bar, react-native-safe-area-context, async-storage and project files are allowed.`,
          ),
        );
      }
    }
    if (path.endsWith(".tsx")) {
      if (HTML_TAG.test(content)) {
        problems.push(problem(path, "html_tag_in_native", "Uses an HTML tag. React Native has View, Text, Pressable and so on."));
      }
      if (/\bclassName\s*=/.test(content)) {
        problems.push(problem(path, "classname_used", "Uses className. React Native has no CSS classes: use StyleSheet.create."));
      }
    }
    if (/^app\/.+\.tsx$/.test(path) && !/export\s+default\b/.test(content)) {
      problems.push(problem(path, "missing_default_export", "A screen file needs a default export."));
    }
    if (BROWSER_API.test(content)) {
      problems.push(problem(path, "web_api", "Uses a browser API (document, window or localStorage). The app must run on a phone."));
    }
    if (/\bfetch\s*\(\s*['"`]https?:/.test(content) || /\baxios\b/.test(content) || /\bXMLHttpRequest\b/.test(content)) {
      problems.push(problem(path, "external_request", "Makes a network request. This app has no backend."));
    }
    if (/\beval\s*\(|new\s+Function\s*\(/.test(content)) {
      problems.push(problem(path, "unsafe_code", "Uses eval or new Function."));
    }
    if (/\buri\s*:\s*["']https?:\/\//.test(content)) {
      problems.push(problem(path, "remote_image", "Loads a resource from another site.", "warning"));
    }
    if (/\bprocess\.env\.(?!NODE_ENV\b)/.test(content)) {
      problems.push(problem(path, "env_use", "Reads an environment variable. This app needs none.", "warning"));
    }
  }

  const dataFile = byPath.get("lib/data.ts");
  if (dataFile !== undefined) {
    for (const dataType of spec.data_types) {
      const name = `${camelOf(dataType.id)}Rows`;
      if (!new RegExp(`export\\s+const\\s+${name}\\b`).test(dataFile)) {
        problems.push(problem("lib/data.ts", "missing_data_export", `Must export "${name}".`));
      }
    }
  }
  return problems;
}
