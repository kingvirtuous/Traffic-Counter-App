import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AppHeader,
  Badge,
  Button,
  ClassificationCard,
  GlassBackground,
  GlassCard,
  SessionCard,
} from '@/src/components';
import { VEHICLE_CATEGORIES } from '@/src/constants';
import { seedDemoData } from '@/src/database';
import { notifyDatabaseChanged, useDashboard } from '@/src/hooks';

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabBarHeight = 62 + Math.max(insets.bottom, 6);
  const { summary } = useDashboard();
  const [seeding, setSeeding] = useState(false);

  const locationName = summary?.locationName ?? 'Main Road';
  const todayTotal = summary?.todayTotal ?? 0;
  const liveFlowRate = summary?.liveFlowRate ?? 0;
  const lastVehicleAgo = summary?.lastVehicleAgo ?? 'No counts yet';
  const recentSessions = summary?.recentSessions ?? [];

  const categoryCounts = summary?.classification ?? {
    car: { count: 0, percentage: 0 },
    motorcycle: { count: 0, percentage: 0 },
    truck: { count: 0, percentage: 0 },
    bus: { count: 0, percentage: 0 },
  };

  const handleLoadDemo = async () => {
    setSeeding(true);
    try {
      const res = await seedDemoData();
      notifyDatabaseChanged();
      Alert.alert(
        'Sample Data Added',
        `Loaded ${res.sessionsAdded} sample sessions so you can explore the app.`
      );
    } catch (err) {
      Alert.alert('Error', String(err));
    } finally {
      setSeeding(false);
    }
  };

  return (
    <GlassBackground>
      <AppHeader title="Traffic Count" subtitle={locationName} />

      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 4,
          paddingBottom: tabBarHeight + 24,
          gap: 16,
        }}>
        {/* Hero Glass Card */}
        <GlassCard intensity={65}>
          <View className="flex-row items-center justify-between">
            <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Today&apos;s Total
            </Text>
            <Badge
              label={summary?.activeSession ? 'Counting Now' : 'Ready'}
              variant={summary?.activeSession ? 'success' : 'primary'}
              dotColor={summary?.activeSession ? '#10B981' : '#0284C7'}
            />
          </View>

          <View className="mt-2 flex-row items-baseline gap-2">
            <Text className="text-5xl font-bold tracking-tight text-slate-900">
              {todayTotal.toLocaleString()}
            </Text>
            <Text className="text-sm font-medium text-slate-500">vehicles</Text>
          </View>

          <View className="mt-4 flex-row gap-3">
            <View className="flex-1 rounded-2xl bg-white/60 px-3 py-2.5 border border-white/80">
              <Text className="text-[11px] font-medium text-slate-500">
                Average Flow
              </Text>
              <Text className="mt-0.5 text-base font-bold text-slate-900">
                {liveFlowRate} <Text className="text-xs font-normal text-slate-500">/ hr</Text>
              </Text>
            </View>
            <View className="flex-1 rounded-2xl bg-white/60 px-3 py-2.5 border border-white/80">
              <Text className="text-[11px] font-medium text-slate-500">
                Last Activity
              </Text>
              <Text className="mt-0.5 text-base font-bold text-slate-900">
                {lastVehicleAgo === 'No events' ? 'None yet' : `${lastVehicleAgo} ago`}
              </Text>
            </View>
          </View>
        </GlassCard>

        {/* Primary Launchers */}
        <View className="flex-row gap-3">
          <Pressable
            onPress={() => router.push('/counting/live')}
            className="flex-1 active:scale-[0.98]">
            <GlassCard className="border-sky-300/60 bg-sky-500/15">
              <View className="h-11 w-11 items-center justify-center rounded-2xl bg-sky-600 shadow-sm shadow-sky-600/30">
                <MaterialCommunityIcons name="plus" size={24} color="#FFFFFF" />
              </View>
              <Text className="mt-3 text-base font-bold text-slate-900">
                Live Count
              </Text>
              <Text className="mt-0.5 text-xs text-slate-600">
                Tap to count vehicles on the road
              </Text>
            </GlassCard>
          </Pressable>

          <Pressable
            onPress={() => router.push('/counting/video')}
            className="flex-1 active:scale-[0.98]">
            <GlassCard>
              <View className="h-11 w-11 items-center justify-center rounded-2xl bg-indigo-500/15 border border-indigo-400/25">
                <MaterialCommunityIcons
                  name="video-outline"
                  size={24}
                  color="#4F46E5"
                />
              </View>
              <Text className="mt-3 text-base font-bold text-slate-900">
                From Video
              </Text>
              <Text className="mt-0.5 text-xs text-slate-600">
                Count from a recorded clip
              </Text>
            </GlassCard>
          </Pressable>
        </View>

        {/* Vehicle Breakdown */}
        <View className="gap-3">
          <View className="flex-row items-center justify-between px-1">
            <Text className="text-base font-bold text-slate-900">
              Vehicle Breakdown
            </Text>
            <Text className="text-xs font-medium text-slate-500">Today</Text>
          </View>

          <View className="flex-row gap-3">
            {VEHICLE_CATEGORIES.slice(0, 2).map((cat) => (
              <ClassificationCard
                key={cat.key}
                config={cat}
                count={categoryCounts[cat.key].count}
                percentage={categoryCounts[cat.key].percentage}
                onPress={() => router.push('/(tabs)/analytics')}
              />
            ))}
          </View>
          <View className="flex-row gap-3">
            {VEHICLE_CATEGORIES.slice(2, 4).map((cat) => (
              <ClassificationCard
                key={cat.key}
                config={cat}
                count={categoryCounts[cat.key].count}
                percentage={categoryCounts[cat.key].percentage}
                onPress={() => router.push('/(tabs)/analytics')}
              />
            ))}
          </View>
        </View>

        {/* Recent Sessions */}
        <View className="gap-3">
          <View className="flex-row items-center justify-between px-1">
            <Text className="text-base font-bold text-slate-900">
              Recent Sessions
            </Text>
            <Pressable
              onPress={() => router.push('/(tabs)/sessions')}
              className="flex-row items-center gap-0.5">
              <Text className="text-xs font-semibold text-sky-700">See All</Text>
              <MaterialCommunityIcons
                name="chevron-right"
                size={16}
                color="#0369A1"
              />
            </Pressable>
          </View>

          {recentSessions.length > 0 ? (
            recentSessions.slice(0, 2).map((session) => (
              <SessionCard
                key={session.id}
                session={session}
                compact
                onPress={() => router.push(`/sessions/${session.id}`)}
              />
            ))
          ) : (
            <GlassCard>
              <View className="items-center py-3 gap-2">
                <MaterialCommunityIcons
                  name="car-multiple"
                  size={34}
                  color="#64748B"
                />
                <Text className="text-base font-bold text-slate-900">
                  No counts saved yet
                </Text>
                <Text className="text-center text-xs text-slate-500 px-4">
                  Tap Live Count above to start counting, or load sample data to
                  preview charts and history.
                </Text>
                <Button
                  title={seeding ? 'Loading...' : 'Load Sample Data'}
                  variant="glass"
                  onPress={handleLoadDemo}
                  disabled={seeding}
                  className="mt-2 px-6"
                />
              </View>
            </GlassCard>
          )}
        </View>
      </ScrollView>
    </GlassBackground>
  );
}
