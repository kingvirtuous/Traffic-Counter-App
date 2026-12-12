import React, { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { useVideoPlayer, VideoView } from 'expo-video';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  AppHeader,
  Badge,
  Button,
  ConfirmModal,
  GlassBackground,
  GlassCard,
} from '@/src/components';
import { createSession, insertCountEvent, updateSession } from '@/src/database';
import { SAMPLE_VIDEO_METADATA } from '@/src/data/sampleData';
import {
  SimulatedDetectorStream,
  TripwireDetector,
  VehicleTracker,
} from '@/src/engine';
import { notifyDatabaseChanged, useSettings } from '@/src/hooks';
import { completeSession, formatBytes } from '@/src/services';
import { CountingDirection } from '@/src/types';

type JobState = 'waiting' | 'processing' | 'completed' | 'failed';

interface SelectedVideo {
  name: string;
  uri?: string;
  sizeText: string;
  isSample?: boolean;
}

export default function VideoCountScreen() {
  const router = useRouter();
  const { settings } = useSettings();
  const [selectedVideo, setSelectedVideo] = useState<SelectedVideo | null>(null);
  const [direction, setDirection] = useState<CountingDirection>('bidirectional');
  const [jobState, setJobState] = useState<JobState>('waiting');
  const [progress, setProgress] = useState(0);
  const [cancelModalVisible, setCancelModalVisible] = useState(false);
  const [createdSessionId, setCreatedSessionId] = useState<string | null>(null);
  const cancelledRef = useRef(false);

  const [tally, setTally] = useState({
    car: 0,
    motorcycle: 0,
    bus: 0,
    truck: 0,
    total: 0,
  });

  const player = useVideoPlayer(selectedVideo?.uri ?? null, (p) => {
    p.loop = true;
  });

  const handlePickVideo = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'video/*',
        copyToCacheDirectory: true,
      });

      if (result.canceled || !result.assets || result.assets.length === 0) {
        return;
      }

      const asset = result.assets[0];
      setSelectedVideo({
        name: asset.name,
        uri: asset.uri,
        sizeText: asset.size ? formatBytes(asset.size) : 'Video file',
        isSample: false,
      });
      setJobState('waiting');
      setProgress(0);
      setTally({ car: 0, motorcycle: 0, bus: 0, truck: 0, total: 0 });
    } catch (err) {
      Alert.alert('Could Not Open File Picker', String(err));
    }
  };

  const handleLoadSample = () => {
    setSelectedVideo({
      name: SAMPLE_VIDEO_METADATA.filename,
      sizeText: `${SAMPLE_VIDEO_METADATA.duration} • ${SAMPLE_VIDEO_METADATA.fileSize}`,
      isSample: true,
    });
    setJobState('waiting');
    setProgress(0);
    setTally({ car: 0, motorcycle: 0, bus: 0, truck: 0, total: 0 });
  };

  const handleRunVideoCount = async () => {
    if (!selectedVideo) return;
    cancelledRef.current = false;
    setJobState('processing');
    setProgress(0);
    setTally({ car: 0, motorcycle: 0, bus: 0, truck: 0, total: 0 });

    try {
      const session = await createSession({
        stationId: 'ST-402',
        locationName: `Video: ${selectedVideo.name}`,
        corridor: 'Recorded Video',
        source: 'video_import',
        direction,
        status: 'in_progress',
      });
      setCreatedSessionId(session.id);

      const detector = new SimulatedDetectorStream();
      const tracker = new VehicleTracker();
      const tripwire = new TripwireDetector();
      const totalFrames = 65;

      const persistSuppressed = async () => {
        const suppressed = tripwire.getSuppressedCount();
        if (suppressed > 0) {
          await updateSession(session.id, {
            duplicatesSuppressed: suppressed,
          });
        }
      };

      for (let f = 1; f <= totalFrames; f++) {
        if (cancelledRef.current) {
          await persistSuppressed();
          await completeSession(session.id, Math.max(60, f * 30));
          notifyDatabaseChanged();
          setJobState('waiting');
          return;
        }

        const detections = detector.nextFrame();
        const activeTracks = tracker.update(detections);
        const crossings = tripwire.evaluate(activeTracks, tracker, {
          lineY: 0.5,
          directionMode: direction,
          confidenceThreshold: settings.confidenceThreshold,
          debounceSeconds: settings.debounceWindow,
        });

        for (const evt of crossings) {
          const res = await insertCountEvent(
            {
              sessionId: session.id,
              trackingId: evt.trackingId,
              vehicleCategory: evt.category,
              confidence: evt.confidence,
              direction: evt.direction,
              timestamp: evt.timestamp,
            },
            settings.debounceWindow
          );
          if (res.inserted) {
            setTally((prev) => ({
              ...prev,
              [evt.category]: prev[evt.category] + 1,
              total: prev.total + 1,
            }));
          }
        }

        setProgress(Math.round((f / totalFrames) * 100));
        await new Promise((r) => setTimeout(r, 60));
      }

      await persistSuppressed();
      await completeSession(session.id, 3600);
      notifyDatabaseChanged();
      setProgress(100);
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
        subtitle="Select a recorded clip"
        showBack
        showSettings={false}
      />

      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}>
        {/* Step 1: Video File & Preview */}
        {selectedVideo ? (
          <GlassCard>
            {selectedVideo.uri ? (
              <View className="mb-3 h-48 w-full overflow-hidden rounded-2xl bg-slate-900">
                <VideoView
                  player={player}
                  style={{ width: '100%', height: '100%' }}
                  nativeControls
                />
              </View>
            ) : null}

            <View className="flex-row items-center gap-3">
              <View className="h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15">
                <MaterialCommunityIcons
                  name="filmstrip"
                  size={24}
                  color="#4F46E5"
                />
              </View>
              <View className="flex-1">
                <Text
                  className="text-sm font-bold text-slate-900"
                  numberOfLines={1}>
                  {selectedVideo.name}
                </Text>
                <Text className="text-xs text-slate-500 mt-0.5">
                  {selectedVideo.sizeText}
                  {selectedVideo.isSample ? ' • Sample Clip' : ''}
                </Text>
              </View>
            </View>

            <Button
              title="Choose Another Video"
              variant="subtle"
              onPress={handlePickVideo}
              disabled={jobState === 'processing'}
              className="mt-3"
            />
          </GlassCard>
        ) : (
          <GlassCard>
            <View className="items-center py-6 gap-2.5">
              <View className="h-14 w-14 items-center justify-center rounded-3xl bg-sky-500/15">
                <MaterialCommunityIcons
                  name="video-plus-outline"
                  size={30}
                  color="#0284C7"
                />
              </View>
              <Text className="text-base font-bold text-slate-900">
                Choose a Traffic Video
              </Text>
              <Text className="text-center text-xs text-slate-500 px-4">
                Pick an MP4 or MOV video from your phone to count passing vehicles.
              </Text>
              <View className="mt-2 w-full gap-2">
                <Button title="Choose Video from Phone" onPress={handlePickVideo} />
                <Button
                  title="Use Sample Clip Instead"
                  variant="glass"
                  onPress={handleLoadSample}
                />
              </View>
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
                  disabled={jobState === 'processing'}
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
        {selectedVideo ? (
          <GlassCard>
            <View className="flex-row items-center justify-between mb-2">
              <Text className="text-base font-bold text-slate-900">
                {jobState === 'completed'
                  ? 'Counting Complete'
                  : jobState === 'processing'
                    ? `Counting Vehicles... ${progress}%`
                    : 'Ready to Start'}
              </Text>
              <Badge
                label={
                  jobState === 'completed'
                    ? `${tally.total} Counted`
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
              <MiniTally label="Cars" count={tally.car} />
              <MiniTally label="Bikes" count={tally.motorcycle} />
              <MiniTally label="Buses" count={tally.bus} />
              <MiniTally label="Trucks" count={tally.truck} />
            </View>
          </GlassCard>
        ) : null}

        {/* Actions */}
        {selectedVideo ? (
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
                  title="Stop"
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
        message="Vehicles counted so far will be saved to your session."
        confirmLabel="Stop & Save"
        destructive
        onConfirm={() => {
          cancelledRef.current = true;
          setCancelModalVisible(false);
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
