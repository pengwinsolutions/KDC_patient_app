import React from 'react';
import { Animated, PanResponder, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';

/**
 * The small video tile over a call ("You", or the other person after a swap), with properly
 * rounded corners on Android too.
 *
 * Android draws call video on its own surface, which ignores borderRadius and overflow:hidden,
 * so a rounded tile shows the video's square corners poking past its border. Instead of
 * clipping, the video sits slightly inset and an opaque rounded frame on top trims it: the
 * frame's inner opening is rounded, and the inset keeps the video's square corners inside the
 * frame's outer curve (inset ≥ radius × (1 − 1/√2), about 0.29 × radius), so nothing pokes out.
 * Same look on iOS.
 *
 * With `bounds` the tile can be moved like in Meet or WhatsApp: drag it anywhere and it snaps to
 * the nearest corner (kept clear of the header above and the call controls below); a tap calls
 * `onPress` (the call screens swap it with the big video).
 */
const RADIUS = 16;
const INSET = 5; // ≥ 16 × 0.293 = 4.7
const FRAME = 5; // ≥ INSET, so the frame covers the video's edges and corners
const FRAME_COLOR = '#0B1424';
const MARGIN = 16;
/** Further than this and it's a drag, not a tap. */
const TAP_SLOP = 8;

export type Corner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export function SelfViewFrame({
  width,
  height,
  style,
  label = 'You',
  bounds,
  onPress,
  accessibilityLabel,
  below,
  belowHeight = 0,
  children,
}: {
  width: number;
  height: number;
  style?: StyleProp<ViewStyle>;
  label?: string;
  /** Movable between these limits (distance kept from the top and bottom of the screen). */
  bounds?: { top: number; bottom: number };
  /** A tap on the tile (not a drag). */
  onPress?: () => void;
  accessibilityLabel?: string;
  /** Shown under the tile and moved with it (e.g. a switch-camera button). */
  below?: React.ReactNode;
  belowHeight?: number;
  /** The video (or a placeholder), laid out to fill the inner area. */
  children: (size: { width: number; height: number }) => React.ReactNode;
}) {
  const inner = { width: width - INSET * 2, height: height - INSET * 2 };
  const tile = (
    <>
      <View style={[styles.inner, inner]}>{children(inner)}</View>
      <View pointerEvents="none" style={styles.frame} />
      <View pointerEvents="none" style={styles.hairline} />
      <View pointerEvents="none" style={styles.labelWrap}>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
      </View>
    </>
  );
  if (!bounds) {
    return (
      <View pointerEvents="box-none" style={[{ position: 'absolute', width, height }, style]}>
        {tile}
      </View>
    );
  }
  return (
    <MovableTile width={width} height={height} bounds={bounds} onPress={onPress} accessibilityLabel={accessibilityLabel} below={below} belowHeight={belowHeight}>
      {tile}
    </MovableTile>
  );
}

function MovableTile({
  width,
  height,
  bounds,
  onPress,
  accessibilityLabel,
  below,
  belowHeight,
  children,
}: {
  width: number;
  height: number;
  bounds: { top: number; bottom: number };
  onPress?: () => void;
  accessibilityLabel?: string;
  below?: React.ReactNode;
  belowHeight: number;
  children: React.ReactNode;
}) {
  const screen = useWindowDimensions();
  const [corner, setCorner] = React.useState<Corner>('top-right');
  const total = height + belowHeight;
  const spotOf = React.useCallback(
    (c: Corner) => ({
      x: c.endsWith('left') ? MARGIN : screen.width - width - MARGIN,
      y: c.startsWith('top') ? bounds.top : Math.max(bounds.top, screen.height - bounds.bottom - total),
    }),
    [screen.width, screen.height, width, total, bounds.top, bounds.bottom],
  );
  const pos = React.useRef(new Animated.ValueXY(spotOf('top-right'))).current;
  // Rotation, a new window size or new limits: stay in the same corner.
  React.useEffect(() => {
    pos.setValue(spotOf(corner));
  }, [spotOf, corner, pos]);

  const latest = React.useRef({ corner, spotOf, onPress });
  latest.current = { corner, spotOf, onPress };

  const responder = React.useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) + Math.abs(g.dy) > 2,
        onPanResponderGrant: () => {
          pos.extractOffset();
        },
        onPanResponderMove: Animated.event([null, { dx: pos.x, dy: pos.y }], { useNativeDriver: false }),
        onPanResponderRelease: (_, g) => {
          pos.flattenOffset();
          const { spotOf: at, corner: was } = latest.current;
          if (Math.abs(g.dx) < TAP_SLOP && Math.abs(g.dy) < TAP_SLOP) {
            Animated.spring(pos, { toValue: at(was), useNativeDriver: false, bounciness: 0 }).start();
            latest.current.onPress?.();
            return;
          }
          // Snap to the corner nearest to where it was let go (a fling counts towards its direction).
          const start = at(was);
          const x = start.x + g.dx + g.vx * 120;
          const y = start.y + g.dy + g.vy * 120;
          const left = x + width / 2 < screen.width / 2;
          const top = y + total / 2 < screen.height / 2;
          const next: Corner = `${top ? 'top' : 'bottom'}-${left ? 'left' : 'right'}`;
          setCorner(next);
          Animated.spring(pos, { toValue: at(next), useNativeDriver: false, friction: 7, tension: 60 }).start();
        },
        onPanResponderTerminate: () => {
          pos.flattenOffset();
          Animated.spring(pos, { toValue: latest.current.spotOf(latest.current.corner), useNativeDriver: false }).start();
        },
      }),
    [pos, width, total, screen.width, screen.height],
  );

  return (
    <Animated.View
      style={{ position: 'absolute', left: 0, top: 0, width, height: total, transform: pos.getTranslateTransform() }}
      pointerEvents="box-none"
    >
      <View
        {...responder.panHandlers}
        accessible
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint="Tap to switch videos. Drag to move."
        style={{ width, height }}
      >
        {children}
      </View>
      {below ? (
        <View pointerEvents="box-none" style={{ alignItems: 'center', marginTop: 8 }}>
          {below}
        </View>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  inner: { position: 'absolute', left: INSET, top: INSET, backgroundColor: '#1E293B', overflow: 'hidden' },
  frame: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: RADIUS, borderWidth: FRAME, borderColor: FRAME_COLOR },
  hairline: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: RADIUS, borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)' },
  labelWrap: {
    position: 'absolute',
    left: FRAME + 5,
    bottom: FRAME + 5,
    right: FRAME + 5,
    alignSelf: 'flex-start',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: 'rgba(11,20,36,0.6)',
  },
  label: { color: '#FFFFFF', fontSize: 10, fontWeight: '600' },
});
