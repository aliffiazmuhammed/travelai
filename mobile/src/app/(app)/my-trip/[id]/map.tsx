import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Dimensions,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { ApiError } from '@/api/client';
import { fetchMyTrip } from '@/api/trips';
import { toGalleryDays, tripDestination, tripTitle } from '@/lib/personalTrip';
import { tripCoverUrl } from '@/lib/tripCover';
import { radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import { AppText, Button, Card, EmptyState, Screen, Skeleton } from '@/ui';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function TripMapScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams();
  const rawId = params.id;
  const tripId = Array.isArray(rawId) ? rawId[0] : rawId;

  const tripQuery = useQuery({
    queryKey: ['my-trip', tripId],
    queryFn: () => (tripId ? fetchMyTrip(tripId) : Promise.reject(new Error('No trip requested.'))),
    enabled: Boolean(tripId),
    retry: 1,
  });

  const trip = tripQuery.data;
  const days = useMemo(() => toGalleryDays(trip?.tripDetails?.day_by_day_itinerary), [trip]);
  const [selectedDayIndex, setSelectedDayIndex] = useState(0);
  const [selectedStopIndex, setSelectedStopIndex] = useState(0);

  const currentDay = days[selectedDayIndex];
  const stops = currentDay?.activities ?? [];
  const activeStop = stops[selectedStopIndex] ?? stops[0];

  const destination = trip ? tripDestination(trip) : 'Trip';
  const title = trip ? tripTitle(trip) : 'Trail Map';

  const handleOpenDirections = () => {
    if (!activeStop) return;
    const query = activeStop.location || `${activeStop.name}, ${destination}`;
    const url = Platform.select({
      ios: `maps:0,0?q=${encodeURIComponent(query)}`,
      android: `geo:0,0?q=${encodeURIComponent(query)}`,
      default: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`,
    });
    void Linking.openURL(url);
  };

  const handleNextStop = () => {
    if (stops.length === 0) return;
    setSelectedStopIndex((prev) => (prev + 1) % stops.length);
  };

  const handleDaySelect = (index: number) => {
    setSelectedDayIndex(index);
    setSelectedStopIndex(0);
  };

  if (tripQuery.isPending) {
    return (
      <Screen scroll edges={['top', 'bottom']} contentContainerStyle={styles.loadingContainer}>
        <Skeleton width={180} height={28} />
        <Skeleton width="100%" height={480} radius={radius.xxl} />
      </Screen>
    );
  }

  if (!trip || tripQuery.isError) {
    return (
      <Screen scroll edges={['top', 'bottom']} contentContainerStyle={styles.container}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Ionicons name="chevron-back" size={20} color={palette.foreground} />
          </Pressable>
          <AppText variant="title">Map</AppText>
        </View>
        <EmptyState
          icon="map-outline"
          title="Trail map unavailable"
          body="We could not load the trail map for this itinerary."
        />
      </Screen>
    );
  }

  // Pre-calculated aesthetic waypoint coordinates for the watercolor canvas
  const WAYPOINTS = [
    { top: '65%', left: '16%' },
    { top: '38%', left: '50%' },
    { top: '22%', left: '80%' },
    { top: '55%', left: '75%' },
    { top: '78%', left: '42%' },
  ];

  return (
    <View style={[styles.root, { backgroundColor: '#e9e3d3' }]}>
      {/* Top Floating Controls */}
      <View style={styles.topOverlay}>
        <View style={styles.headerRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => router.back()}
            style={[styles.circleBtn, { backgroundColor: palette.card }]}
          >
            <Ionicons name="chevron-back" size={20} color={palette.foreground} />
          </Pressable>

          <View style={styles.headerTitleWrap}>
            <AppText variant="wordmark" tone="primary" numberOfLines={1} style={styles.headerWordmark}>
              {destination}
            </AppText>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Search"
            onPress={handleOpenDirections}
            style={[styles.circleBtn, { backgroundColor: palette.card }]}
          >
            <Ionicons name="navigate-outline" size={18} color={palette.foreground} />
          </Pressable>
        </View>

        {/* Day Pills Scroller */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.dayScroll}
          contentContainerStyle={styles.dayScrollContent}
        >
          {days.map((day, index) => {
            const active = index === selectedDayIndex;
            return (
              <Pressable
                key={`map-day-${day.day}-${index}`}
                onPress={() => handleDaySelect(index)}
                style={[
                  styles.dayPill,
                  {
                    backgroundColor: active ? '#1a3e35' : palette.card,
                    borderColor: active ? '#eb6646' : palette.border,
                  },
                ]}
              >
                <AppText
                  variant="label"
                  style={{ color: active ? '#ffffff' : palette.foreground, fontWeight: active ? '700' : '500' }}
                >
                  Day {day.day}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Stylized Topographical Map Canvas */}
      <View style={styles.canvasContainer}>
        {/* Soft topography contours & river styling */}
        <View style={styles.terrainBackground}>
          <View style={[styles.riverPath, { borderColor: '#79a2b5' }]} />
          <View style={[styles.contourOne, { borderColor: 'rgba(180, 160, 130, 0.25)' }]} />
          <View style={[styles.contourTwo, { borderColor: 'rgba(160, 185, 150, 0.22)' }]} />
          <View style={styles.scenicTrailLine} />
        </View>

        {/* Numbered Waypoint Markers */}
        {stops.slice(0, 5).map((stop, index) => {
          const point = WAYPOINTS[index] || { top: '50%', left: '50%' };
          const isSelected = index === selectedStopIndex;

          return (
            <View
              key={`stop-marker-${index}`}
              style={[styles.markerAnchor, { top: point.top as any, left: point.left as any }]}
            >
              {isSelected ? <View style={styles.markerHalo} /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Stop ${index + 1}: ${stop.name}`}
                onPress={() => setSelectedStopIndex(index)}
                style={[
                  styles.markerCircle,
                  {
                    backgroundColor: isSelected ? '#eb6646' : '#1a3e35',
                    borderColor: '#ffffff',
                  },
                ]}
              >
                <AppText variant="label" style={styles.markerNumber}>
                  {index + 1}
                </AppText>
              </Pressable>
              <View style={[styles.markerLabelCard, { backgroundColor: palette.card }]}>
                <AppText variant="caption" numberOfLines={1} style={styles.markerLabelText}>
                  {stop.name}
                </AppText>
              </View>
            </View>
          );
        })}

        {/* Recenter Button */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Center on active stop"
          onPress={() => setSelectedStopIndex(0)}
          style={[styles.recenterBtn, { backgroundColor: palette.card }]}
        >
          <Ionicons name="locate-outline" size={22} color="#1a3e35" />
        </Pressable>
      </View>

      {/* Active Stop Bottom Sheet */}
      {activeStop ? (
        <View style={styles.bottomSheetWrap}>
          <Card style={[styles.stopCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
            {/* Top pill badge */}
            <View style={styles.stopCardHeader}>
              <View style={[styles.badgePill, { backgroundColor: '#f2ece0' }]}>
                <AppText variant="caption" tone="primary" style={styles.badgeText}>
                  {stops.length} {stops.length === 1 ? 'stop' : 'stops'} · Day {currentDay?.day || 1}
                </AppText>
              </View>
            </View>

            {/* Stop info row */}
            <View style={styles.stopBodyRow}>
              <View style={[styles.stopThumb, { backgroundColor: palette.muted }]}>
                <Image
                  source={{ uri: tripCoverUrl(`${activeStop.name} ${destination}`, 320) }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  transition={200}
                />
              </View>
              <View style={styles.stopDetails}>
                <AppText variant="heading" numberOfLines={1} style={styles.stopTitle}>
                  {activeStop.name}
                </AppText>
                <AppText variant="caption" tone="muted" numberOfLines={1} style={styles.stopMeta}>
                  Stop {selectedStopIndex + 1} · {activeStop.time || 'Morning'} ·{' '}
                  {activeStop.location || destination}
                </AppText>
                <AppText variant="caption" tone="muted" numberOfLines={2} style={styles.stopDesc}>
                  {activeStop.description || 'Scenic highlight and curated stop along the trail.'}
                </AppText>
              </View>
            </View>

            {/* Actions: Directions and Next stop */}
            <View style={styles.stopActionsRow}>
              <Button
                label="Directions"
                variant="secondary"
                size="md"
                icon={<Ionicons name="navigate-outline" size={16} color={palette.foreground} />}
                onPress={handleOpenDirections}
                style={styles.actionBtn}
              />
              <Button
                label={selectedStopIndex < stops.length - 1 ? 'Next stop' : 'First stop'}
                variant="accent"
                size="md"
                icon={<Ionicons name="arrow-forward" size={16} color="#ffffff" />}
                onPress={handleNextStop}
                style={styles.actionBtn}
              />
            </View>
          </Card>
        </View>
      ) : (
        <View style={styles.bottomSheetWrap}>
          <Card style={[styles.stopCard, { backgroundColor: palette.card }]}>
            <AppText variant="body" tone="muted" style={styles.emptyStopsText}>
              No stops plotted for Day {currentDay?.day || 1}.
            </AppText>
          </Card>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  container: {
    padding: space.lg,
    gap: space.lg,
  },
  loadingContainer: {
    padding: space.lg,
    gap: space.lg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topOverlay: {
    position: 'absolute',
    top: 50,
    left: 0,
    right: 0,
    zIndex: 10,
    paddingHorizontal: space.lg,
    gap: space.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitleWrap: {
    flex: 1,
    alignItems: 'center',
  },
  headerWordmark: {
    fontSize: 20,
  },
  circleBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  dayScroll: {
    marginTop: space.xs,
  },
  dayScrollContent: {
    gap: space.sm,
    paddingRight: space.lg,
  },
  dayPill: {
    paddingHorizontal: space.md,
    paddingVertical: 7,
    borderRadius: radius.pill,
    borderWidth: 1.5,
  },
  canvasContainer: {
    flex: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  terrainBackground: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#ebe3d1',
  },
  riverPath: {
    position: 'absolute',
    top: -40,
    right: 40,
    width: 90,
    height: '110%',
    borderLeftWidth: 16,
    borderRadius: 80,
    transform: [{ rotate: '18deg' }],
  },
  contourOne: {
    position: 'absolute',
    top: 120,
    left: -60,
    width: 340,
    height: 280,
    borderWidth: 2,
    borderRadius: 140,
  },
  contourTwo: {
    position: 'absolute',
    bottom: 80,
    right: -40,
    width: 300,
    height: 300,
    borderWidth: 2,
    borderRadius: 150,
  },
  scenicTrailLine: {
    position: 'absolute',
    top: '32%',
    left: '20%',
    width: '65%',
    height: 180,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderColor: '#eb6646',
    borderTopRightRadius: 100,
    transform: [{ rotate: '-12deg' }],
  },
  markerAnchor: {
    position: 'absolute',
    alignItems: 'center',
    transform: [{ translateX: -20 }, { translateY: -20 }],
    zIndex: 5,
  },
  markerHalo: {
    position: 'absolute',
    top: -6,
    left: -6,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(235, 102, 70, 0.3)',
  },
  markerCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  markerNumber: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 14,
  },
  markerLabelCard: {
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.sm,
    maxWidth: 120,
    elevation: 2,
  },
  markerLabelText: {
    fontSize: 10,
    fontWeight: '600',
  },
  recenterBtn: {
    position: 'absolute',
    right: 20,
    top: '52%',
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowOpacity: 0.18,
    shadowRadius: 6,
  },
  bottomSheetWrap: {
    position: 'absolute',
    bottom: 30,
    left: space.md,
    right: space.md,
    zIndex: 10,
  },
  stopCard: {
    borderRadius: radius.xxl,
    padding: space.md,
    gap: space.sm,
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 6,
  },
  stopCardHeader: {
    alignItems: 'center',
  },
  badgePill: {
    paddingHorizontal: space.md,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  stopBodyRow: {
    flexDirection: 'row',
    gap: space.md,
    alignItems: 'center',
  },
  stopThumb: {
    width: 80,
    height: 80,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  stopDetails: {
    flex: 1,
    gap: 3,
  },
  stopTitle: {
    fontSize: 16,
  },
  stopMeta: {
    fontSize: 12,
  },
  stopDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  stopActionsRow: {
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.xs,
  },
  actionBtn: {
    flex: 1,
  },
  emptyStopsText: {
    textAlign: 'center',
    padding: space.lg,
  },
});
