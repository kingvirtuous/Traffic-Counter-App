import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  showSettings?: boolean;
}

export function AppHeader({
  title,
  subtitle,
  showBack = false,
  showSettings = true,
}: AppHeaderProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View
      className="px-4 pb-3"
      style={{ paddingTop: Math.max(insets.top + 8, 16) }}>
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-1 flex-row items-center gap-3">
          {showBack ? (
            <Pressable
              onPress={() => router.back()}
              hitSlop={8}
              className="h-10 w-10 items-center justify-center rounded-2xl border border-white/80 bg-white/70 active:opacity-70">
              <MaterialCommunityIcons
                name="arrow-left"
                size={22}
                color="#0F172A"
              />
            </Pressable>
          ) : (
            <View className="h-10 w-10 items-center justify-center rounded-2xl bg-sky-500/15 border border-sky-400/30">
              <MaterialCommunityIcons
                name="traffic-light"
                size={22}
                color="#0284C7"
              />
            </View>
          )}
          <View className="flex-1">
            <Text
              className="text-xl font-bold text-slate-900"
              numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text className="text-xs font-medium text-slate-500" numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>

        {showSettings ? (
          <Pressable
            onPress={() => router.push('/settings')}
            hitSlop={8}
            className="h-10 w-10 items-center justify-center rounded-2xl border border-white/80 bg-white/70 active:opacity-70">
            <MaterialCommunityIcons
              name="cog-outline"
              size={21}
              color="#334155"
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
