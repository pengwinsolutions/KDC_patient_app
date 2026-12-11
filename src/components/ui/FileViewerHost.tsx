import React from 'react';
import { Image, Modal as NativeModal, Platform, Pressable, Share, Text, View } from 'react-native';
import { closeFileViewer, useFileViewer } from '../../flows/files';
import { Share2, X } from '../primitives/icons';
import { DEVICE } from './Screen';
import { ToastHost } from './ToastHost';

/** Live: the in-app viewer for an image the server sent (a scanned report, a document photo). */
export function FileViewerHost() {
  const file = useFileViewer((s) => s.file);
  if (!file) return null;
  return (
    <NativeModal visible animationType="fade" onRequestClose={closeFileViewer}>
      <View style={{ flex: 1, backgroundColor: '#0B1220', paddingTop: DEVICE.safeTop }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 12 }}>
          <Text numberOfLines={1} style={{ flex: 1, color: 'white', fontSize: 15, fontWeight: '600' }}>
            {file.name}
          </Text>
          {Platform.OS === 'ios' && (
            <Pressable accessibilityRole="button" accessibilityLabel="Share" hitSlop={10} onPress={() => void Share.share({ url: file.dataUri, title: file.name })}>
              <Share2 className="h-[20px] w-[20px] text-white" strokeWidth={2.2} />
            </Pressable>
          )}
          <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={closeFileViewer}>
            <X className="h-[22px] w-[22px] text-white" strokeWidth={2.2} />
          </Pressable>
        </View>
        <Image source={{ uri: file.dataUri }} resizeMode="contain" style={{ flex: 1 }} accessibilityLabel={file.name} />
      </View>
      <ToastHost />
    </NativeModal>
  );
}
