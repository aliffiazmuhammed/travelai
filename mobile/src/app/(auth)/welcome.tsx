import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Pressable, Share, StyleSheet, View } from 'react-native';

import { fetchExplore, type GalleryTripSummary } from '@/api/explore';
import { tripCoverUrl } from '@/lib/tripCover';
import { radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import { AppText, Avatar, Button, Card, Screen, Skeleton } from '@/ui';

export default function WelcomeScreen() {
  const { palette } = useTheme();
  const router = useRouter();

  const liveTripsQuery = useQuery({
    queryKey: ['welcome-live-trips'],
    queryFn: () => fetchExplore({ when: 'live', limit: 4 }),
    staleTime: 5 * 60 * 1000,
  });

  const liveTrips = liveTripsQuery.data?.trips ?? [];
  const heroTrip = liveTrips[0];

  const handleShare = async () => {
    try {
      await Share.share({
        message: 'Join a journey on waytowalk: real travellers, real plans.',
        url: 'https://waytowalk.com',
      });
    } catch {
      // share dismissed
    }
  };

  return (
    <Screen scroll edges={['top', 'bottom']} contentContainerStyle={styles.content}>
      {/* Top Header Bar */}
      <View style={styles.topRow}>
        <AppText variant="wordmark" tone="primary" style={styles.brand}>
          waytowalk
        </AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Sign in"
          onPress={() => router.push('/sign-in')}
          style={({ pressed }) => [
            styles.signInPill,
            { backgroundColor: palette.card, borderColor: palette.border },
            pressed && { opacity: 0.8 },
          ]}
        >
          <AppText variant="label" tone="primary">
            Sign in
          </AppText>
        </Pressable>
      </View>

      {/* Hero Headline */}
      <View style={styles.headlineGroup}>
        <AppText variant="display" style={styles.headline}>
          Find a journey.{'\n'}Walk it your way.
        </AppText>
        <View style={[styles.headlineRule, { backgroundColor: palette.border }]} />
        <AppText variant="body" tone="muted" style={styles.subtitle}>
          Join a live trip, shape a group, or keep the plan yours.
        </AppText>
      </View>

      {/* Featured Hero Card */}
      <View style={styles.heroCardContainer}>
        <View style={[styles.heroCard, { backgroundColor: palette.muted }]}>
          <Image
            source={{
              uri: heroTrip
                ? tripCoverUrl(heroTrip.destination || heroTrip.title, 900)
                : 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=900&q=80',
            }}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            transition={300}
          />
          <LinearGradient
            colors={['rgba(12,26,21,0)', 'rgba(12,26,21,0.55)']}
            style={StyleSheet.absoluteFill}
          />

          {/* Floating actions inside card */}
          <View style={styles.heroActions}>
            <Button
              label="Start exploring"
              size="md"
              variant="accent"
              onPress={() => router.push('/sign-in')}
              style={styles.exploreBtn}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Share"
              onPress={handleShare}
              style={({ pressed }) => [
                styles.shareCircle,
                { backgroundColor: palette.card },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Ionicons name="arrow-redo-outline" size={20} color={palette.foreground} />
            </Pressable>
          </View>
        </View>
      </View>

      {/* Live This Month Section */}
      <View style={styles.liveSection}>
        <View style={styles.sectionHeader}>
          <View style={[styles.liveDot, { backgroundColor: palette.accent }]} />
          <AppText variant="caption" tone="muted" style={styles.sectionTag}>
            LIVE THIS MONTH
          </AppText>
        </View>

        {liveTripsQuery.isPending ? (
          <View style={styles.list}>
            <Skeleton height={100} radius={radius.xl} />
            <Skeleton height={100} radius={radius.xl} />
          </View>
        ) : (
          <View style={styles.list}>
            {liveTrips.map((trip: GalleryTripSummary) => {
              const locationText = (trip.destination || trip.tags.join(', ') || 'Global').toUpperCase();
              return (
                <Pressable
                  key={trip._id}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${trip.title}`}
                  onPress={() => router.push({ pathname: '/sign-in', params: { next: `/trip/${trip._id}` } })}
                  style={({ pressed }) => [
                    styles.tripRowCard,
                    { backgroundColor: palette.card, borderColor: palette.border },
                    pressed && { opacity: 0.88 },
                  ]}
                >
                  <View style={[styles.tripThumb, { backgroundColor: palette.muted }]}>
                    <Image
                      source={{ uri: tripCoverUrl(trip.destination || trip.title, 400) }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                      transition={200}
                    />
                  </View>
                  <View style={styles.tripBody}>
                    <AppText variant="caption" tone="muted" numberOfLines={1} style={styles.tripLocation}>
                      {locationText}
                    </AppText>
                    <AppText variant="heading" numberOfLines={2} style={styles.tripTitle}>
                      {trip.title}
                    </AppText>
                    <View style={styles.tripMeta}>
                      <AppText variant="caption" tone="muted">
                        {trip.dates?.label || `${trip.durationDays} days`}
                      </AppText>
                      {trip.publisher?.avatarUrl || trip.publisher?.name ? (
                        <Avatar
                          size={18}
                          name={trip.publisher.name || trip.publisher.handle}
                          uri={trip.publisher.avatarUrl}
                        />
                      ) : null}
                    </View>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      {/* Onboarding Bottom CTA */}
      <View style={styles.bottomBar}>
        <Button
          label="Create an account"
          size="lg"
          variant="primary"
          onPress={() => router.push('/sign-up')}
          style={styles.fullBtn}
        />
        <View style={styles.footerPrompt}>
          <AppText tone="muted">Already have an account? </AppText>
          <Pressable onPress={() => router.push('/sign-in')} hitSlop={8}>
            <AppText tone="primary" variant="label">
              Sign in
            </AppText>
          </Pressable>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.xxxl,
    gap: space.xl,
    maxWidth: 520,
    alignSelf: 'center',
    width: '100%',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: space.xs,
  },
  brand: {
    fontSize: 22,
  },
  signInPill: {
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  headlineGroup: {
    gap: space.sm,
    marginTop: space.xs,
  },
  headline: {
    fontSize: 36,
    lineHeight: 42,
  },
  headlineRule: {
    height: 1,
    width: '100%',
    marginVertical: space.xs,
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
  },
  heroCardContainer: {
    width: '100%',
  },
  heroCard: {
    width: '100%',
    height: 380,
    borderRadius: radius.xxl,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'flex-end',
    padding: space.lg,
  },
  heroActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  exploreBtn: {
    borderRadius: radius.pill,
    paddingHorizontal: space.xl,
  },
  shareCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  liveSection: {
    gap: space.md,
    marginTop: space.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  sectionTag: {
    fontSize: 12,
    letterSpacing: 1,
    fontWeight: '600',
  },
  list: {
    gap: space.md,
  },
  tripRowCard: {
    flexDirection: 'row',
    borderRadius: radius.xl,
    overflow: 'hidden',
    borderWidth: 1,
    height: 112,
  },
  tripThumb: {
    width: 112,
    height: '100%',
    position: 'relative',
  },
  tripBody: {
    flex: 1,
    padding: space.sm,
    justifyContent: 'space-between',
  },
  tripLocation: {
    fontSize: 10,
    letterSpacing: 0.8,
  },
  tripTitle: {
    fontSize: 15,
    lineHeight: 20,
  },
  tripMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bottomBar: {
    marginTop: space.md,
    gap: space.md,
    alignItems: 'center',
  },
  fullBtn: {
    width: '100%',
  },
  footerPrompt: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
});
