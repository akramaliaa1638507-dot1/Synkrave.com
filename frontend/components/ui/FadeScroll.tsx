import { LinearGradient } from "expo-linear-gradient";
import { useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useColors } from "@/hooks/useColors";

/**
 * A horizontal scroller that fades out its right edge while more content is hidden there, so
 * people can tell a row of chips keeps going. The fade disappears once the end is reached.
 * It never intercepts touches.
 */

const FADE_WIDTH = 36;
const END_TOLERANCE = 4;

export function FadeScroll({
  children,
  contentContainerStyle,
  fadeColor,
  style,
}: {
  children: ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** Solid color the fade blends into. Defaults to the page background; pass the card color when inside a card. Must be a 6-digit hex. */
  fadeColor?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  const [viewportWidth, setViewportWidth] = useState(0);
  const [contentWidth, setContentWidth] = useState(0);
  const [offset, setOffset] = useState(0);

  const edge = fadeColor ?? colors.background;
  const hasMoreToRight = viewportWidth > 0 && contentWidth - (offset + viewportWidth) > END_TOLERANCE;

  return (
    <View style={[styles.wrap, style]}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={contentContainerStyle}
        onLayout={(event) => setViewportWidth(event.nativeEvent.layout.width)}
        onContentSizeChange={(width) => setContentWidth(width)}
        onScroll={(event) => setOffset(event.nativeEvent.contentOffset.x)}
        scrollEventThrottle={32}
      >
        {children}
      </ScrollView>
      {hasMoreToRight ? (
        <LinearGradient
          pointerEvents="none"
          colors={[`${edge}00`, edge]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.fade}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "relative" },
  fade: { bottom: 0, position: "absolute", right: 0, top: 0, width: FADE_WIDTH },
});
