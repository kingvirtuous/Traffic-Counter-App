import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  AppHeader,
  Badge,
  Button,
  Card,
  ConfirmModal,
  HourlyBarChart,
  OfflineBanner,
} from '@/src/components';
import {
  BorderRadius,
  Colors,
  Spacing,
  Typography,
  VEHICLE_CATEGORIES,
} from '@/src/constants';
import { notifyDatabaseChanged, useSessionDetail } from '@/src/hooks';
import { generateAndSaveReport } from '@/src/services';

export default function SessionDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { detail, loading, deleteCurrentSession } = useSessionDetail(id);

  if (loading) {
    return (
      <View style={styles.screen}>
        <AppHeader title="Session Details" subtitle="Loading..." stationId="ST-402" showBack />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ ...Typography.bodyMd, color: Colors.textSecondary }}>
            Loading session from SQLite...
          </Text>
        </View>
      </View>
    );
  }

  if (!detail) {
    return (
      <View style={styles.screen}>
        <AppHeader title="Session Details" subtitle="Not Found" stationId="ST-402" showBack />
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 }}>
          <Text style={{ ...Typography.headlineSm, color: Colors.textPrimary }}>
            Session Not Found
          </Text>
          <Text style={{ ...Typography.bodySm, color: Colors.textSecondary, textAlign: 'center' }}>
            This session may have been deleted from local SQLite storage.
          </Text>
          <Button title="Back to Sessions" onPress={() => router.back()} />
        </View>
      </View>
    );
  }

  const { session } = detail;
  const durationHours = (Math.max(session.durationMinutes, 1) / 60).toFixed(1);
  const startStr = new Date(session.startTime).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const startClock = new Date(session.startTime).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const endClock = session.endTime
    ? new Date(session.endTime).toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'In Progress';

  const handleExportSessionCsv = async () => {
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
          telemetryHash: true,
        },
        share: true,
      });
      notifyDatabaseChanged();
      if (!res.shared) {
        Alert.alert('CSV Exported', `Saved ${res.report.filename} (${res.report.fileSize}).`);
      }
    } catch (err) {
      Alert.alert('Export Error', String(err));
    } finally {
      setExporting(false);
    }
  };

  return (
    <View style={styles.screen}>
      <AppHeader
        title="Session Details"
        subtitle={`#${session.id.slice(0, 12).toUpperCase()}`}
        stationId={session.stationId}
        showBack
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}>
        <OfflineBanner />

        {/* Audit Verified Banner */}
        <View style={styles.auditBanner}>
          <MaterialCommunityIcons
            name="check-decagram"
            size={18}
            color={Colors.primaryDark}
          />
          <Text style={styles.auditText}>
            {session.status === 'verified'
              ? 'Audit Session Verified • Ready for Transit'
              : session.status === 'in_progress'
                ? 'Active Session • Writing to SQLite'
                : 'Completed Session • Stored Locally'}
          </Text>
          <Badge label={session.stationId} variant="primary" />
        </View>

        {/* Station & Metadata Card */}
        <Card style={styles.sectionCard}>
          <View style={styles.locRow}>
            <View style={styles.locIcon}>
              <MaterialCommunityIcons
                name="map-marker"
                size={20}
                color={Colors.primaryDark}
              />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.locTitleRow}>
                <Text style={styles.locTitle} numberOfLines={1}>
                  {session.locationName}
                </Text>
                <Badge label={session.direction} variant="subtle" />
              </View>
              <Text style={styles.locSub}>
                {session.corridor ?? 'Local Survey Corridor'}
              </Text>
            </View>
          </View>

          <View style={styles.metaPill}>
            <MaterialCommunityIcons
              name="clock-outline"
              size={14}
              color={Colors.textSecondary}
            />
            <Text style={styles.metaText}>
              {startStr} • {startClock} – {endClock} ({durationHours} Hrs)
            </Text>
          </View>
          <View style={styles.metaPill}>
            <MaterialCommunityIcons
              name="video-outline"
              size={14}
              color={Colors.textSecondary}
            />
            <Text style={styles.metaText}>
              {session.source === 'live_camera'
                ? 'Live Camera / Manual Field Count'
                : 'Recorded Video Import'}
            </Text>
          </View>

          <View style={styles.qualityRow}>
            <Text style={styles.qualityText}>
              <Text style={{ fontWeight: '700', color: Colors.textPrimary }}>
                {session.confidenceAvg}%
              </Text>{' '}
              Confidence
            </Text>
            <Text style={styles.qualityText}>
              • {session.duplicatesSuppressed} duplicate drops suppressed
            </Text>
            <Text style={styles.zeroLoss}>Zero Data Loss</Text>
          </View>
        </Card>

        {/* Gross Traffic Count */}
        <Card style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.overline}>GROSS TRAFFIC COUNT</Text>
            <Badge label={session.status} variant="success" />
          </View>
          <View style={styles.grossRow}>
            <Text style={styles.grossVal}>
              {session.totalVehicles.toLocaleString()}
            </Text>
            <Text style={styles.grossUnit}>vehicles</Text>
          </View>

          <View style={styles.summaryGrid}>
            <View style={styles.summaryBox}>
              <Text style={styles.summaryLabel}>Avg Flow</Text>
              <Text style={styles.summaryVal}>{detail.avgFlowRate}</Text>
              <Text style={styles.summaryUnit}>veh / hr</Text>
            </View>
            <View style={styles.summaryBox}>
              <Text style={styles.summaryLabel}>Peak Flow</Text>
              <Text style={[styles.summaryVal, { color: Colors.primaryDark }]}>
                {detail.peakFlowRate.toLocaleString()}
              </Text>
              <Text style={styles.summaryUnit}>
                veh / hr ({detail.peakFlowHour})
              </Text>
            </View>
            <View style={styles.summaryBox}>
              <Text style={styles.summaryLabel}>Duration</Text>
              <Text style={styles.summaryVal}>{durationHours}</Text>
              <Text style={styles.summaryUnit}>continuous hrs</Text>
            </View>
          </View>
        </Card>

        {/* Classification Split */}
        <Card style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Classification Split</Text>
            <Text style={styles.cardSub}>FHWA 13-Class Grouped</Text>
          </View>

          {detail.classificationSplit.map((item) => {
            const cfg = VEHICLE_CATEGORIES.find((c) => c.key === item.category);
            return (
              <View key={item.category} style={styles.splitItem}>
                <View style={styles.splitTop}>
                  <View style={styles.splitLeft}>
                    <View
                      style={[
                        styles.splitIcon,
                        { backgroundColor: cfg?.tintColor },
                      ]}>
                      <MaterialCommunityIcons
                        name={
                          (cfg?.icon ?? 'car') as keyof typeof MaterialCommunityIcons.glyphMap
                        }
                        size={16}
                        color={cfg?.color}
                      />
                    </View>
                    <Text style={styles.splitLabel}>{item.label}</Text>
                  </View>
                  <View style={styles.splitRight}>
                    <Text style={styles.splitCount}>
                      {item.count.toLocaleString()}
                    </Text>
                    <Badge
                      label={`${item.percentage}%`}
                      variant={item.category}
                    />
                  </View>
                </View>
                <View style={styles.barTrack}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        width: `${item.percentage}%`,
                        backgroundColor: cfg?.color ?? Colors.primaryDark,
                      },
                    ]}
                  />
                </View>
              </View>
            );
          })}
        </Card>

        {/* Directional Split */}
        <Card style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Directional Split</Text>
            <Text style={styles.cardSub}>Bidirectional Tripwire</Text>
          </View>

          <View style={styles.splitBar}>
            <View
              style={[
                styles.splitBarLeft,
                { flex: detail.directionalSplit.inbound.percentage },
              ]}
            />
            <View
              style={[
                styles.splitBarRight,
                { flex: detail.directionalSplit.outbound.percentage },
              ]}
            />
          </View>

          <View style={styles.dirCards}>
            <View style={styles.dirCard}>
              <Text style={styles.dirCardLabel}>Inbound (N → S)</Text>
              <Text style={styles.dirCardVal}>
                {detail.directionalSplit.inbound.count.toLocaleString()}
              </Text>
              <Text style={styles.dirCardSub}>
                {detail.directionalSplit.inbound.percentage}% • Peak{' '}
                {detail.directionalSplit.inbound.peakTime}
              </Text>
            </View>
            <View style={styles.dirCard}>
              <Text style={styles.dirCardLabel}>Outbound (S → N)</Text>
              <Text style={styles.dirCardVal}>
                {detail.directionalSplit.outbound.count.toLocaleString()}
              </Text>
              <Text style={styles.dirCardSub}>
                {detail.directionalSplit.outbound.percentage}% • Peak{' '}
                {detail.directionalSplit.outbound.peakTime}
              </Text>
            </View>
          </View>
        </Card>

        {/* Hourly Volume Distribution */}
        <Card style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Hourly Volume Distribution</Text>
            <Badge label={`Peak: ${detail.peakFlowRate.toLocaleString()} veh/hr`} variant="primary" />
          </View>
          {detail.hourlyDistribution.length > 0 ? (
            <HourlyBarChart data={detail.hourlyDistribution} />
          ) : (
            <Text style={{ ...Typography.bodySm, color: Colors.textMuted }}>
              No hourly interval data recorded for this session yet.
            </Text>
          )}
        </Card>

        {/* Calibration & Engine Telemetry */}
        <Card style={styles.sectionCard}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Calibration & Engine Telemetry</Text>
            <Badge label="SQLite Local" variant="success" />
          </View>
          <TelemetryRow label="Session ID" value={session.id} />
          <TelemetryRow label="Station & Direction" value={`${session.stationId} • ${session.direction}`} />
          <TelemetryRow label="Sync Status" value={session.syncStatus.toUpperCase()} />
          <TelemetryRow label="Local Persistence Format" value="SQLite (traffic_count.db)" />
        </Card>

        <Button
          title={exporting ? 'Exporting CSV...' : 'Export CSV Report (FHWA / AASHTO)'}
          onPress={handleExportSessionCsv}
          disabled={exporting}
          leftIcon={
            <MaterialCommunityIcons
              name="download"
              size={18}
              color={Colors.onPrimary}
            />
          }
        />
        <Button
          title="Delete Survey Session"
          variant="danger"
          onPress={() => setDeleteVisible(true)}
          leftIcon={
            <MaterialCommunityIcons
              name="trash-can-outline"
              size={18}
              color={Colors.vehicleTruck}
            />
          }
        />
      </ScrollView>

      <ConfirmModal
        visible={deleteVisible}
        title="Delete Survey Session?"
        message="This will permanently remove the session and all associated count events from local SQLite."
        confirmLabel="Delete Session"
        destructive
        onConfirm={async () => {
          setDeleteVisible(false);
          await deleteCurrentSession();
          router.back();
        }}
        onCancel={() => setDeleteVisible(false)}
      />
    </View>
  );
}

function TelemetryRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.telemetryRow}>
      <Text style={styles.telemetryLabel}>{label}</Text>
      <Text style={styles.telemetryValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.backgroundCanvas },
  scroll: { flex: 1 },
  content: { padding: Spacing.margin, gap: Spacing.md, paddingBottom: Spacing.xl },
  auditBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E0F2FE',
    borderRadius: BorderRadius.xl,
    padding: 12,
    gap: 8,
  },
  auditText: { ...Typography.labelMd, color: Colors.primaryDark, fontWeight: '700', flex: 1 },
  sectionCard: { gap: 10 },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  locIcon: {
    width: 38,
    height: 38,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.primaryFixed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  locTitle: { ...Typography.headlineSm, color: Colors.textPrimary },
  locSub: { ...Typography.bodySm, color: Colors.textSecondary },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.subtleSurface,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.lg,
  },
  metaText: { ...Typography.bodySm, color: Colors.textSecondary },
  qualityRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingTop: 4 },
  qualityText: { ...Typography.labelMd, color: Colors.textSecondary },
  zeroLoss: { ...Typography.labelMd, color: Colors.vehicleCar, fontWeight: '700' },
  cardHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  overline: { ...Typography.labelMd, fontWeight: '700', color: Colors.textSecondary, letterSpacing: 0.5 },
  grossRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  grossVal: { ...Typography.counterLg, color: Colors.textPrimary },
  grossUnit: { ...Typography.bodyMd, color: Colors.textSecondary },
  summaryGrid: { flexDirection: 'row', gap: 8 },
  summaryBox: { flex: 1, backgroundColor: Colors.subtleSurface, borderRadius: BorderRadius.lg, padding: 10, gap: 2 },
  summaryLabel: { ...Typography.labelMd, color: Colors.textSecondary },
  summaryVal: { ...Typography.bodyLg, fontFamily: Typography.counterMd.fontFamily, fontWeight: '700', color: Colors.textPrimary },
  summaryUnit: { ...Typography.bodySm, fontSize: 10, color: Colors.textMuted },
  cardTitle: { ...Typography.headlineSm, color: Colors.textPrimary },
  cardSub: { ...Typography.labelMd, color: Colors.textSecondary },
  splitItem: { gap: 6 },
  splitTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  splitLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  splitIcon: { width: 28, height: 28, borderRadius: BorderRadius.lg, alignItems: 'center', justifyContent: 'center' },
  splitLabel: { ...Typography.bodyMd, fontWeight: '600', color: Colors.textPrimary },
  splitRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  splitCount: { ...Typography.bodyMd, fontFamily: Typography.counterMd.fontFamily, fontWeight: '700', color: Colors.textPrimary },
  barTrack: { height: 6, backgroundColor: Colors.subtleSurface, borderRadius: BorderRadius.full, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: BorderRadius.full },
  splitBar: { flexDirection: 'row', height: 8, borderRadius: BorderRadius.full, overflow: 'hidden', gap: 2 },
  splitBarLeft: { backgroundColor: Colors.vehicleCar },
  splitBarRight: { backgroundColor: Colors.primaryDark },
  dirCards: { flexDirection: 'row', gap: 8 },
  dirCard: { flex: 1, backgroundColor: Colors.subtleSurface, borderRadius: BorderRadius.xl, padding: 12, gap: 4 },
  dirCardLabel: { ...Typography.labelMd, color: Colors.textSecondary },
  dirCardVal: { ...Typography.headlineMd, fontFamily: Typography.counterMd.fontFamily, color: Colors.textPrimary },
  dirCardSub: { ...Typography.bodySm, fontSize: 11, color: Colors.textMuted },
  telemetryRow: { backgroundColor: Colors.subtleSurface, borderRadius: BorderRadius.lg, padding: 10, gap: 2 },
  telemetryLabel: { ...Typography.labelMd, color: Colors.textMuted },
  telemetryValue: { ...Typography.bodySm, fontWeight: '700', color: Colors.textPrimary },
});
