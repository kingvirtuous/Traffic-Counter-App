import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  Button,
  ConfirmModal,
  GlassBackground,
  GlassCard,
} from '@/src/components';
import { VEHICLE_CATEGORIES, VehicleCategory } from '@/src/constants';
import { notifyDatabaseChanged } from '@/src/hooks';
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

export default function LiveCountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [direction, setDirection] = useState<'inbound' | 'outbound'>('inbound');
  const [stopModalVisible, setStopModalVisible] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [saving, setSaving] = useState(false);
  const creatingRef = useRef(false);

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

  return (
    <GlassBackground>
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
            className="h-10 w-10 items-center justify-center rounded-2xl border border-white/80 bg-white/70">
            <MaterialCommunityIcons name="close" size={20} color="#0F172A" />
          </Pressable>

          <View className="flex-row items-center gap-2 rounded-full border border-white/80 bg-white/75 px-3.5 py-1.5">
            <View
              className={`h-2.5 w-2.5 rounded-full ${
                isPaused ? 'bg-amber-500' : 'bg-emerald-500'
              }`}
            />
            <Text className="font-mono text-xs font-bold text-slate-900">
              {isPaused ? 'PAUSED' : formatTimer(elapsedSeconds)}
            </Text>
          </View>

          <Pressable
            onPress={() =>
              setDirection((d) => (d === 'inbound' ? 'outbound' : 'inbound'))
            }
            className="flex-row items-center gap-1 rounded-full border border-white/80 bg-white/75 px-3 py-2">
            <MaterialCommunityIcons
              name={direction === 'inbound' ? 'arrow-down' : 'arrow-up'}
              size={15}
              color="#0284C7"
            />
            <Text className="text-xs font-semibold text-slate-800 capitalize">
              {direction}
            </Text>
          </Pressable>
        </View>

        {/* Total Hero Glass Card */}
        <GlassCard intensity={65}>
          <View className="flex-row items-center justify-between">
            <View>
              <Text className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Total Vehicles
              </Text>
              <Text className="mt-1 text-5xl font-bold text-slate-900">
                {totalCount.toLocaleString()}
              </Text>
            </View>
            <View className="items-end rounded-2xl bg-white/60 border border-white/80 px-3.5 py-2.5">
              <Text className="text-[11px] font-medium text-slate-500">
                Pace
              </Text>
              <Text className="text-lg font-bold text-sky-700">
                {flowRate} <Text className="text-xs font-normal text-slate-500">/ hr</Text>
              </Text>
            </View>
          </View>
        </GlassCard>

        {/* Thumb-Friendly 2x2 Tap Cards */}
        <View className="gap-3">
          <Text className="text-center text-xs font-medium text-slate-500">
            {isPaused
              ? 'Counting is paused — tap Resume below'
              : 'Tap any vehicle card below to count'}
          </Text>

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
        </View>

        {/* Bottom Controls */}
        <View className="flex-row gap-3">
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
      <GlassCard intensity={60}>
        <View className="flex-row items-center justify-between">
          <View
            className="h-11 w-11 items-center justify-center rounded-2xl"
            style={{ backgroundColor: tintColor }}>
            <MaterialCommunityIcons
              name={icon as keyof typeof MaterialCommunityIcons.glyphMap}
              size={24}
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
            className={`h-8 w-8 items-center justify-center rounded-full border border-slate-900/10 bg-white/70 ${
              count <= 0 ? 'opacity-30' : 'active:bg-slate-200'
            }`}>
            <MaterialCommunityIcons name="minus" size={16} color="#334155" />
          </Pressable>
        </View>

        <Text className="mt-4 text-4xl font-bold text-slate-900">
          {count.toLocaleString()}
        </Text>
        <Text className="mt-0.5 text-sm font-semibold text-slate-600">
          {label}
        </Text>
      </GlassCard>
    </Pressable>
  );
}
