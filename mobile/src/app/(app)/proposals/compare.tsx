import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import {
  Dimensions,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import { fetchMyProposals, type ProposalSummary } from '@/api/proposals';
import { formatDay } from '@/lib/enquiries';
import { formatMoney } from '@/lib/expenses';
import { proposalState } from '@/lib/proposals';
import { radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import { AppText, Button, Card, EmptyState, Screen, Skeleton } from '@/ui';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_WIDTH = Math.min(SCREEN_WIDTH * 0.82, 340);

function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export default function ProposalsCompareScreen() {
  const { palette } = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ enquiryId?: string }>();
  const enquiryId = params.enquiryId;

  const proposalsQuery = useQuery({
    queryKey: ['proposals'],
    queryFn: fetchMyProposals,
  });

  const allProposals = proposalsQuery.data ?? [];
  const proposals = useMemo(() => {
    if (!enquiryId) return allProposals;
    return allProposals.filter((p) => p.enquiryId === enquiryId);
  }, [allProposals, enquiryId]);

  if (proposalsQuery.isPending) {
    return (
      <Screen scroll edges={['top', 'bottom']} contentContainerStyle={styles.content}>
        <View style={styles.topRow}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Ionicons name="chevron-back" size={20} color={palette.foreground} />
          </Pressable>
          <AppText variant="title">Compare proposals</AppText>
        </View>
        <Skeleton height={320} radius={radius.xl} />
      </Screen>
    );
  }

  if (proposals.length < 2) {
    return (
      <Screen scroll edges={['top', 'bottom']} contentContainerStyle={styles.content}>
        <View style={styles.topRow}>
          <Pressable onPress={() => router.back()} style={styles.backButton}>
            <Ionicons name="chevron-back" size={20} color={palette.foreground} />
          </Pressable>
          <AppText variant="title">Compare proposals</AppText>
        </View>
        <EmptyState
          icon="git-compare-outline"
          title="Need at least two proposals"
          body="Comparison requires multiple proposals from travel agencies to display side-by-side."
        />
        <Button label="Back to proposals" onPress={() => router.back()} />
      </Screen>
    );
  }

  return (
    <Screen scroll edges={['top', 'bottom']} contentContainerStyle={styles.content}>
      {/* Top Header */}
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={[styles.backButton, { backgroundColor: palette.muted }]}
        >
          <Ionicons name="chevron-back" size={20} color={palette.foreground} />
        </Pressable>
        <View style={styles.titleWrap}>
          <AppText variant="title">Compare proposals</AppText>
          <AppText variant="caption" tone="muted">
            {proposals.length} options side-by-side
          </AppText>
        </View>
      </View>

      {/* Horizontal Carousel of Proposal Comparison Cards */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={CARD_WIDTH + space.md}
        decelerationRate="fast"
        contentContainerStyle={styles.carouselContainer}
      >
        {proposals.map((proposal, index) => {
          const quote = proposal.quote;
          const agency = proposal.agency;
          const state = proposalState(proposal);
          const perPersonPrice = quote?.perPerson
            ? formatMoney(quote.perPerson, quote.currency)
            : null;
          const totalPrice = quote?.total
            ? formatMoney(quote.total, quote.currency)
            : 'Quote on request';

          return (
            <Card
              key={proposal.id || `prop-${index}`}
              style={[
                styles.compareCard,
                {
                  width: CARD_WIDTH,
                  backgroundColor: palette.card,
                  borderColor: state === 'accepted' ? palette.primary : palette.border,
                },
              ]}
            >
              {/* Agency Header */}
              <View style={styles.agencyHeader}>
                <View style={[styles.agencyAvatar, { backgroundColor: palette.secondary }]}>
                  <AppText variant="heading" style={{ color: palette.secondaryForeground }}>
                    {initials(agency.name)}
                  </AppText>
                </View>
                <View style={styles.agencyText}>
                  <AppText variant="heading" numberOfLines={1}>
                    {agency.name}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {state === 'accepted'
                      ? 'Accepted'
                      : state === 'declined'
                        ? 'Declined'
                        : 'Awaiting your answer'}
                  </AppText>
                </View>
              </View>

              {/* Price Section */}
              <View style={[styles.priceBox, { backgroundColor: palette.muted }]}>
                <AppText variant="caption" tone="muted">
                  TOTAL QUOTE
                </AppText>
                <AppText variant="display" style={styles.priceText}>
                  {totalPrice}
                </AppText>
                {perPersonPrice ? (
                  <AppText variant="caption" tone="primary">
                    {perPersonPrice} per traveller
                  </AppText>
                ) : null}
              </View>

              {/* Features Comparison Breakdown */}
              <View style={styles.featuresList}>
                <View style={styles.featureRow}>
                  <Ionicons name="time-outline" size={16} color={palette.primary} />
                  <AppText variant="bodyStrong">Valid until:</AppText>
                  <AppText variant="caption" tone="muted" style={styles.featureValue}>
                    {quote?.validUntil ? formatDay(quote.validUntil) : 'Flexible'}
                  </AppText>
                </View>

                {proposal.trip?.title ? (
                  <View style={styles.featureRow}>
                    <Ionicons name="location-outline" size={16} color={palette.primary} />
                    <AppText variant="bodyStrong">Plan:</AppText>
                    <AppText variant="caption" tone="muted" style={styles.featureValue}>
                      {proposal.trip.title}
                    </AppText>
                  </View>
                ) : null}

                {quote?.inclusions?.length ? (
                  <View style={styles.featureRow}>
                    <Ionicons name="checkmark-circle-outline" size={16} color={palette.primary} />
                    <AppText variant="bodyStrong">Inclusions:</AppText>
                    <AppText variant="caption" tone="muted" style={styles.featureValue}>
                      {quote.inclusions.length} items
                    </AppText>
                  </View>
                ) : null}
              </View>

              {/* CTA Action */}
              <Button
                label="View full proposal"
                variant="primary"
                size="md"
                onPress={() => router.navigate(`/proposals/${proposal.id}`)}
                style={styles.cardBtn}
              />
            </Card>
          );
        })}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    paddingBottom: space.xxxl,
    gap: space.lg,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: {
    flex: 1,
  },
  carouselContainer: {
    gap: space.md,
    paddingRight: space.xl,
    paddingVertical: space.xs,
  },
  compareCard: {
    borderRadius: radius.xxl,
    padding: space.lg,
    gap: space.md,
    borderWidth: 1.5,
  },
  agencyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  agencyAvatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  agencyText: {
    flex: 1,
    gap: 2,
  },
  priceBox: {
    padding: space.md,
    borderRadius: radius.lg,
    alignItems: 'center',
    gap: 2,
  },
  priceText: {
    fontSize: 26,
  },
  featuresList: {
    gap: space.sm,
    paddingVertical: space.xs,
  },
  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  featureValue: {
    marginLeft: 'auto',
  },
  cardBtn: {
    marginTop: space.xs,
  },
});
