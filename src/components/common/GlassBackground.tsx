import React from 'react';
import { StyleSheet, View, ViewProps } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

interface GlassBackgroundProps extends ViewProps {
  children: React.ReactNode;
}

/**
 * Soft light-mode ambient gradient backdrop with subtle sky/mint orbs
 * so frosted glass cards have depth and translucency.
 */
export function GlassBackground({
  children,
  className = '',
  ...rest
}: GlassBackgroundProps) {
  return (
    <View className={`flex-1 bg-[#F2F7FF] ${className}`} {...rest}>
      <LinearGradient
        colors={['#E0F2FE', '#F4F7FB', '#EEF2FF']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {/* Subtle ambient glow orbs */}
      <View
        pointerEvents="none"
        className="absolute -top-20 -right-16 h-72 w-72 rounded-full bg-sky-300/30"
      />
      <View
        pointerEvents="none"
        className="absolute top-1/3 -left-24 h-64 w-64 rounded-full bg-emerald-200/25"
      />
      <View
        pointerEvents="none"
        className="absolute -bottom-16 right-10 h-60 w-60 rounded-full bg-indigo-200/25"
      />
      {children}
    </View>
  );
}
