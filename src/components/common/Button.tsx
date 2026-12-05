import React from 'react';
import { Pressable, Text, View, ViewStyle } from 'react-native';

export type ButtonVariant = 'primary' | 'glass' | 'danger' | 'subtle';

interface ButtonProps {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  disabled?: boolean;
  className?: string;
  style?: ViewStyle;
}

const VARIANT_CLASSES: Record<ButtonVariant, { container: string; text: string }> = {
  primary: {
    container: 'bg-sky-600 border border-sky-500 shadow-sm shadow-sky-600/25',
    text: 'text-white',
  },
  glass: {
    container: 'bg-white/75 border border-white/90',
    text: 'text-slate-900',
  },
  subtle: {
    container: 'bg-slate-900/5 border border-slate-900/10',
    text: 'text-slate-800',
  },
  danger: {
    container: 'bg-red-500/10 border border-red-500/25',
    text: 'text-red-600',
  },
};

export function Button({
  title,
  onPress,
  variant = 'primary',
  leftIcon,
  rightIcon,
  disabled = false,
  className = '',
  style,
}: ButtonProps) {
  const styles = VARIANT_CLASSES[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={style}
      className={`h-12 flex-row items-center justify-center gap-2 rounded-2xl px-4 active:opacity-80 ${styles.container} ${disabled ? 'opacity-50' : ''} ${className}`}>
      {leftIcon ? <View>{leftIcon}</View> : null}
      <Text className={`text-sm font-semibold ${styles.text}`}>{title}</Text>
      {rightIcon ? <View>{rightIcon}</View> : null}
    </Pressable>
  );
}
