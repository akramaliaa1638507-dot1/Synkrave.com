import type { FileMap } from "../generator";
import type { StoredBuildSpec } from "../spec-schema";
import { expoAccountFiles, hasExpoAccounts } from "./expo-accounts";
import { expoRoutesFor, schemeOf, VISIBLE_TABS } from "./expo-names";
import { packageNameOf, plainLine } from "./web-names";
import { DEFAULT_PRIMARY_COLOR, typesFile } from "./web-scaffold";

/**
 * The files Synkrave writes itself for a generated Expo (React Native) app (phase 14). The model
 * never writes these. Versions are copied from the owner's own mobile app (mobile-app/package.json),
 * which builds with Expo SDK 57, including the .npmrc line it needs for npm install. Every value that
 * comes from the spec goes into code through JSON.stringify. Nothing here was run through npm or
 * Expo (this environment cannot): the real build check is the preview, which comes later.
 */

export function packageJson(spec: StoredBuildSpec): string {
  return JSON.stringify(
    {
      name: packageNameOf(spec.app_name),
      version: "1.0.0",
      private: true,
      main: "expo-router/entry",
      scripts: {
        start: "expo start",
        android: "expo start --android",
        ios: "expo start --ios",
        web: "expo start --web",
        typecheck: "tsc -p tsconfig.json --noEmit",
      },
      dependencies: {
        "@react-native-async-storage/async-storage": "2.2.0",
        expo: "~57.0.7",
        "expo-constants": "~57.0.6",
        "expo-linking": "~57.0.3",
        "expo-router": "~57.0.7",
        ...(hasExpoAccounts(spec) ? { "expo-secure-store": "~57.0.0" } : {}),
        "expo-status-bar": "~57.0.1",
        react: "19.2.3",
        "react-dom": "19.2.3",
        "react-native": "0.86.3",
        "react-native-safe-area-context": "~5.7.0",
        "react-native-screens": "~4.26.0",
        "react-native-web": "~0.21.0",
      },
      devDependencies: {
        "@babel/core": "^7.25.2",
        "@types/react": "~19.2.2",
        typescript: "~6.0.3",
      },
    },
    null,
    2,
  );
}

export function appJson(spec: StoredBuildSpec): string {
  const slug = packageNameOf(spec.app_name);
  return JSON.stringify(
    {
      expo: {
        name: spec.app_name,
        slug,
        version: "1.0.0",
        orientation: "portrait",
        scheme: schemeOf(slug),
        userInterfaceStyle: "light",
        web: { bundler: "metro" },
        plugins: hasExpoAccounts(spec) ? ["expo-router", "expo-secure-store"] : ["expo-router"],
      },
    },
    null,
    2,
  );
}

const TSCONFIG = JSON.stringify(
  {
    extends: "expo/tsconfig.base",
    compilerOptions: { strict: true, paths: { "@/*": ["./*"] } },
    include: ["**/*.ts", "**/*.tsx", ".expo/types/**/*.ts", "expo-env.d.ts"],
  },
  null,
  2,
);

export function themeFile(spec: StoredBuildSpec): string {
  const primary = spec.style.primary_color ?? DEFAULT_PRIMARY_COLOR;
  return `export const colors = {
  primary: ${JSON.stringify(primary)},
  onPrimary: "#ffffff",
  background: "#ffffff",
  card: "#f8fafc",
  text: "#0f172a",
  muted: "#64748b",
  border: "#e2e8f0",
  danger: "#dc2626",
} as const;

export const spacing = { xs: 4, sm: 8, md: 16, lg: 24, xl: 32 } as const;

export const radius = { sm: 8, md: 12, lg: 20 } as const;
`;
}

export function appInfoFile(spec: StoredBuildSpec): string {
  return `export const appName = ${JSON.stringify(spec.app_name)};\nexport const appSummary = ${JSON.stringify(spec.summary)};\n`;
}

export function layoutFile(spec: StoredBuildSpec): string {
  const screens = expoRoutesFor(spec)
    .map((route, index) => {
      const title = route.name === "index" ? spec.app_name : route.title;
      const hidden = index >= VISIBLE_TABS ? ", href: null" : "";
      return `        <Tabs.Screen name=${JSON.stringify(route.name)} options={{ title: ${JSON.stringify(title)}, tabBarLabel: ${JSON.stringify(route.title)}${hidden} }} />`;
    })
    .join("\n");
  const account = hasExpoAccounts(spec) ? `\n        <Tabs.Screen name="my-account" options={{ title: "My account" }} />` : "";
  return `import { Tabs } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { colors } from "@/lib/theme";

export default function RootLayout() {
  return (
    <>
      <StatusBar style="dark" />
      <Tabs
        screenOptions={{
          headerTitleAlign: "center",
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.text,
          tabBarActiveTintColor: colors.primary,
          tabBarInactiveTintColor: colors.muted,
          tabBarStyle: { backgroundColor: colors.background, borderTopColor: colors.border },
        }}
      >
${screens}${account}
      </Tabs>
    </>
  );
}
`;
}

const SCREEN_COMPONENT = `import type { ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { colors, spacing } from "@/lib/theme";

interface ScreenProps {
  children: ReactNode;
  scroll?: boolean;
}

export default function Screen({ children, scroll = true }: ScreenProps) {
  return (
    <SafeAreaView edges={["bottom", "left", "right"]} style={styles.safe}>
      {scroll ? (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={styles.content}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, gap: spacing.md, flexGrow: 1 },
});
`;

const BUTTON_COMPONENT = `import { Pressable, StyleSheet, Text } from "react-native";
import { colors, radius, spacing } from "@/lib/theme";

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: "primary" | "secondary";
  disabled?: boolean;
  accessibilityLabel?: string;
}

export default function Button({ title, onPress, variant = "primary", disabled = false, accessibilityLabel }: ButtonProps) {
  const primary = variant === "primary";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        primary ? styles.primary : styles.secondary,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.label, primary ? styles.labelPrimary : styles.labelSecondary]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  primary: { backgroundColor: colors.primary, borderColor: colors.primary },
  secondary: { backgroundColor: "transparent", borderColor: colors.border },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85 },
  label: { fontSize: 16, fontWeight: "600" },
  labelPrimary: { color: colors.onPrimary },
  labelSecondary: { color: colors.text },
});
`;

export function readme(spec: StoredBuildSpec): string {
  return `# ${plainLine(spec.app_name)}

${plainLine(spec.summary)}

Made with Synkrave. This is a front-end only app with sample data: there is no server and no real sign-in.
Sample data is in \`lib/data.ts\`. Data you add while using the app is kept in memory or on the device only.

## Run it

\`\`\`
npm install
npx expo start
\`\`\`

Scan the QR code with the Expo Go app on your phone, or press \`w\` to open it in a browser.
The \`.npmrc\` file is needed for \`npm install\` to succeed, keep it.
`;
}

/** Every file Synkrave writes itself for an Expo app made from this spec. */
export function expoScaffold(spec: StoredBuildSpec): FileMap {
  const files: FileMap = {
    "package.json": packageJson(spec) + "\n",
    "app.json": appJson(spec) + "\n",
    "tsconfig.json": TSCONFIG + "\n",
    "metro.config.js": "const { getDefaultConfig } = require('expo/metro-config');\n\nmodule.exports = getDefaultConfig(__dirname);\n",
    ".npmrc": "legacy-peer-deps=true\n",
    ".gitignore": "node_modules/\n.expo/\ndist/\nweb-build/\nexpo-env.d.ts\nios/\nandroid/\n*.log\n.env\n.env.local\n",
    "README.md": readme(spec),
    "app/_layout.tsx": layoutFile(spec),
    "lib/theme.ts": themeFile(spec),
    "lib/app-info.ts": appInfoFile(spec),
    "components/Screen.tsx": SCREEN_COMPONENT,
    "components/Button.tsx": BUTTON_COMPONENT,
  };
  if (spec.data_types.length > 0) {
    files["lib/types.ts"] = typesFile(spec);
  }
  if (hasExpoAccounts(spec)) Object.assign(files, expoAccountFiles(spec));
  return files;
}
