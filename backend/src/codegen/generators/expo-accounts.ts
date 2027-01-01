import type { FileMap } from "../generator";
import type { StoredBuildSpec } from "../spec-schema";
import { typesFileOf } from "./web-accounts";

/**
 * Real sign-in for the mobile half of a "website and app" build (phase 35). It talks to the website
 * built from the same spec, so both show the same saved data. Synkrave writes these files; chat
 * fixes cannot change them. Nothing here was run through npm or Expo.
 */

export const EXPO_ACCOUNT_PATHS = ["lib/account-types.ts", "lib/account.ts", "app/my-account.tsx"] as const;

export function hasExpoAccounts(spec: StoredBuildSpec): boolean {
  return spec.kind === "website_app" && spec.accounts.needs_login;
}

const CLIENT = `import * as SecureStore from "expo-secure-store";

const BASE = (process.env.EXPO_PUBLIC_API_URL ?? "").replace(/\\/$/, "");
const KEY = "session_token";

export const configured = BASE !== "";
export const getToken = () => SecureStore.getItemAsync(KEY);

async function call(path: string, method: string, body?: unknown): Promise<Response> {
  const token = await getToken();
  const response = await fetch(BASE + path, {
    method,
    credentials: "omit",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    if (response.status === 401) await SecureStore.deleteItemAsync(KEY);
    const data = await response.json().catch(() => null);
    throw new Error(data?.error ?? data?.message ?? "That did not work.");
  }
  return response;
}

export async function signIn(email: string, password: string, create: boolean): Promise<void> {
  const response = await call(
    create ? "/api/auth/sign-up/email" : "/api/auth/sign-in/email",
    "POST",
    create ? { email, password, name: email.split("@")[0] } : { email, password },
  );
  const token = response.headers.get("set-auth-token");
  if (!token) throw new Error(create ? "Check your email to confirm your account, then sign in." : "The website did not start a session.");
  await SecureStore.setItemAsync(KEY, token);
}

export async function signOut(): Promise<void> {
  await call("/api/auth/sign-out", "POST", {}).catch(() => {});
  await SecureStore.deleteItemAsync(KEY);
}

export interface Saved {
  id: string;
  type: string;
  data: Record<string, string>;
}

export const listRecords = async (): Promise<Saved[]> => (await (await call("/api/records", "GET")).json()).records;
export const addRecord = async (type: string, data: Record<string, string>) => {
  await call("/api/records", "POST", { type, data });
};
export const deleteRecord = async (id: string) => {
  await call("/api/records?id=" + encodeURIComponent(id), "DELETE");
};
`;

const SCREEN = `import { useCallback, useEffect, useState } from "react";
import { Text, TextInput } from "react-native";
import Button from "@/components/Button";
import Screen from "@/components/Screen";
import * as account from "@/lib/account";
import { recordTypes } from "@/lib/account-types";
import { colors, radius, spacing } from "@/lib/theme";

const input = { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: spacing.md, color: colors.text };

export default function MyAccount() {
  const [signedIn, setSignedIn] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [saved, setSaved] = useState<account.Saved[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!(await account.getToken())) return setSignedIn(false);
    setSignedIn(true);
    setSaved(await account.listRecords());
  }, []);

  const run = (work: () => Promise<unknown>) => {
    setMessage("");
    work()
      .then(load)
      .catch((error: Error) => setMessage(error.message));
  };

  useEffect(() => {
    load().catch((error: Error) => setMessage(error.message));
  }, [load]);

  if (!account.configured) {
    return (
      <Screen>
        <Text>Set EXPO_PUBLIC_API_URL to your website address to turn on accounts.</Text>
      </Screen>
    );
  }

  return (
    <Screen>
      {message !== "" && <Text style={{ color: colors.danger }}>{message}</Text>}
      {!signedIn ? (
        <>
          <TextInput style={input} placeholder="Email" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} />
          <TextInput style={input} placeholder="Password (10 or more)" secureTextEntry value={password} onChangeText={setPassword} />
          <Button title="Sign in" onPress={() => run(() => account.signIn(email, password, false))} />
          <Button title="Create account" variant="secondary" onPress={() => run(() => account.signIn(email, password, true))} />
        </>
      ) : (
        <>
          <Button title="Sign out" variant="secondary" onPress={() => run(account.signOut)} />
          {recordTypes.map((type) => (
            <Screen key={type.id} scroll={false}>
              <Text style={{ color: colors.text, fontWeight: "700" }}>{type.label}</Text>
              {type.fields.map((field) => (
                <TextInput
                  key={field.name}
                  style={input}
                  placeholder={field.label}
                  value={draft[type.id + field.name] ?? ""}
                  onChangeText={(value) => setDraft({ ...draft, [type.id + field.name]: value })}
                />
              ))}
              <Button
                title="Save"
                onPress={() =>
                  run(async () => {
                    await account.addRecord(type.id, Object.fromEntries(type.fields.map((f) => [f.name, draft[type.id + f.name] ?? ""])));
                    setDraft({});
                  })
                }
              />
              {saved
                .filter((item) => item.type === type.id)
                .map((item) => (
                  <Button
                    key={item.id}
                    variant="secondary"
                    title={"Delete: " + type.fields.map((f) => item.data[f.name]).filter(Boolean).join(", ")}
                    onPress={() => run(() => account.deleteRecord(item.id))}
                  />
                ))}
            </Screen>
          ))}
        </>
      )}
    </Screen>
  );
}
`;

export function expoAccountFiles(spec: StoredBuildSpec): FileMap {
  return {
    "lib/account-types.ts": typesFileOf(spec),
    "lib/account.ts": CLIENT,
    "app/my-account.tsx": SCREEN,
    ".env.example": "# The address of the website built with this app, for example https://your-site.vercel.app\nEXPO_PUBLIC_API_URL=\n",
  };
}
