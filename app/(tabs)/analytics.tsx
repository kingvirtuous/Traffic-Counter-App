import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  AppHeader,
  Badge,
  Button,
  Card,
  CommuteCurveChart,
  ModalSplitDonutChart,
  OfflineBanner,
} from '@/src/components';
import { BorderRadius, Colors, Spacing, Typography } from '@/src/constants';
import { notifyDatabaseChanged, useAnalytics } from '@/src/hooks';
import { generateAndSaveReport } from '@/src/services';
import { DateRange } from '@/src/types';

const DATE_RANGES: { key: DateRange; label: string }[] = [
  { key: '7d', label: '7D' },
  { key: '30d', label: '30D' },
  { key: '90d', label: '90D' },
  { key: 'custom', label: 'All' },
];

export default function AnalyticsScreen() {
  const [range, setRange] = useState<DateRange>('7d');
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
  const totalHours = analytics?.totalHours ?? 0;
  const syncedCount = analytics?.syncedCount ?? 0;

  const handleExportStudy = async () => {
    try {
      const res = await generateAndSaveReport({
        mode: 'multi',
        format: 'summary_matrix',
        inclusions: {
          rawTimestamps: false,
          directionalMatrix: true,
          hourlyAggregates: true,
          telemetryHash: true,
        },
        share: true,
      });
      notifyDatabaseChanged();
      if (!res.shared) {
        Alert.alert('Study Exported', `Saved ${res.report.filename} to device storage.`);
      }
    } catch (err) {
      Alert.alert(
        'Cannot Export Study',
        err instanceof Error ? err.message : 'No sessions found to export.'
      );
    }
  };

  return (
    <View style={styles.screen}>
      <AppHeader
        title="Transportation Analytics"
        subtitle="Multi-Station Insights"
        stationId="ST-402"
        isOnline
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
        {/* Date Range & Sync Header */}
        <View style={styles.rangeTop}>
          <View style={styles.rangeDropdown}>
            <MaterialCommunityIcons
              name="calendar-range"
              size={16}
              color={Colors.primaryDark}
            />
            <Text style={styles.rangeDropdownText}>
              {range === '7d'
                ? 'Past 7 Days'
                : range === '30d'
                  ? 'Past 30 Days'
                  : range === '90d'
                    ? 'Past 90 Days'
                    : 'All Time'}
            </Text>
          </View>
          <Badge
            label={`${syncedCount} Synced`}
            variant="success"
            dotColor={Colors.statusSuccess}
          />
        </View>

        <View style={styles.rangeTabsRow}>
          <View style={styles.rangeTabs}>
            {DATE_RANGES.map((item) => {
              const active = range === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setRange(item.key)}
                  style={[styles.rangeTab, active && styles.rangeTabActive]}>
                  <Text
                    style={[
                      styles.rangeTabText,
                      active && styles.rangeTabTextActive,
                    ]}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.engineLabel}>
            <MaterialCommunityIcons
              name="database-check-outline"
              size={14}
              color={Colors.vehicleCar}
            />
            <Text style={styles.engineText}>SQLite Engine</Text>
          </View>
        </View>

        <OfflineBanner />

        {/* ADT Hero Card */}
        <Card style={styles.adtCard}>
          <View style={styles.adtTop}>
            <Text style={styles.adtLabel}>AVERAGE DAILY TRAFFIC (ADT)</Text>
            <Badge
              label={`+${summary.trendPercentage}%`}
              variant="success"
            />
          </View>
          <View style={styles.adtValueRow}>
            <Text style={styles.adtValue}>
              {summary.averageDailyTraffic.toLocaleString()}
            </Text>
            <Text style={styles.adtUnit}>veh / day</Text>
          </View>
          <Text style={styles.adtSub}>
            Calculated across {totalHours} aggregate survey hours
          </Text>

          <View style={styles.adtGrid}>
            <View style={styles.adtMiniBox}>
              <Text style={styles.adtMiniLabel}>TOTAL VOLUME</Text>
              <Text style={styles.adtMiniVal}>
                {summary.totalVolume.toLocaleString()}
              </Text>
              <Text style={styles.adtMiniSub}>Vehicles verified</Text>
            </View>
            <View style={styles.adtMiniBox}>
              <Text style={styles.adtMiniLabel}>FOOTPRINT</Text>
              <Text style={styles.adtMiniVal}>
                {summary.activeStations}
              </Text>
              <Text style={styles.adtMiniSub}>Active stations</Text>
            </View>
            <View style={styles.adtMiniBox}>
              <Text style={styles.adtMiniLabel}>PEAK LOAD</Text>
              <Text style={[styles.adtMiniVal, { color: Colors.primaryDark }]}>
                {summary.peakLoad.toLocaleString()}
              </Text>
              <Text style={styles.adtMiniSub}>
                veh/hr ({summary.peakLoadDate})
              </Text>
            </View>
          </View>
        </Card>

        {/* Vehicle Modal Split Donut Chart */}
        <Card style={styles.sectionCard}>
          <View>
            <Text style={styles.cardTitle}>Vehicle Modal Split</Text>
            <Text style={styles.cardSub}>
              FHWA 4-Category Multi-Station Aggregate
            </Text>
          </View>
          <ModalSplitDonutChart
            data={vehicleSplit}
            totalFleet={summary.totalVolume}
          />
        </Card>

        {/* Composite Commute Curve */}
        <Card style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <View>
              <Text style={styles.cardTitle}>Composite Commute Curve</Text>
              <Text style={styles.cardSub}>06:00 – 21:00 Hourly Network Load</Text>
            </View>
            <Badge label="Hourly" variant="subtle" />
          </View>

          <View style={styles.peakRow}>
            <View style={styles.peakBox}>
              <Text style={styles.peakBoxLabel}>AM SURGE PEAK</Text>
              <Text style={styles.peakBoxVal}>
                {commuteCurve.amPeak.time}{' '}
                <Text style={{ color: Colors.primaryDark }}>
                  {commuteCurve.amPeak.volume.toLocaleString()} v/h
                </Text>
              </Text>
            </View>
            <View style={styles.peakBox}>
              <Text style={styles.peakBoxLabel}>PM COMMUTE PEAK</Text>
              <Text style={styles.peakBoxVal}>
                {commuteCurve.pmPeak.time}{' '}
                <Text style={{ color: Colors.primaryDark }}>
                  {commuteCurve.pmPeak.volume.toLocaleString()} v/h
                </Text>
              </Text>
            </View>
          </View>

          {commuteCurve.hourlyData.length > 0 ? (
            <CommuteCurveChart data={commuteCurve.hourlyData} />
          ) : null}
        </Card>

        {/* Corridor Traffic Share Ranking */}
        <Card style={styles.sectionCard}>
          <View>
            <Text style={styles.cardTitle}>Corridor Traffic Share</Text>
            <Text style={styles.cardSub}>
              Station Volume Ranking
            </Text>
          </View>

          {corridors.length > 0 ? (
            <View style={styles.corridorList}>
              {corridors.map((corridor) => (
                <View key={corridor.rank} style={styles.corridorItem}>
                  <View style={styles.rankBadge}>
                    <Text style={styles.rankText}>{corridor.rank}</Text>
                  </View>
                  <View style={styles.corridorInfo}>
                    <View style={styles.corridorTop}>
                      <Text style={styles.corridorName} numberOfLines={1}>
                        {corridor.stationName}
                      </Text>
                      <Text style={styles.corridorVol}>
                        {corridor.totalVehicles.toLocaleString()} veh
                      </Text>
                    </View>
                    <View style={styles.corridorBottom}>
                      <Text style={styles.corridorType}>
                        {corridor.stationType}
                      </Text>
                      <View style={styles.corridorPctPill}>
                        <Text style={styles.corridorPctText}>
                          {corridor.percentage.toFixed(1)}%
                        </Text>
                      </View>
                    </View>
                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${corridor.percentage}%` },
                        ]}
                      />
                    </View>
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <Text style={{ ...Typography.bodySm, color: Colors.textMuted }}>
              No station volume data in this date range yet.
            </Text>
          )}
        </Card>

        <Button
          title="Export Transportation Study (CSV)"
          onPress={handleExportStudy}
          leftIcon={
            <MaterialCommunityIcons
              name="download"
              size={18}
              color={Colors.onPrimary}
            />
          }
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.backgroundCanvas,
  },
  scroll: {
    flex: 1,
  },
  content: {
    padding: Spacing.margin,
    gap: Spacing.md,
    paddingBottom: Spacing.xl,
  },
  rangeTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  rangeDropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borders,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: BorderRadius.xl,
  },
  rangeDropdownText: {
    ...Typography.labelMd,
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  rangeTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rangeTabs: {
    flexDirection: 'row',
    gap: 6,
  },
  rangeTab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borders,
  },
  rangeTabActive: {
    backgroundColor: Colors.primaryDark,
    borderColor: Colors.primaryDark,
  },
  rangeTabText: {
    ...Typography.labelMd,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  rangeTabTextActive: {
    color: Colors.onPrimary,
  },
  engineLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  engineText: {
    ...Typography.labelMd,
    color: Colors.textSecondary,
  },
  adtCard: {
    gap: 10,
  },
  adtTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  adtLabel: {
    ...Typography.labelMd,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: Colors.textSecondary,
  },
  adtValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  adtValue: {
    ...Typography.counterLg,
    color: Colors.textPrimary,
  },
  adtUnit: {
    ...Typography.bodyMd,
    color: Colors.textSecondary,
  },
  adtSub: {
    ...Typography.bodySm,
    color: Colors.textMuted,
  },
  adtGrid: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  adtMiniBox: {
    flex: 1,
    backgroundColor: Colors.subtleSurface,
    borderRadius: BorderRadius.lg,
    padding: 10,
    gap: 2,
  },
  adtMiniLabel: {
    ...Typography.labelMd,
    fontSize: 10,
    fontWeight: '700',
    color: Colors.textMuted,
  },
  adtMiniVal: {
    ...Typography.bodyLg,
    fontFamily: Typography.counterMd.fontFamily,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  adtMiniSub: {
    ...Typography.bodySm,
    fontSize: 10,
    color: Colors.textSecondary,
  },
  sectionCard: {
    gap: 14,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  cardTitle: {
    ...Typography.headlineSm,
    color: Colors.textPrimary,
  },
  cardSub: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  peakRow: {
    flexDirection: 'row',
    gap: 8,
  },
  peakBox: {
    flex: 1,
    backgroundColor: Colors.subtleSurface,
    borderRadius: BorderRadius.lg,
    padding: 10,
    gap: 2,
  },
  peakBoxLabel: {
    ...Typography.labelMd,
    fontSize: 10,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  peakBoxVal: {
    ...Typography.bodySm,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  corridorList: {
    gap: 12,
  },
  corridorItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: Colors.subtleSurface,
    borderRadius: BorderRadius.xl,
    padding: 12,
  },
  rankBadge: {
    width: 26,
    height: 26,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  rankText: {
    ...Typography.labelMd,
    color: Colors.onPrimary,
    fontWeight: '700',
  },
  corridorInfo: {
    flex: 1,
    gap: 4,
  },
  corridorTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  corridorName: {
    ...Typography.bodyMd,
    fontWeight: '700',
    color: Colors.textPrimary,
    flex: 1,
  },
  corridorVol: {
    ...Typography.bodyMd,
    fontFamily: Typography.counterMd.fontFamily,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  corridorBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  corridorType: {
    ...Typography.bodySm,
    color: Colors.textSecondary,
    flex: 1,
  },
  corridorPctPill: {
    backgroundColor: Colors.primaryFixed,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
  },
  corridorPctText: {
    ...Typography.labelMd,
    fontSize: 11,
    fontWeight: '700',
    color: Colors.onPrimaryFixed,
  },
  progressTrack: {
    height: 5,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.borders,
    overflow: 'hidden',
    marginTop: 4,
  },
  progressFill: {
    height: '100%',
    backgroundColor: Colors.primaryDark,
    borderRadius: BorderRadius.full,
  },
});
