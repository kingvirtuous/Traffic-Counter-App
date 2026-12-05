import React from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { Button } from './Button';

interface ConfirmModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmModal({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}>
      <Pressable
        onPress={onCancel}
        className="flex-1 items-center justify-center bg-slate-900/35 px-6">
        <Pressable
          onPress={(e) => e.stopPropagation()}
          className="w-full max-w-sm overflow-hidden rounded-3xl border border-white/80 bg-white/90 shadow-xl">
          <BlurView
            intensity={70}
            tint="light"
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          />
          <View className="p-6 gap-3">
            <Text className="text-lg font-bold text-slate-900">{title}</Text>
            <Text className="text-sm leading-5 text-slate-600">{message}</Text>
            <View className="mt-3 flex-row gap-3">
              <Button
                title={cancelLabel}
                variant="subtle"
                onPress={onCancel}
                className="flex-1"
              />
              <Button
                title={confirmLabel}
                variant={destructive ? 'danger' : 'primary'}
                onPress={onConfirm}
                className="flex-1"
              />
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
