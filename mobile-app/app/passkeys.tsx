import { router } from "expo-router";
import React from "react";
import { Pressable, ScrollView, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PasskeySection } from "@/components/PasskeySection";
import { useColors } from "@/hooks/useColors";

// app/_layout.tsx already requires a signed-in user.
export default function PasskeysScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
      <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: 20, paddingTop: insets.top + 12, gap: 16 }}>
        <Pressable accessibilityRole="button" onPress={() => router.back()}>
          <Text style={{ color: colors.foreground }}>Back</Text>
        </Pressable>
        <PasskeySection />
      </ScrollView>
  );
}
