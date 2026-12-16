import { Feather } from "@expo/vector-icons";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import type { VercelBusy } from "@/hooks/useVercelDeploy";
import { isOpenableDeploymentUrl, type VercelDeployment } from "@/lib/vercelApi";

/**
 * Step two of deploying a preview: Vercel is connected, so deploy and show where the preview is.
 * It only draws and reports; the request and the waiting are done by hooks/useVercelDeploy.ts.
 *
 * What it shows:
 *   no deployment yet   the "Deploy preview" button
 *   building / queued   progress text (the button is disabled)
 *   still building      "Check again", because waiting stopped before the build finished
 *   ready               the link ("Open preview") and a note about who can open it
 *
 * The preview is a draft of the blueprint, not the finished site, and the panel says so.
 */

export interface VercelDeployPanelProps {
  build?: boolean;
  accountLogin: string;
  teamId: string | null;
  busy: VercelBusy;
  error: string | null;
  deployment: VercelDeployment | null;
  stillBuilding: boolean;
  onDeploy: () => void;
  onCheckAgain: () => void;
  onDisconnect: () => void;
}

function stateTitle(deployment: VercelDeployment): string {
  switch (deployment.state) {
    case "ready":
      return "Preview is live";
    case "queued":
      return "Waiting to start on Vercel";
    case "building":
      return "Building on Vercel";
    case "error":
      return "The preview failed";
    case "canceled":
      return "The preview was canceled";
  }
}

export function VercelDeployPanel({
  accountLogin,
  teamId,
  busy,
  error,
  deployment,
  stillBuilding,
  onDeploy,
  onCheckAgain,
  onDisconnect,
  build = false,
}: VercelDeployPanelProps) {
  const colors = useColors();
  const working = busy !== "none";
  const deploying = busy === "deploying";
  const checking = busy === "checking";
  const canOpen = deployment !== null && deployment.ready && isOpenableDeploymentUrl(deployment.url);

  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: colors.foreground }]}>{build ? "Deploy your build" : "Deploy a preview"}</Text>
      <Text style={[styles.note, { color: colors.mutedForeground }]}>
        Connected as @{accountLogin}
        {teamId !== null ? ` · team ${teamId}` : ""}
      </Text>
      {build ? (
        <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>This puts your build live in your own Vercel account. It is a production deploy.</Text>
      ) : (
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
        Publishes a draft of your website to your Vercel account so you can look at it in a browser. Forms are not
        active in the preview, and the content comes straight from your blueprint.
      </Text>
      )}

      {error !== null ? <Text style={[styles.note, { color: colors.destructive }]}>{error}</Text> : null}

      {deployment !== null ? (
        <View style={[styles.result, { borderColor: colors.border, borderRadius: colors.radius, backgroundColor: colors.background }]}>
          <View style={styles.row}>
            {deployment.ready ? (
              <Feather name="check-circle" size={16} color={colors.primary} />
            ) : (
              <ActivityIndicator size="small" color={colors.primary} />
            )}
            <Text style={[styles.label, { color: colors.foreground }]}>{stateTitle(deployment)}</Text>
          </View>

          {!deployment.ready && !stillBuilding ? (
            <Text style={[styles.note, { color: colors.mutedForeground }]}>This usually takes under a minute. You can close this and come back.</Text>
          ) : null}

          {stillBuilding ? (
            <>
              <Text style={[styles.note, { color: colors.mutedForeground }]}>It's taking longer than usual. The build is still running on Vercel.</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: working, busy: checking }}
                disabled={working}
                onPress={onCheckAgain}
                style={[styles.secondary, { borderColor: colors.border, borderRadius: colors.radius, opacity: working ? 0.5 : 1 }]}
              >
                {checking ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Text style={{ color: colors.foreground, fontWeight: "600", fontSize: 14 }}>Check again</Text>
                )}
              </Pressable>
            </>
          ) : null}

          {canOpen ? (
            <>
              <Text selectable style={[styles.note, { color: colors.mutedForeground }]}>
                {deployment.url}
              </Text>
              <Pressable
                accessibilityRole="link"
                onPress={() => void Linking.openURL(deployment.url).catch(() => undefined)}
                style={styles.openLink}
              >
                <Feather name="external-link" size={15} color={colors.primary} />
                <Text style={{ color: colors.primary, fontWeight: "600", fontSize: 14 }}>Open preview</Text>
              </Pressable>
              <Text style={[styles.note, { color: colors.mutedForeground }]}>
                If the link asks you or others to sign in to Vercel, change the project's Deployment Protection in your Vercel
                settings.
              </Text>
            </>
          ) : null}
        </View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: working, busy: deploying }}
        disabled={working}
        onPress={onDeploy}
        style={[styles.button, { backgroundColor: colors.primary, borderRadius: colors.radius, opacity: working ? 0.5 : 1 }]}
      >
        {deploying ? (
          <ActivityIndicator size="small" color={colors.primaryForeground} />
        ) : (
          <View style={styles.row}>
            <Feather name="upload-cloud" size={16} color={colors.primaryForeground} />
            <Text style={[styles.buttonText, { color: colors.primaryForeground }]}>
              {deployment === null ? (build ? "Deploy" : "Deploy preview") : "Deploy again"}
            </Text>
          </View>
        )}
      </Pressable>

      <Pressable accessibilityRole="button" disabled={working} onPress={onDisconnect} style={styles.disconnect}>
        {busy === "disconnecting" ? (
          <ActivityIndicator size="small" color={colors.mutedForeground} />
        ) : (
          <Text style={{ color: colors.mutedForeground, fontWeight: "600", fontSize: 13, opacity: working ? 0.5 : 1 }}>Disconnect Vercel</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  title: { fontSize: 17, fontWeight: "700" },
  label: { fontSize: 14, fontWeight: "600" },
  note: { fontSize: 13, lineHeight: 18 },
  result: { borderWidth: 1, padding: 12, gap: 6 },
  openLink: { flexDirection: "row", alignItems: "center", gap: 6, paddingTop: 2, minHeight: 32 },
  secondary: { alignItems: "center", justifyContent: "center", borderWidth: 1, minHeight: 44, paddingHorizontal: 16 },
  button: { alignItems: "center", justifyContent: "center", paddingVertical: 12, paddingHorizontal: 16, minHeight: 44 },
  buttonText: { fontSize: 15, fontWeight: "600" },
  disconnect: { alignItems: "center", justifyContent: "center", minHeight: 40 },
});
