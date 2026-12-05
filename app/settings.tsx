import React, { useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  AppHeader,
  Button,
  ConfirmModal,
  GlassBackground,
  GlassCard,
} from '@/src/components';
import { clearAllDatabaseData, seedDemoData } from '@/src/database';
import { notifyDatabaseChanged, useSessions, useSettings } from '@/src/hooks';
import { backupAndShareDatabase } from '@/src/services';
import { CountingDirection } from '@/src/types';

export default function PreferencesScreen() {
  const { settings, updateSettings } = useSettings();
  const { sessions } = useSessions();
  const [clearVisible, setClearVisible] = useState(false);

  const handleBackup = async () => {
    try {
      const res = await backupAndShareDatabase();
      if (!res.shared) {
        Alert.alert('Backup Saved', `Saved backup to ${res.uri}`);
      }
    } catch (err) {
      Alert.alert('Backup Error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleLoadSample = async () => {
    try {
      const res = await seedDemoData();
      notifyDatabaseChanged();
      Alert.alert(
        'Sample Data Added',
        `Added ${res.sessionsAdded} sample sessions to your history.`
      );
    } catch (err) {
      Alert.alert('Error', String(err));
    }
  };

  return (
    <GlassBackground>
      <AppHeader
        title="Preferences"
        subtitle="Customize your counting setup"
        showBack
        showSettings={false}
      />

      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}>
        {/* Counting Preferences */}
        <GlassCard>
          <Text className="text-base font-bold text-slate-900 mb-3">
            Counting Defaults
          </Text>

          <Text className="text-xs font-semibold text-slate-500 mb-2">
            Default Traffic Direction
          </Text>
          <View className="flex-row gap-2 mb-4">
            {(
              [
                { key: 'inbound', label: 'Inbound' },
                { key: 'outbound', label: 'Outbound' },
                { key: 'bidirectional', label: 'Two-Way' },
              ] as { key: CountingDirection; label: string }[]
            ).map((dir) => {
              const active = settings.defaultDirection === dir.key;
              return (
                <Pressable
                  key={dir.key}
                  onPress={() => updateSettings({ defaultDirection: dir.key })}
                  className={`flex-1 items-center rounded-2xl py-2.5 border ${
                    active
                      ? 'bg-sky-600 border-sky-500'
                      : 'bg-white/60 border-white/80'
                  }`}>
                  <Text
                    className={`text-xs font-semibold ${
                      active ? 'text-white' : 'text-slate-700'
                    }`}>
                    {dir.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View className="gap-3">
            <ToggleRow
              icon="cellphone"
              title="Keep Screen Awake"
              subtitle="Prevent screen from sleeping while counting"
              value={settings.keepScreenAwake}
              onValueChange={(val) => updateSettings({ keepScreenAwake: val })}
            />
            <ToggleRow
              icon="battery-heart-outline"
              title="Battery Saver Dimming"
              subtitle="Dim brightness slightly during long counts"
              value={settings.lowPowerViewfinder}
              onValueChange={(val) =>
                updateSettings({ lowPowerViewfinder: val })
              }
            />
          </View>
        </GlassCard>

        {/* Data & Backup */}
        <GlassCard>
          <Text className="text-base font-bold text-slate-900">Your Data</Text>
          <Text className="text-xs text-slate-500 mt-0.5 mb-3">
            {sessions.length} saved {sessions.length === 1 ? 'session' : 'sessions'} on this device
          </Text>

          <View className="gap-2.5">
            <Button
              title="Export Backup File"
              onPress={handleBackup}
              leftIcon={
                <MaterialCommunityIcons
                  name="export-variant"
                  size={18}
                  color="#FFFFFF"
                />
              }
            />
            <Button
              title="Load Sample Data"
              variant="glass"
              onPress={handleLoadSample}
              leftIcon={
                <MaterialCommunityIcons
                  name="playlist-plus"
                  size={18}
                  color="#0F172A"
                />
              }
            />
            <Button
              title="Clear All Saved Data"
              variant="danger"
              onPress={() => setClearVisible(true)}
              leftIcon={
                <MaterialCommunityIcons
                  name="trash-can-outline"
                  size={18}
                  color="#DC2626"
                />
              }
            />
          </View>
        </GlassCard>

        {/* About */}
        <GlassCard>
          <View className="flex-row items-center justify-between">
            <View>
              <Text className="text-sm font-bold text-slate-900">
                Traffic Count
              </Text>
              <Text className="text-xs text-slate-500">Version 1.0</Text>
            </View>
            <MaterialCommunityIcons
              name="traffic-light"
              size={22}
              color="#0284C7"
            />
          </View>
        </GlassCard>
      </ScrollView>

      <ConfirmModal
        visible={clearVisible}
        title="Clear All Saved Data?"
        message="This will permanently delete all saved counting sessions from this device."
        confirmLabel="Clear All"
        destructive
        onConfirm={async () => {
          setClearVisible(false);
          await clearAllDatabaseData();
          notifyDatabaseChanged();
          Alert.alert('Cleared', 'All saved sessions have been removed.');
        }}
        onCancel={() => setClearVisible(false)}
      />
    </GlassBackground>
  );
}

function ToggleRow({
  icon,
  title,
  subtitle,
  value,
  onValueChange,
}: {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  title: string;
  subtitle: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
}) {
  return (
    <View className="flex-row items-center gap-3 rounded-2xl bg-white/60 border border-white/80 px-3 py-2.5">
      <MaterialCommunityIcons name={icon} size={20} color="#475569" />
      <View className="flex-1">
        <Text className="text-sm font-semibold text-slate-900">{title}</Text>
        <Text className="text-xs text-slate-500">{subtitle}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: '#CBD5E1', true: '#0284C7' }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}
