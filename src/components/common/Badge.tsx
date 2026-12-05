import React from 'react';
import { Text, View } from 'react-native';

export type BadgeVariant =
  | 'primary'
  | 'success'
  | 'warning'
  | 'error'
  | 'subtle'
  | 'car'
  | 'motorcycle'
  | 'bus'
  | 'truck';

interface BadgeProps {
  label: string;
  variant?: BadgeVariant;
  dotColor?: string;
}

const VARIANT_MAP: Record<BadgeVariant, { bg: string; text: string }> = {
  primary: { bg: 'bg-sky-500/15', text: 'text-sky-700' },
  success: { bg: 'bg-emerald-500/15', text: 'text-emerald-700' },
  warning: { bg: 'bg-amber-500/15', text: 'text-amber-700' },
  error: { bg: 'bg-red-500/15', text: 'text-red-700' },
  subtle: { bg: 'bg-slate-900/5', text: 'text-slate-600' },
  car: { bg: 'bg-emerald-500/15', text: 'text-emerald-700' },
  motorcycle: { bg: 'bg-amber-500/15', text: 'text-amber-700' },
  bus: { bg: 'bg-violet-500/15', text: 'text-violet-700' },
  truck: { bg: 'bg-red-500/15', text: 'text-red-700' },
};

export function Badge({ label, variant = 'subtle', dotColor }: BadgeProps) {
  const styles = VARIANT_MAP[variant];
  return (
    <View
      className={`flex-row items-center gap-1.5 self-start rounded-full px-2.5 py-1 ${styles.bg}`}>
      {dotColor ? (
        <View
          className="h-1.5 w-1.5 rounded-full"
          style={{ backgroundColor: dotColor }}
        />
      ) : null}
      <Text className={`text-xs font-semibold ${styles.text}`}>{label}</Text>
    </View>
  );
}
