import { Feather } from "@expo/vector-icons";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";
import type { PhotoAttachments } from "@/hooks/usePhotoAttachments";
import { MAX_PHOTOS } from "@/lib/api";

/**
 * Picture controls for the prompt box.
 *
 * PhotoButtons: two small buttons (camera and gallery) that sit in the box's footer.
 * PhotoStrip: the thumbnails below the box, each with a remove button, and the short notes
 * (why the camera is off, what went wrong, what was charged).
 *
 * The camera is off when `blockedReason` is set (free plan, or a model that cannot read pictures).
 * Tapping it then shows the reason instead of opening the camera.
 */

export function PhotoButtons({
  photos,
  disabled,
  blockedReason,
  onBlocked,
}: {
  photos: PhotoAttachments;
  disabled: boolean;
  blockedReason: string | null;
  onBlocked: (reason: string) => void;
}) {
  const colors = useColors();
  const off = disabled || photos.picking;

  const press = (source: "gallery" | "camera") => {
    if (blockedReason !== null) {
      onBlocked(blockedReason);
      return;
    }
    void photos.add(source);
  };

  const button = (source: "gallery" | "camera", icon: "image" | "camera", label: string) => (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ disabled: off || photos.full }}
      disabled={off || (photos.full && blockedReason === null)}
      onPress={() => press(source)}
      style={({ pressed }) => [
        styles.iconButton,
        {
          backgroundColor: colors.accent,
          opacity: off || blockedReason !== null ? 0.5 : pressed ? 0.8 : 1,
        },
      ]}
    >
      <Feather name={icon} size={18} color={colors.foreground} />
    </Pressable>
  );

  return (
    <View style={styles.buttons}>
      {button("camera", "camera", "Take a photo")}
      {button("gallery", "image", "Add photos from your gallery")}
    </View>
  );
}

export function PhotoStrip({
  photos,
  disabled,
  notice,
}: {
  photos: PhotoAttachments;
  disabled: boolean;
  notice: string | null;
}) {
  const colors = useColors();
  if (photos.items.length === 0 && photos.problem === null && notice === null && !photos.picking) {
    return null;
  }

  return (
    <View style={styles.wrap}>
      {photos.items.length > 0 ? (
        <View style={styles.thumbs}>
          {photos.items.map((item) => (
            <View key={item.id} style={[styles.thumb, { borderColor: colors.border }]}>
              <Image accessibilityLabel="Attached photo" source={{ uri: item.uri }} style={styles.image} />
              <Pressable
                accessibilityLabel="Remove photo"
                accessibilityRole="button"
                disabled={disabled}
                hitSlop={8}
                onPress={() => photos.remove(item.id)}
                style={[styles.remove, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <Feather name="x" size={12} color={colors.foreground} />
              </Pressable>
            </View>
          ))}
          <Text style={[styles.count, { color: colors.mutedForeground }]}>
            {photos.items.length}/{MAX_PHOTOS}
          </Text>
        </View>
      ) : null}
      {photos.picking ? (
        <Text style={[styles.note, { color: colors.mutedForeground }]}>Opening your photos...</Text>
      ) : null}
      {photos.problem !== null ? (
        <Text accessibilityLiveRegion="polite" style={[styles.note, { color: colors.destructive }]}>
          {photos.problem}
        </Text>
      ) : null}
      {notice !== null ? (
        <Text accessibilityLiveRegion="polite" style={[styles.note, { color: colors.mutedForeground }]}>
          {notice}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  buttons: { alignItems: "center", flexDirection: "row", gap: 8 },
  iconButton: { alignItems: "center", borderRadius: 999, height: 36, justifyContent: "center", width: 36 },
  wrap: { gap: 8 },
  thumbs: { alignItems: "center", flexDirection: "row", gap: 8 },
  thumb: { borderRadius: 10, borderWidth: 1, height: 56, width: 56 },
  image: { borderRadius: 9, height: "100%", width: "100%" },
  remove: {
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    height: 20,
    justifyContent: "center",
    position: "absolute",
    right: -6,
    top: -6,
    width: 20,
  },
  count: { fontFamily: "Inter_400Regular", fontSize: 12 },
  note: { fontFamily: "Inter_400Regular", fontSize: 13, paddingHorizontal: 4 },
});
