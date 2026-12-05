import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { TrafficSession } from '@/src/types';
import { Badge } from '../common/Badge';
import { GlassCard } from '../common/GlassCard';

interface SessionCardProps {
  session: TrafficSession;
  onPress: () => void;
  compact?: boolean;
}

export function SessionCard({
  session,
  onPress,
  compact = false,
}: SessionCardProps) {
  const dateLabel = new Date(session.startTime).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  });
  const timeLabel = new Date(session.startTime).toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  });

  const isLive = session.source === 'live_camera';
  const isActive = session.status === 'in_progress';

  return (
    <Pressable onPress={onPress} className="active:scale-[0.99]">
      <GlassCard>
        <View className="flex-row items-start justify-between gap-2">
          <View className="flex-1 flex-row items-center gap-3">
            <View
              className={`h-10 w-10 items-center justify-center rounded-2xl ${
                isLive ? 'bg-sky-500/15' : 'bg-indigo-500/15'
              }`}>
              <MaterialCommunityIcons
                name={isLive ? 'camera-outline' : 'video-outline'}
                size={20}
                color={isLive ? '#0284C7' : '#4F46E5'}
              />
            </View>
            <View className="flex-1">
              <Text
                className="text-base font-bold text-slate-900"
                numberOfLines={1}>
                {session.locationName}
              </Text>
              <Text className="text-xs text-slate-500" numberOfLines={1}>
                {dateLabel} • {timeLabel} • {isLive ? 'Live Count' : 'From Video'}
              </Text>
            </View>
          </View>

          <Badge
            label={isActive ? 'In Progress' : 'Saved'}
            variant={isActive ? 'warning' : 'success'}
          />
        </View>

        <View className="mt-3 flex-row items-center justify-between border-t border-slate-900/5 pt-3">
          <View className="flex-row items-baseline gap-1.5">
            <Text className="text-2xl font-bold text-slate-900">
              {session.totalVehicles.toLocaleString()}
            </Text>
            <Text className="text-xs font-medium text-slate-500">vehicles</Text>
          </View>

          {!compact ? (
            <View className="flex-row items-center gap-2">
              <Text className="text-xs font-medium text-emerald-700">
                {session.cars} cars
              </Text>
              <Text className="text-xs text-slate-300">•</Text>
              <Text className="text-xs font-medium text-amber-700">
                {session.motorcycles} bikes
              </Text>
              <Text className="text-xs text-slate-300">•</Text>
              <Text className="text-xs font-medium text-red-700">
                {session.trucks + session.buses} heavy
              </Text>
            </View>
          ) : (
            <View className="flex-row items-center gap-1">
              <Text className="text-xs font-semibold text-sky-700">Details</Text>
              <MaterialCommunityIcons
                name="chevron-right"
                size={16}
                color="#0369A1"
              />
            </View>
          )}
        </View>
      </GlassCard>
    </Pressable>
  );
}
