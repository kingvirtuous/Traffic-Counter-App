import React, { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  AppHeader,
  Badge,
  Button,
  ConfirmModal,
  GlassBackground,
  GlassCard,
  HourlyBarChart,
} from '@/src/components';
import { VEHICLE_CATEGORIES } from '@/src/constants';
import { notifyDatabaseChanged, useSessionDetail } from '@/src/hooks';
import { generateAndSaveReport } from '@/src/services';

export default function SessionSummaryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { detail, loading, deleteCurrentSession } = useSessionDetail(id);

  if (loading) {
    return (
      <GlassBackground>
        <AppHeader title="Session Summary" showBack showSettings={false} />
        <View className="flex-1 items-center justify-center">
          <Text className="text-sm text-slate-500">Loading session...</Text>
        </View>
      </GlassBackground>
    );
  }

  if (!detail) {
    return (
      <GlassBackground>
        <AppHeader title="Session Summary" showBack showSettings={false} />
        <View className="flex-1 items-center justify-center px-6 gap-3">
          <Text className="text-lg font-bold text-slate-900">
            Session Not Found
          </Text>
          <Text className="text-center text-sm text-slate-500">
            This session may have been deleted.
          </Text>
          <Button title="Go Back" onPress={() => router.back()} className="px-6" />
        </View>
      </GlassBackground>
    );
  }

  const { session } = detail;
  const durationHours = (Math.max(session.durationMinutes, 1) / 60).toFixed(1);
  const dateStr = new Date(session.startTime).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  const handleShareCsv = async () => {
    setExporting(true);
    try {
      const res = await generateAndSaveReport({
        mode: 'single',
        sessionId: session.id,
        format: 'fhwa_csv',
        inclusions: {
          rawTimestamps: true,
          directionalMatrix: true,
          hourlyAggregates: true,
          telemetryHash: false,
        },
        share: true,
      });
      notifyDatabaseChanged();
      if (!res.shared) {
        Alert.alert('Report Saved', `Saved ${res.report.filename} to device.`);
      }
    } catch (err) {
      Alert.alert('Export Error', String(err));
    } finally {
      setExporting(false);
    }
  };

  return (
    <GlassBackground>
      <AppHeader
        title="Session Summary"
        subtitle={`${dateStr} • ${durationHours} hrs`}
        showBack
        showSettings={false}
      />

      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}>
        {/* Total Vehicles Hero */}
        <GlassCard intensity={65}>
          <View className="flex-row items-center justify-between">
            <Text
              className="flex-1 text-base font-bold text-slate-900 mr-2"
              numberOfLines={1}>
              {session.locationName}
            </Text>
            <Badge
              label={session.source === 'live_camera' ? 'Live' : 'Video'}
              variant="primary"
            />
          </View>

          <View className="mt-3 flex-row items-baseline gap-2">
            <Text className="text-5xl font-bold text-slate-900">
              {session.totalVehicles.toLocaleString()}
            </Text>
            <Text className="text-sm text-slate-500">vehicles</Text>
          </View>

          <View className="mt-4 flex-row gap-3">
            <View className="flex-1 rounded-2xl bg-white/60 border border-white/80 px-3 py-2.5">
              <Text className="text-[11px] text-slate-500">Avg / Hour</Text>
              <Text className="mt-0.5 text-base font-bold text-slate-900">
                {detail.avgFlowRate}
              </Text>
            </View>
            <View className="flex-1 rounded-2xl bg-white/60 border border-white/80 px-3 py-2.5">
              <Text className="text-[11px] text-slate-500">Peak Hour</Text>
              <Text className="mt-0.5 text-base font-bold text-sky-700">
                {detail.peakFlowRate.toLocaleString()}
              </Text>
            </View>
            <View className="flex-1 rounded-2xl bg-white/60 border border-white/80 px-3 py-2.5">
              <Text className="text-[11px] text-slate-500">Duration</Text>
              <Text className="mt-0.5 text-base font-bold text-slate-900">
                {durationHours}h
              </Text>
            </View>
          </View>
        </GlassCard>

        {/* Vehicle Breakdown */}
        <GlassCard>
          <Text className="text-base font-bold text-slate-900 mb-3">
            Vehicle Breakdown
          </Text>
          <View className="gap-3">
            {detail.classificationSplit.map((item) => {
              const cfg = VEHICLE_CATEGORIES.find(
                (c) => c.key === item.category
              );
              return (
                <View key={item.category} className="gap-1.5">
                  <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center gap-2">
                      <View
                        className="h-7 w-7 items-center justify-center rounded-xl"
                        style={{ backgroundColor: cfg?.tintColor }}>
                        <MaterialCommunityIcons
                          name={
                            (cfg?.icon ??
                              'car') as keyof typeof MaterialCommunityIcons.glyphMap
                          }
                          size={15}
                          color={cfg?.color}
                        />
                      </View>
                      <Text className="text-sm font-semibold text-slate-800">
                        {item.label}
                      </Text>
                    </View>
                    <Text className="text-sm font-bold text-slate-900">
                      {item.count.toLocaleString()}{' '}
                      <Text className="text-xs font-normal text-slate-500">
                        ({item.percentage}%)
                      </Text>
                    </Text>
                  </View>
                  <View className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                    <View
                      className="h-full rounded-full"
                      style={{
                        width: `${item.percentage}%`,
                        backgroundColor: cfg?.color ?? '#0284C7',
                      }}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        </GlassCard>

        {/* Direction Split */}
        <GlassCard>
          <Text className="text-base font-bold text-slate-900 mb-3">
            Traffic Direction
          </Text>
          <View className="flex-row gap-3">
            <View className="flex-1 rounded-2xl bg-white/60 border border-white/80 p-3">
              <Text className="text-xs text-slate-500">Inbound</Text>
              <Text className="mt-1 text-2xl font-bold text-slate-900">
                {detail.directionalSplit.inbound.count.toLocaleString()}
              </Text>
              <Text className="text-xs text-emerald-700 font-semibold">
                {detail.directionalSplit.inbound.percentage}%
              </Text>
            </View>
            <View className="flex-1 rounded-2xl bg-white/60 border border-white/80 p-3">
              <Text className="text-xs text-slate-500">Outbound</Text>
              <Text className="mt-1 text-2xl font-bold text-slate-900">
                {detail.directionalSplit.outbound.count.toLocaleString()}
              </Text>
              <Text className="text-xs text-sky-700 font-semibold">
                {detail.directionalSplit.outbound.percentage}%
              </Text>
            </View>
          </View>
        </GlassCard>

        {/* Hourly Distribution */}
        {detail.hourlyDistribution.length > 0 ? (
          <GlassCard>
            <Text className="text-base font-bold text-slate-900 mb-2">
              Hourly Breakdown
            </Text>
            <HourlyBarChart data={detail.hourlyDistribution} />
          </GlassCard>
        ) : null}

        {/* Actions */}
        <Button
          title={exporting ? 'Preparing CSV...' : 'Share CSV Report'}
          onPress={handleShareCsv}
          disabled={exporting}
          leftIcon={
            <MaterialCommunityIcons name="share-variant" size={18} color="#FFFFFF" />
          }
        />
        <Button
          title="Delete Session"
          variant="danger"
          onPress={() => setDeleteVisible(true)}
          leftIcon={
            <MaterialCommunityIcons
              name="trash-can-outline"
              size={18}
              color="#DC2626"
            />
          }
        />
      </ScrollView>

      <ConfirmModal
        visible={deleteVisible}
        title="Delete This Session?"
        message="This will permanently remove this counting session and its vehicle counts."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          setDeleteVisible(false);
          await deleteCurrentSession();
          router.back();
        }}
        onCancel={() => setDeleteVisible(false)}
      />
    </GlassBackground>
  );
}
