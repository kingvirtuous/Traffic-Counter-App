import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  Button,
  ConfirmModal,
  GlassBackground,
  GlassCard,
} from '@/src/components';
import { VEHICLE_CATEGORIES, VehicleCategory } from '@/src/constants';
import { insertCountEvent, updateSession } from '@/src/database';
import {
  SimulatedDetectorStream,
  TripwireDetector,
  VehicleTracker,
} from '@/src/engine';
import type { DetectionSource, TrackedVehicle } from '@/src/engine';
import { notifyDatabaseChanged, useSettings } from '@/src/hooks';
import {
  completeSession,
  recordManualVehicle,
  startLiveSession,
  undoManualVehicle,
} from '@/src/services';

function formatTimer(totalSec: number): string {
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const CATEGORY_COLOR: Record<VehicleCategory, string> = {
  car: '#059669',
  motorcycle: '#D97706',
  bus: '#7C3AED',
  truck: '#DC2626',
};

export default function LiveCountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { settings } = useSettings();
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [autoMode, setAutoMode] = useState(false);
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [lineY, setLineY] = useState(0.5); // normalized [0.25..0.75]
  const [lineFlashing, setLineFlashing] = useState(false);

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [direction, setDirection] = useState<'inbound' | 'outbound'>('inbound');
  const [stopModalVisible, setStopModalVisible] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [saving, setSaving] = useState(false);
  const [tracks, setTracks] = useState<TrackedVehicle[]>([]);

  const creatingRef = useRef(false);
  const detectorRef = useRef<DetectionSource>(new SimulatedDetectorStream());
  const trackerRef = useRef(new VehicleTracker());
  const tripwireRef = useRef(new TripwireDetector());

  const [counts, setCounts] = useState<Record<VehicleCategory, number>>({
    car: 0,
    motorcycle: 0,
    bus: 0,
    truck: 0,
  });

  const totalCount =
    counts.car + counts.motorcycle + counts.bus + counts.truck;

  useEffect(() => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    startLiveSession()
      .then((session) => {
        setSessionId(session.id);
        notifyDatabaseChanged();
      })
      .catch((err) => {
        Alert.alert('Could Not Start Session', String(err));
      });
  }, []);

  useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isPaused]);

  // Phase 4 Auto Detection + Tracking + Tripwire Loop
  useEffect(() => {
    if (!autoMode || isPaused || !sessionId) {
      setTracks([]);
      return;
    }

    const interval = setInterval(async () => {
      const detections = detectorRef.current.nextFrame();
      const activeTracks = trackerRef.current.update(detections);
      setTracks(activeTracks);

      const crossings = tripwireRef.current.evaluate(
        activeTracks,
        trackerRef.current,
        {
          lineY,
          directionMode: settings.defaultDirection,
          confidenceThreshold: settings.confidenceThreshold,
          debounceSeconds: settings.debounceWindow,
        }
      );

      if (crossings.length > 0) {
        setLineFlashing(true);
        setTimeout(() => setLineFlashing(false), 260);

        for (const evt of crossings) {
          const res = await insertCountEvent(
            {
              sessionId,
              trackingId: evt.trackingId,
              vehicleCategory: evt.category,
              confidence: evt.confidence,
              direction: evt.direction,
              timestamp: evt.timestamp,
            },
            settings.debounceWindow
          );

          if (res.inserted) {
            setCounts((prev) => ({
              ...prev,
              [evt.category]: prev[evt.category] + 1,
            }));
          }
        }
        notifyDatabaseChanged();
      }
    }, 180);

    return () => clearInterval(interval);
  }, [
    autoMode,
    isPaused,
    sessionId,
    lineY,
    settings.defaultDirection,
    settings.confidenceThreshold,
    settings.debounceWindow,
  ]);

  const handleAdd = async (category: VehicleCategory) => {
    if (isPaused || !sessionId) return;
    setCounts((prev) => ({ ...prev, [category]: prev[category] + 1 }));
    try {
      await recordManualVehicle(sessionId, category, direction);
      notifyDatabaseChanged();
    } catch (err) {
      Alert.alert('Count Error', String(err));
    }
  };

  const handleUndo = async (category: VehicleCategory) => {
    if (!sessionId || counts[category] <= 0) return;
    setCounts((prev) => ({
      ...prev,
      [category]: Math.max(0, prev[category] - 1),
    }));
    try {
      await undoManualVehicle(sessionId, category);
      notifyDatabaseChanged();
    } catch {
      // Ignore if nothing to undo
    }
  };

  const handleFinish = async () => {
    if (!sessionId || saving) return;
    setSaving(true);
    try {
      const suppressed = tripwireRef.current.getSuppressedCount();
      if (suppressed > 0) {
        await updateSession(sessionId, {
          duplicatesSuppressed: suppressed,
        });
      }
      await completeSession(sessionId, elapsedSeconds);
      notifyDatabaseChanged();
      setStopModalVisible(false);
      router.replace(`/sessions/${sessionId}`);
    } catch (err) {
      Alert.alert('Save Error', String(err));
      setSaving(false);
    }
  };

  const flowRate =
    elapsedSeconds > 0
      ? Math.round((totalCount / Math.max(elapsedSeconds, 1)) * 3600)
      : 0;

  const showLiveCamera = cameraEnabled && permission?.granted;

  return (
    <GlassBackground>
      {/* Live Camera Feed Background */}
      {showLiveCamera ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <CameraView style={StyleSheet.absoluteFill} facing={facing} />
        </View>
      ) : null}

      {/* Phase 4 Tracking Bounding Boxes & Counting Line Overlay */}
      {autoMode ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {/* Tracked Vehicle Bounding Boxes */}
          {tracks.map((t) => {
            const color = CATEGORY_COLOR[t.category];
            return (
              <View
                key={t.trackingId}
                style={{
                  position: 'absolute',
                  left: `${t.box.x * 100}%`,
                  top: `${t.box.y * 100}%`,
                  width: `${t.box.width * 100}%`,
                  height: `${t.box.height * 100}%`,
                  borderWidth: 2,
                  borderColor: t.crossed ? '#10B981' : color,
                  borderRadius: 8,
                  backgroundColor: t.crossed
                    ? 'rgba(16, 185, 129, 0.16)'
                    : 'rgba(255, 255, 255, 0.1)',
                }}>
                <View
                  style={{
                    position: 'absolute',
                    top: -20,
                    left: -2,
                    backgroundColor: t.crossed ? '#10B981' : color,
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    borderRadius: 6,
                  }}>
                  <Text className="text-[10px] font-bold text-white capitalize">
                    {t.category} #{t.trackingId} • {t.confidence}%
                  </Text>
                </View>
              </View>
            );
          })}

          {/* Virtual Counting Line */}
          <View
            style={{ top: `${lineY * 100}%` }}
            className="absolute left-5 right-5 flex-row items-center">
            <View
              className={`h-3 w-3 rounded-full border-2 border-white ${
                lineFlashing ? 'bg-emerald-400' : 'bg-sky-400'
              }`}
            />
            <View
              className={`flex-1 h-0.5 ${
                lineFlashing ? 'bg-emerald-400' : 'bg-sky-400/90'
              }`}
            />
            <View className="rounded-full bg-white/90 px-2.5 py-0.5 mx-1">
              <Text
                className={`text-[10px] font-bold ${
                  lineFlashing ? 'text-emerald-700' : 'text-sky-700'
                }`}>
                {lineFlashing ? 'COUNTED!' : 'COUNTING LINE'}
              </Text>
            </View>
            <View
              className={`flex-1 h-0.5 ${
                lineFlashing ? 'bg-emerald-400' : 'bg-sky-400/90'
              }`}
            />
            <View
              className={`h-3 w-3 rounded-full border-2 border-white ${
                lineFlashing ? 'bg-emerald-400' : 'bg-sky-400'
              }`}
            />
          </View>
        </View>
      ) : null}

      <View
        className="flex-1 px-4 justify-between"
        style={{
          paddingTop: Math.max(insets.top + 8, 16),
          paddingBottom: Math.max(insets.bottom + 12, 20),
        }}>
        {/* Top Bar */}
        <View className="flex-row items-center justify-between gap-2">
          <Pressable
            onPress={() => setStopModalVisible(true)}
            className="h-10 w-10 items-center justify-center rounded-2xl border border-white/80 bg-white/75">
            <MaterialCommunityIcons name="close" size={20} color="#0F172A" />
          </Pressable>

          <View className="flex-row items-center gap-2 rounded-full border border-white/80 bg-white/80 px-3 py-1.5">
            <View
              className={`h-2.5 w-2.5 rounded-full ${
                isPaused ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
            />
            <Text className="font-mono text-xs font-bold text-slate-900">
              {isPaused ? 'PAUSED' : formatTimer(elapsedSeconds)}
            </Text>
          </View>

          <View className="flex-row items-center gap-1.5">
            {/* Auto / Manual Toggle */}
            <Pressable
              onPress={() => setAutoMode((v) => !v)}
              className={`flex-row items-center gap-1 rounded-2xl border px-3 h-10 ${
                autoMode
                  ? 'border-emerald-400/60 bg-emerald-500/20'
                  : 'border-white/80 bg-white/75'
              }`}>
              <MaterialCommunityIcons
                name={autoMode ? 'auto-fix' : 'gesture-tap'}
                size={16}
                color={autoMode ? '#059669' : '#0284C7'}
              />
              <Text
                className={`text-xs font-bold ${
                  autoMode ? 'text-emerald-800' : 'text-slate-800'
                }`}>
                {autoMode ? 'Auto' : 'Manual'}
              </Text>
            </Pressable>

            {showLiveCamera ? (
              <Pressable
                onPress={() =>
                  setFacing((f) => (f === 'back' ? 'front' : 'back'))
                }
                className="h-10 w-10 items-center justify-center rounded-2xl border border-white/80 bg-white/75">
                <MaterialCommunityIcons
                  name="camera-flip-outline"
                  size={19}
                  color="#0F172A"
                />
              </Pressable>
            ) : null}

            <Pressable
              onPress={() => setCameraEnabled((v) => !v)}
              className={`h-10 w-10 items-center justify-center rounded-2xl border ${
                cameraEnabled
                  ? 'border-sky-400/50 bg-sky-500/20'
                  : 'border-white/80 bg-white/75'
              }`}>
              <MaterialCommunityIcons
                name={cameraEnabled ? 'video' : 'video-off-outline'}
                size={19}
                color={cameraEnabled ? '#0284C7' : '#475569'}
              />
            </Pressable>
          </View>
        </View>

        {/* Counting Line Position Controls (when Auto Mode active) */}
        {autoMode ? (
          <View className="flex-row items-center justify-between mt-2">
            <View className="flex-row items-center gap-1.5 rounded-full bg-white/80 border border-white/90 px-3 py-1.5">
              <Text className="text-[11px] font-semibold text-slate-700">
                Line Position
              </Text>
              <Pressable
                onPress={() => setLineY((y) => Math.max(0.25, +(y - 0.05).toFixed(2)))}
                className="h-6 w-6 items-center justify-center rounded-full bg-slate-900/10">
                <MaterialCommunityIcons name="arrow-up" size={14} color="#0F172A" />
              </Pressable>
              <Pressable
                onPress={() => setLineY((y) => Math.min(0.65, +(y + 0.05).toFixed(2)))}
                className="h-6 w-6 items-center justify-center rounded-full bg-slate-900/10">
                <MaterialCommunityIcons name="arrow-down" size={14} color="#0F172A" />
              </Pressable>
            </View>

            <Pressable
              onPress={() =>
                setDirection((d) => (d === 'inbound' ? 'outbound' : 'inbound'))
              }
              className="flex-row items-center gap-1 rounded-full border border-white/80 bg-white/80 px-3 py-1.5">
              <MaterialCommunityIcons
                name={direction === 'inbound' ? 'arrow-down' : 'arrow-up'}
                size={14}
                color="#0284C7"
              />
              <Text className="text-[11px] font-semibold text-slate-800 capitalize">
                {direction}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Camera Permission Prompt */}
        {cameraEnabled && permission && !permission.granted ? (
          <GlassCard intensity={75}>
            <View className="flex-row items-center justify-between gap-3">
              <View className="flex-1">
                <Text className="text-sm font-bold text-slate-900">
                  Camera Preview Off
                </Text>
                <Text className="text-xs text-slate-600 mt-0.5">
                  Allow camera access to watch the road, or count by tapping below.
                </Text>
              </View>
              <Button
                title="Allow"
                onPress={requestPermission}
                className="h-9 px-3.5"
              />
            </View>
          </GlassCard>
        ) : null}

        {/* Spacer when camera or auto overlay is active */}
        {showLiveCamera || autoMode ? <View className="flex-1" /> : null}

        {/* Bottom Glass Counting Deck */}
        <View className="gap-3">
          {/* Total Hero Glass Card */}
          <GlassCard intensity={70}>
            <View className="flex-row items-center justify-between">
              <View>
                <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Total Vehicles
                </Text>
                <Text className="mt-0.5 text-4xl font-bold text-slate-900">
                  {totalCount.toLocaleString()}
                </Text>
              </View>
              <View className="items-end rounded-2xl bg-white/65 border border-white/80 px-3.5 py-2">
                <Text className="text-[11px] font-medium text-slate-500">
                  Pace
                </Text>
                <Text className="text-base font-bold text-sky-700">
                  {flowRate}{' '}
                  <Text className="text-xs font-normal text-slate-500">/ hr</Text>
                </Text>
              </View>
            </View>
          </GlassCard>

          {/* 2x2 Thumb-Friendly Glass Tap Cards */}
          <View className="flex-row gap-3">
            {VEHICLE_CATEGORIES.slice(0, 2).map((cat) => (
              <TapCounterCard
                key={cat.key}
                label={cat.label}
                icon={cat.icon}
                color={cat.color}
                tintColor={cat.tintColor}
                count={counts[cat.key]}
                disabled={isPaused}
                onAdd={() => handleAdd(cat.key)}
                onUndo={() => handleUndo(cat.key)}
              />
            ))}
          </View>

          <View className="flex-row gap-3">
            {VEHICLE_CATEGORIES.slice(2, 4).map((cat) => (
              <TapCounterCard
                key={cat.key}
                label={cat.label}
                icon={cat.icon}
                color={cat.color}
                tintColor={cat.tintColor}
                count={counts[cat.key]}
                disabled={isPaused}
                onAdd={() => handleAdd(cat.key)}
                onUndo={() => handleUndo(cat.key)}
              />
            ))}
          </View>

          {/* Bottom Controls */}
          <View className="flex-row gap-3 pt-1">
            <Button
              title={isPaused ? 'Resume' : 'Pause'}
              variant="glass"
              onPress={() => setIsPaused((v) => !v)}
              className="flex-1"
              leftIcon={
                <MaterialCommunityIcons
                  name={isPaused ? 'play' : 'pause'}
                  size={18}
                  color="#0F172A"
                />
              }
            />
            <Button
              title="Finish & Save"
              variant="primary"
              onPress={() => setStopModalVisible(true)}
              className="flex-1"
              leftIcon={
                <MaterialCommunityIcons name="check" size={18} color="#FFFFFF" />
              }
            />
          </View>
        </View>
      </View>

      <ConfirmModal
        visible={stopModalVisible}
        title="Finish & Save Session?"
        message={`Save this counting session with ${totalCount.toLocaleString()} vehicles to your history?`}
        confirmLabel={saving ? 'Saving...' : 'Save Session'}
        onConfirm={handleFinish}
        onCancel={() => setStopModalVisible(false)}
      />
    </GlassBackground>
  );
}

function TapCounterCard({
  label,
  icon,
  color,
  tintColor,
  count,
  disabled,
  onAdd,
  onUndo,
}: {
  label: string;
  icon: string;
  color: string;
  tintColor: string;
  count: number;
  disabled: boolean;
  onAdd: () => void;
  onUndo: () => void;
}) {
  return (
    <Pressable
      onPress={onAdd}
      disabled={disabled}
      className={`flex-1 active:scale-[0.97] ${disabled ? 'opacity-60' : ''}`}>
      <GlassCard intensity={70}>
        <View className="flex-row items-center justify-between">
          <View
            className="h-10 w-10 items-center justify-center rounded-2xl"
            style={{ backgroundColor: tintColor }}>
            <MaterialCommunityIcons
              name={icon as keyof typeof MaterialCommunityIcons.glyphMap}
              size={22}
              color={color}
            />
          </View>

          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              onUndo();
            }}
            hitSlop={10}
            disabled={count <= 0}
            className={`h-8 w-8 items-center justify-center rounded-full border border-slate-900/10 bg-white/75 ${
              count <= 0 ? 'opacity-30' : 'active:bg-slate-200'
            }`}>
            <MaterialCommunityIcons name="minus" size={16} color="#334155" />
          </Pressable>
        </View>

        <Text className="mt-3 text-3xl font-bold text-slate-900">
          {count.toLocaleString()}
        </Text>
        <Text className="mt-0.5 text-xs font-semibold text-slate-600">
          {label}
        </Text>
      </GlassCard>
    </Pressable>
  );
}
