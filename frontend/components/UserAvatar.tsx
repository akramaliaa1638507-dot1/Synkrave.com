import { useEffect, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { useColors } from "@/hooks/useColors";

interface UserAvatarProps {
  /** Profile photo URL, or null to show the initials. */
  uri: string | null;
  initials: string;
  size: number;
  /** Ring color, one per plan tier (see tierToneFor in lib/planDisplay.ts). */
  borderColor: string;
  borderWidth?: number;
}

/**
 * Round profile picture with a plan-colored ring. Shows the photo when there is one and falls
 * back to the initials when there is none, or when the photo fails to load.
 */
export function UserAvatar({ uri, initials, size, borderColor, borderWidth = 2 }: UserAvatarProps) {
  const colors = useColors();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [uri]);

  const showPhoto = uri !== null && !failed;

  return (
    <View
      style={[
        styles.base,
        {
          backgroundColor: colors.accent,
          borderColor,
          borderRadius: size / 2,
          borderWidth,
          height: size,
          width: size,
        },
      ]}
    >
      {showPhoto ? (
        <Image
          accessible={false}
          onError={() => setFailed(true)}
          resizeMode="cover"
          source={{ uri }}
          style={styles.photo}
        />
      ) : (
        <Text style={[styles.initials, { color: colors.foreground, fontSize: Math.round(size * 0.33) }]}>
          {initials}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  photo: {
    height: "100%",
    width: "100%",
  },
  initials: {
    fontFamily: "Inter_700Bold",
  },
});
