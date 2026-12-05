import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  AppHeader,
  Badge,
  Button,
  ConfirmModal,
  GlassBackground,
  GlassCard,
} from '@/src/components';
import { VehicleCategory } from '@/src/constants';
import { createSession, insertCountEvent } from '@/src/database';
import { SAMPLE_VIDEO_METADATA } from '@/src/data/sampleData';
import { notifyDatabaseChanged } from '@/src/hooks';
import { completeSession } from '@/src/services';
import { CountingDirection } from '@/src/types';

type JobState = 'waiting' | 'processing' | 'completed' | 'failed';

export default function VideoCountScreen() {
  const router = useRouter();
  const [hasFile, setHasFile] = useState(true);
  const [direction, setDirection] = useState<CountingDirection>('bidirectional');
  const [jobState, setJobState] = useState<JobState>('waiting');
  const [cancelModalVisible, setCancelModalVisible] = useState(false);
  const [createdSessionId, setCreatedSessionId] = useState<string | null>(null);
  const [tally, setTally] = useState({
    cars: 0,
    motorcycles: 0,
    buses: 0,
    trucks: 0,
    total: 0,
  });

  const progress =
    jobState === 'completed' ? 100 : jobState === 'processing' ? 60 : 0;

  const handleRunVideoCount = async () => {
    setJobState('processing');
    try {
      const session = await createSession({
        stationId: 'ST-402',
        locationName: `Video: ${SAMPLE_VIDEO_METADATA.filename}`,
        corridor: 'Recorded Video',
        source: 'video_import',
        direction,
        status: 'in_progress',
      });
      setCreatedSessionId(session.id);

      const batch: { cat: VehicleCategory; count: number }[] = [
        { cat: 'car', count: 45 },
        { cat: 'motorcycle', count: 18 },
        { cat: 'bus', count: 3 },
        { cat: 'truck', count: 8 },
      ];
      let trackId = 500;
      for (const item of batch) {
        for (let i = 0; i < item.count; i++) {
          trackId += 1;
          await insertCountEvent(
            {
              sessionId: session.id,
              trackingId: trackId,
              vehicleCategory: item.cat,
              confidence: 95,
              direction: trackId % 2 === 0 ? 'inbound' : 'outbound',
            },
            0
          );
        }
      }

      await completeSession(session.id, 3600);
      notifyDatabaseChanged();
      setTally({ cars: 45, motorcycles: 18, buses: 3, trucks: 8, total: 74 });
      setJobState('completed');
    } catch (err) {
      Alert.alert('Error', String(err));
      setJobState('failed');
    }
  };

  return (
    <GlassBackground>
      <AppHeader
        title="Count from Video"
        subtitle="Count vehicles from a recorded clip"
        showBack
        showSettings={false}
      />

      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}>
        {/* Step 1: Video File */}
        {hasFile ? (
          <GlassCard>
            <View className="flex-row items-center gap-3">
              <View className="h-14 w-14 items-center justify-center rounded-2xl bg-indigo-500/15">
                <MaterialCommunityIcons
                  name="filmstrip"
                  size={28}
                  color="#4F46E5"
                />
              </View>
              <View className="flex-1">
                <Text
                  className="text-sm font-bold text-slate-900"
                  numberOfLines={1}>
                  {SAMPLE_VIDEO_METADATA.filename}
                </Text>
                <Text className="text-xs text-slate-500 mt-0.5">
                  {SAMPLE_VIDEO_METADATA.duration} • {SAMPLE_VIDEO_METADATA.fileSize}
                </Text>
              </View>
            </View>
            <Button
              title="Change Video"
              variant="subtle"
              onPress={() => {
                setHasFile(false);
                setJobState('waiting');
              }}
              className="mt-3"
            />
          </GlassCard>
        ) : (
          <GlassCard>
            <View className="items-center py-6 gap-2.5">
              <MaterialCommunityIcons
                name="video-plus-outline"
                size={42}
                color="#0284C7"
              />
              <Text className="text-base font-bold text-slate-900">
                Choose a Traffic Video
              </Text>
              <Text className="text-center text-xs text-slate-500 px-4">
                Load a recorded MP4 or MOV clip to count passing vehicles.
              </Text>
              <Button
                title="Load Sample Clip"
                onPress={() => {
                  setHasFile(true);
                  setJobState('waiting');
                }}
                className="mt-2 px-6"
              />
            </View>
          </GlassCard>
        )}

        {/* Step 2: Direction */}
        <GlassCard>
          <Text className="text-sm font-bold text-slate-900 mb-2">
            Traffic Direction
          </Text>
          <View className="flex-row gap-2">
            {(
              [
                { key: 'inbound', label: 'Inbound' },
                { key: 'outbound', label: 'Outbound' },
                { key: 'bidirectional', label: 'Two-Way' },
              ] as { key: CountingDirection; label: string }[]
            ).map((item) => {
              const active = direction === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setDirection(item.key)}
                  className={`flex-1 items-center rounded-2xl py-2.5 border ${
                    active
                      ? 'bg-sky-600 border-sky-500'
                      : 'bg-white/60 border-white/80'
                  }`}>
                  <Text
                    className={`text-xs font-semibold ${
                      active ? 'text-white' : 'text-slate-700'
                    }`}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </GlassCard>

        {/* Step 3: Progress & Results */}
        {hasFile ? (
          <GlassCard>
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-base font-bold text-slate-900">
                {jobState === 'completed'
                  ? 'Counting Complete'
                  : jobState === 'processing'
                    ? 'Counting Vehicles...'
                    : 'Ready to Start'}
              </Text>
              <Badge
                label={
                  jobState === 'completed'
                    ? 'Saved'
                    : jobState === 'processing'
                      ? 'Working'
                      : 'Ready'
                }
                variant={jobState === 'completed' ? 'success' : 'primary'}
              />
            </View>

            <View className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80 my-2">
              <View
                className="h-full rounded-full bg-sky-600"
                style={{ width: `${progress}%` }}
              />
            </View>

            <View className="mt-3 flex-row justify-between rounded-2xl bg-white/60 border border-white/80 p-3">
              <MiniTally label="Cars" count={tally.cars} />
              <MiniTally label="Bikes" count={tally.motorcycles} />
              <MiniTally label="Buses" count={tally.buses} />
              <MiniTally label="Trucks" count={tally.trucks} />
            </View>
          </GlassCard>
        ) : null}

        {/* Actions */}
        {hasFile ? (
          jobState === 'completed' ? (
            <Button
              title="View Session Summary"
              onPress={() =>
                createdSessionId
                  ? router.replace(`/sessions/${createdSessionId}`)
                  : router.push('/(tabs)/sessions')
              }
            />
          ) : (
            <View className="flex-row gap-3">
              {jobState === 'processing' ? (
                <Button
                  title="Cancel"
                  variant="glass"
                  onPress={() => setCancelModalVisible(true)}
                  className="flex-1"
                />
              ) : null}
              <Button
                title={
                  jobState === 'processing' ? 'Counting...' : 'Start Counting'
                }
                onPress={handleRunVideoCount}
                disabled={jobState === 'processing'}
                className="flex-1"
              />
            </View>
          )
        ) : null}
      </ScrollView>

      <ConfirmModal
        visible={cancelModalVisible}
        title="Stop Video Counting?"
        message="You can restart counting this video anytime."
        confirmLabel="Stop"
        destructive
        onConfirm={() => {
          setCancelModalVisible(false);
          setJobState('waiting');
        }}
        onCancel={() => setCancelModalVisible(false)}
      />
    </GlassBackground>
  );
}

function MiniTally({ label, count }: { label: string; count: number }) {
  return (
    <View className="items-center">
      <Text className="text-lg font-bold text-slate-900">{count}</Text>
      <Text className="text-[11px] text-slate-500">{label}</Text>
    </View>
  );
}
