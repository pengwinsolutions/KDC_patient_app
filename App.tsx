import './global.css';
import React from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClientProvider } from '@tanstack/react-query';
import { RootNavigator } from './src/navigation/RootNavigator';
import { ToastHost } from './src/components/ui/ToastHost';
import { PushBannerHost } from './src/components/ui/PushBanner';
import { DeviceFrame } from './src/components/ui/DeviceFrame';
import { ErrorBoundary } from './src/components/ui/ErrorBoundary';
import { FileViewerHost } from './src/components/ui/FileViewerHost';
import { AppGate } from './src/components/ui/AppGate';
import { ConnectivityHost } from './src/components/ui/Offline';

import { queryClient } from './src/store/queryClient';

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <DeviceFrame>
            <ErrorBoundary>
              <AppGate>
                <RootNavigator />
              </AppGate>
            </ErrorBoundary>
            <ConnectivityHost />
            <ToastHost />
            <PushBannerHost />
            <FileViewerHost />
          </DeviceFrame>
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
