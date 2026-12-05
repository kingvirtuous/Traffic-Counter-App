import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { VehicleCategoryConfig } from '@/src/constants';
import { GlassCard } from '../common/GlassCard';

interface ClassificationCardProps {
  config: VehicleCategoryConfig;
  count: number;
  percentage: number;
  onPress?: () => void;
}

export function ClassificationCard({
  config,
  count,
  percentage,
  onPress,
}: ClassificationCardProps) {
  return (
    <Pressable onPress={onPress} className="flex-1 active:scale-[0.98]">
      <GlassCard className="flex-1">
        <View className="flex-row items-center justify-between">
          <View
            className="h-9 w-9 items-center justify-center rounded-2xl"
            style={{ backgroundColor: config.tintColor }}>
            <MaterialCommunityIcons
              name={config.icon as keyof typeof MaterialCommunityIcons.glyphMap}
              size={20}
              color={config.color}
            />
          </View>
          <Text
            className="text-xs font-bold"
            style={{ color: config.color }}>
            {percentage.toFixed(0)}%
          </Text>
        </View>

        <Text className="mt-3 text-2xl font-bold text-slate-900">
          {count.toLocaleString()}
        </Text>
        <Text className="text-xs font-medium text-slate-500" numberOfLines={1}>
          {config.label}
        </Text>
      </GlassCard>
    </Pressable>
  );
}
