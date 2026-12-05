import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AppHeader,
  Badge,
  Button,
  CommuteCurveChart,
  GlassBackground,
  GlassCard,
  ModalSplitDonutChart,
} from '@/src/components';
import { notifyDatabaseChanged, useAnalytics } from '@/src/hooks';
import { generateAndSaveReport } from '@/src/services';
import { DateRange } from '@/src/types';

const DATE_RANGES: { key: DateRange; label: string }[] = [
  { key: '7d', label: '7 Days' },
  { key: '30d', label: '30 Days' },
  { key: 'custom', label: 'All Time' },
];

export default function InsightsScreen() {
  const insets = useSafeAreaInsets();
  const tabBarHeight = 62 + Math.max(insets.bottom, 6);
  const [range, setRange] = useState<DateRange>('7d');
  const [exporting, setExporting] = useState(false);
  const { analytics } = useAnalytics(range);

  const summary = analytics?.summary ?? {
    averageDailyTraffic: 0,
    totalVolume: 0,
    activeStations: 0,
    peakLoad: 0,
    peakLoadDate: '--',
    trendPercentage: 0,
    dateRange: range,
  };
  const vehicleSplit = analytics?.vehicleSplit ?? [
    { category: 'car', count: 0, percentage: 0 },
    { category: 'motorcycle', count: 0, percentage: 0 },
    { category: 'truck', count: 0, percentage: 0 },
    { category: 'bus', count: 0, percentage: 0 },
  ];
  const commuteCurve = analytics?.commuteCurve ?? {
    amPeak: { time: '--:--', volume: 0 },
    pmPeak: { time: '--:--', volume: 0 },
    hourlyData: [],
  };
  const corridors = analytics?.corridors ?? [];

  const handleExportSummary = async () => {
    setExporting(true);
    try {
      const res = await generateAndSaveReport({
        mode: 'multi',
        format: 'summary_matrix',
        inclusions: {
          rawTimestamps: false,
          directionalMatrix: true,
          hourlyAggregates: true,
          telemetryHash: false,
        },
        share: true,
      });
      notifyDatabaseChanged();
      if (!res.shared) {
        Alert.alert('Summary Saved', `Saved ${res.report.filename} to device.`);
      }
    } catch (err) {
      Alert.alert(
        'Nothing to Export',
        err instanceof Error ? err.message : 'Count some vehicles first.'
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <GlassBackground>
      <AppHeader title="Insights" subtitle="Traffic trends & summary" />

      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 4,
          paddingBottom: tabBarHeight + 24,
          gap: 16,
        }}>
        {/* Time Filter */}
        <View className="flex-row gap-2">
          {DATE_RANGES.map((item) => {
            const active = range === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setRange(item.key)}
                className={`rounded-full px-4 py-2 border ${
                  active
                    ? 'bg-sky-600 border-sky-500'
                    : 'bg-white/65 border-white/80'
                }`}>
                <Text
                  className={`text-xs font-semibold ${
                    active ? 'text-white' : 'text-slate-600'
                  }`}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Daily Average Card */}
        <GlassCard intensity={65}>
          <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Daily Average
          </Text>
          <View className="mt-1 flex-row items-baseline gap-2">
            <Text className="text-4xl font-bold text-slate-900">
              {summary.averageDailyTraffic.toLocaleString()}
            </Text>
            <Text className="text-sm text-slate-500">vehicles / day</Text>
          </View>

          <View className="mt-4 flex-row gap-3">
            <View className="flex-1 rounded-2xl bg-white/60 px-3 py-2.5 border border-white/80">
              <Text className="text-[11px] font-medium text-slate-500">
                Total Counted
              </Text>
              <Text className="mt-0.5 text-base font-bold text-slate-900">
                {summary.totalVolume.toLocaleString()}
              </Text>
            </View>
            <View className="flex-1 rounded-2xl bg-white/60 px-3 py-2.5 border border-white/80">
              <Text className="text-[11px] font-medium text-slate-500">
                Busiest Hour
              </Text>
              <Text className="mt-0.5 text-base font-bold text-sky-700">
                {summary.peakLoad.toLocaleString()} / hr
              </Text>
            </View>
          </View>
        </GlassCard>

        {/* Vehicle Mix */}
        <GlassCard>
          <Text className="text-base font-bold text-slate-900">Vehicle Mix</Text>
          <Text className="text-xs text-slate-500 mb-3">
            Share by vehicle type
          </Text>
          <ModalSplitDonutChart
            data={vehicleSplit}
            totalFleet={summary.totalVolume}
          />
        </GlassCard>

        {/* Busiest Hours */}
        <GlassCard>
          <View className="flex-row items-center justify-between mb-3">
            <View>
              <Text className="text-base font-bold text-slate-900">
                Hourly Traffic Flow
              </Text>
              <Text className="text-xs text-slate-500">6:00 AM – 9:00 PM</Text>
            </View>
            <Badge label="Hourly" variant="primary" />
          </View>

          <View className="flex-row gap-3 mb-3">
            <View className="flex-1 rounded-2xl bg-white/60 px-3 py-2 border border-white/80">
              <Text className="text-[10px] font-semibold uppercase text-slate-500">
                Morning Peak
              </Text>
              <Text className="text-xs font-bold text-slate-900 mt-0.5">
                {commuteCurve.amPeak.time} • {commuteCurve.amPeak.volume}
              </Text>
            </View>
            <View className="flex-1 rounded-2xl bg-white/60 px-3 py-2 border border-white/80">
              <Text className="text-[10px] font-semibold uppercase text-slate-500">
                Evening Peak
              </Text>
              <Text className="text-xs font-bold text-slate-900 mt-0.5">
                {commuteCurve.pmPeak.time} • {commuteCurve.pmPeak.volume}
              </Text>
            </View>
          </View>

          {commuteCurve.hourlyData.length > 0 ? (
            <CommuteCurveChart data={commuteCurve.hourlyData} />
          ) : null}
        </GlassCard>

        {/* Top Locations */}
        {corridors.length > 0 ? (
          <GlassCard>
            <Text className="text-base font-bold text-slate-900 mb-3">
              Top Locations
            </Text>
            <View className="gap-3">
              {corridors.map((c) => (
                <View
                  key={c.rank}
                  className="rounded-2xl bg-white/60 border border-white/80 p-3 gap-1.5">
                  <View className="flex-row items-center justify-between">
                    <Text
                      className="flex-1 text-sm font-bold text-slate-900 mr-2"
                      numberOfLines={1}>
                      {c.rank}. {c.stationName}
                    </Text>
                    <Text className="text-sm font-bold text-slate-900">
                      {c.totalVehicles.toLocaleString()}
                    </Text>
                  </View>
                  <View className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <View
                      className="h-full rounded-full bg-sky-500"
                      style={{ width: `${c.percentage}%` }}
                    />
                  </View>
                </View>
              ))}
            </View>
          </GlassCard>
        ) : null}

        <Button
          title={exporting ? 'Preparing Report...' : 'Export Summary (CSV)'}
          onPress={handleExportSummary}
          disabled={exporting}
          leftIcon={
            <MaterialCommunityIcons name="share-variant" size={18} color="#FFFFFF" />
          }
        />
      </ScrollView>
    </GlassBackground>
  );
}
