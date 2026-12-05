import React from 'react';
import { Platform, View, ViewProps } from 'react-native';
import { BlurView } from 'expo-blur';

interface GlassCardProps extends ViewProps {
  children: React.ReactNode;
  intensity?: number;
  padded?: boolean;
}

/**
 * Light frosted-glass card built with expo-blur + NativeWind.
 */
export function GlassCard({
  children,
  intensity = 55,
  padded = true,
  className = '',
  style,
  ...rest
}: GlassCardProps) {
  return (
    <View
      className={`overflow-hidden rounded-3xl border border-white/80 bg-white/65 shadow-sm shadow-sky-900/5 ${className}`}
      style={style}
      {...rest}>
      {Platform.OS !== 'web' ? (
        <BlurView
          intensity={intensity}
          tint="light"
          blurMethod="dimezisBlurViewSdk31Plus"
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
        />
      ) : null}
      <View className={padded ? 'p-4' : ''}>{children}</View>
    </View>
  );
}
