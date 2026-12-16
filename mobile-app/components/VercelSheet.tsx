import { useEffect } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { VercelConnectForm } from "@/components/VercelConnectForm";
import { VercelDeployPanel } from "@/components/VercelDeployPanel";
import { useColors } from "@/hooks/useColors";
import type { UseVercelDeploy } from "@/hooks/useVercelDeploy";

/**
 * The Vercel sheet on a website project: connect the account, then deploy a preview.
 *
 *   loading        a spinner
 *   load failed    the message and "Try again"
 *   not connected  VercelConnectForm
 *   connected      VercelDeployPanel
 *
 * The state lives in the PROJECT SCREEN (it owns the useVercelDeploy hook) and is passed in. That is
 * deliberate: a build can take a minute, so the sheet may be closed while it runs. Polling carries
 * on, and reopening the sheet shows the latest state and the link. Only connecting and disconnecting
 * block closing, because they are short and closing in the middle would hide the result.
 *
 * Opening the sheet checks the connection once, unless it is already known.
 */

export interface VercelSheetProps {
  visible: boolean;
  onClose: () => void;
  projectId: string;
  vercel: UseVercelDeploy;
  /** Wording for a Mode A build instead of a blueprint preview. */
  build?: boolean;
}

export function VercelSheet({ visible, onClose, projectId, vercel, build }: VercelSheetProps) {
  const colors = useColors();
  const { status, busy, load } = vercel;
  const blocked = busy === "connecting" || busy === "disconnecting";
  const loading = status === "idle" || status === "loading";

  useEffect(() => {
    if (visible && (status === "idle" || status === "failed") && busy === "none") {
      void load();
    }
    // Only when the sheet opens. Re-running on `status` would retry a failed check forever.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={() => (blocked ? undefined : onClose())}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            {loading ? <ActivityIndicator color={colors.primary} style={styles.spinner} /> : null}

            {status === "failed" ? (
              <View style={styles.failed}>
                <Text style={{ color: colors.destructive, fontSize: 14 }}>
                  {vercel.error ?? "Couldn't check your Vercel connection."}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void load()}
                  style={[styles.retry, { backgroundColor: colors.primary, borderRadius: colors.radius }]}
                >
                  <Text style={{ color: colors.primaryForeground, fontWeight: "600" }}>Try again</Text>
                </Pressable>
              </View>
            ) : null}

            {status === "ready" && vercel.connection === null ? (
              <VercelConnectForm
                busy={busy === "connecting"}
                error={vercel.error}
                onConnect={(input) => void vercel.connect(input)}
              />
            ) : null}

            {status === "ready" && vercel.connection !== null ? (
              <VercelDeployPanel
                build={build}
                accountLogin={vercel.connection.accountLogin}
                teamId={vercel.connection.teamId}
                busy={busy}
                error={vercel.error}
                deployment={vercel.deployment}
                stillBuilding={vercel.stillBuilding}
                onDeploy={() => void vercel.deploy(projectId)}
                onCheckAgain={() => void vercel.checkAgain(projectId)}
                onDisconnect={() => void vercel.disconnect()}
              />
            ) : null}
          </ScrollView>

          <Pressable accessibilityRole="button" disabled={blocked} onPress={onClose} style={[styles.close, { opacity: blocked ? 0.4 : 1 }]}>
            <Text style={{ color: colors.mutedForeground, fontWeight: "600" }}>Close</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { backgroundColor: "rgba(0,0,0,0.6)", flex: 1, justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, borderWidth: 1, maxHeight: "90%", paddingTop: 18, paddingHorizontal: 18, paddingBottom: 8, gap: 12 },
  content: { gap: 12, paddingBottom: 8 },
  spinner: { marginVertical: 24 },
  failed: { gap: 12 },
  retry: { alignItems: "center", justifyContent: "center", minHeight: 44, paddingHorizontal: 16 },
  close: { alignItems: "center", justifyContent: "center", minHeight: 44 },
});
