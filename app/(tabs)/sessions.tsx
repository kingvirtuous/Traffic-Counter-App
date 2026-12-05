import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AppHeader,
  Button,
  GlassBackground,
  GlassCard,
  SessionCard,
} from '@/src/components';
import { seedDemoData } from '@/src/database';
import { notifyDatabaseChanged, useSessions } from '@/src/hooks';

type FilterType = 'all' | 'live_camera' | 'video_import';

const FILTERS: { key: FilterType; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'live_camera', label: 'Live Count' },
  { key: 'video_import', label: 'From Video' },
];

export default function HistoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabBarHeight = 62 + Math.max(insets.bottom, 6);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<FilterType>('all');
  const { sessions } = useSessions();

  const filteredSessions = useMemo(() => {
    return sessions.filter((session) => {
      const matchesFilter =
        activeFilter === 'all' || session.source === activeFilter;

      const q = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !q ||
        session.locationName.toLowerCase().includes(q) ||
        (session.corridor?.toLowerCase().includes(q) ?? false);

      return matchesFilter && matchesSearch;
    });
  }, [sessions, activeFilter, searchQuery]);

  return (
    <GlassBackground>
      <AppHeader
        title="History"
        subtitle={`${sessions.length} saved ${sessions.length === 1 ? 'session' : 'sessions'}`}
      />

      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: 4,
          paddingBottom: tabBarHeight + 24,
          gap: 14,
        }}>
        {/* Search Input */}
        <GlassCard padded={false}>
          <View className="flex-row items-center gap-2.5 px-3.5 h-12">
            <MaterialCommunityIcons name="magnify" size={20} color="#64748B" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search road or location..."
              placeholderTextColor="#94A3B8"
              className="flex-1 text-sm text-slate-900"
            />
            {searchQuery.length > 0 ? (
              <Pressable onPress={() => setSearchQuery('')}>
                <MaterialCommunityIcons
                  name="close-circle"
                  size={18}
                  color="#94A3B8"
                />
              </Pressable>
            ) : null}
          </View>
        </GlassCard>

        {/* Filter Pills */}
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row gap-2">
            {FILTERS.map((f) => {
              const active = activeFilter === f.key;
              return (
                <Pressable
                  key={f.key}
                  onPress={() => setActiveFilter(f.key)}
                  className={`rounded-full px-4 py-2 border ${
                    active
                      ? 'bg-sky-600 border-sky-500'
                      : 'bg-white/65 border-white/80'
                  }`}>
                  <Text
                    className={`text-xs font-semibold ${
                      active ? 'text-white' : 'text-slate-600'
                    }`}>
                    {f.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Pressable
            onPress={() => router.push('/counting/live')}
            className="flex-row items-center gap-1 rounded-full bg-sky-500/15 border border-sky-400/30 px-3 py-2">
            <MaterialCommunityIcons name="plus" size={16} color="#0284C7" />
            <Text className="text-xs font-bold text-sky-700">New</Text>
          </Pressable>
        </View>

        {/* List or Empty State */}
        {filteredSessions.length > 0 ? (
          <View className="gap-3">
            {filteredSessions.map((session) => (
              <SessionCard
                key={session.id}
                session={session}
                onPress={() => router.push(`/sessions/${session.id}`)}
              />
            ))}
          </View>
        ) : (
          <GlassCard>
            <View className="items-center py-6 gap-2.5">
              <MaterialCommunityIcons
                name="clipboard-text-outline"
                size={40}
                color="#94A3B8"
              />
              <Text className="text-base font-bold text-slate-900">
                {sessions.length === 0
                  ? 'No sessions yet'
                  : 'No matching sessions'}
              </Text>
              <Text className="text-center text-xs text-slate-500 px-4">
                {sessions.length === 0
                  ? 'Start a new live count or load sample data to see how history works.'
                  : 'Try clearing your search or switching the filter.'}
              </Text>
              {sessions.length === 0 ? (
                <Button
                  title="Load Sample Data"
                  variant="glass"
                  onPress={async () => {
                    await seedDemoData();
                    notifyDatabaseChanged();
                  }}
                  className="mt-2 px-6"
                />
              ) : (
                <Button
                  title="Reset Filter"
                  variant="subtle"
                  onPress={() => {
                    setSearchQuery('');
                    setActiveFilter('all');
                  }}
                  className="mt-2 px-6"
                />
              )}
            </View>
          </GlassCard>
        )}
      </ScrollView>
    </GlassBackground>
  );
}
