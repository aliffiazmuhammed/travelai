import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { fetchFellowships } from '@/api/fellowships';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import {
  formatFellowshipBudget,
  formatFellowshipOccupancy,
  type FellowshipCurrency,
  type FellowshipPace,
} from '@/lib/fellowship';
import { formatMonth } from '@/lib/format';
import { radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import {
  AppText,
  Button,
  Card,
  EmptyState,
  InlineError,
  SearchBar,
  SectionHeader,
  Skeleton,
  TextField,
} from '@/ui';

const PACE_OPTIONS: readonly { value: FellowshipPace | ''; label: string }[] = [
  { value: '', label: 'Any pace' },
  { value: 'relaxed', label: 'Relaxed' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'active', label: 'Active' },
];

export function FellowshipDiscoverSection() {
  const { palette } = useTheme();
  const router = useRouter();

  const [queryInput, setQueryInput] = useState('');
  const q = useDebouncedValue(queryInput.trim(), 350);
  const [originInput, setOriginInput] = useState('');
  const origin = useDebouncedValue(originInput.trim(), 350);
  const [pace, setPace] = useState<FellowshipPace | ''>('');
  const [fromMonth, setFromMonth] = useState('');
  const [currency, setCurrency] = useState<FellowshipCurrency>('INR');
  const [maxBudget, setMaxBudget] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['fellowships', q, origin, pace, fromMonth, currency, maxBudget, page],
    queryFn: () =>
      fetchFellowships({
        q: q || undefined,
        origin: origin || undefined,
        pace,
        from: fromMonth || undefined,
        currency: maxBudget.trim() ? currency : undefined,
        max: maxBudget.trim() || undefined,
        page,
        limit: 12,
      }),
    retry: false,
  });

  const resetFilters = () => {
    setQueryInput('');
    setOriginInput('');
    setPace('');
    setFromMonth('');
    setMaxBudget('');
    setPage(1);
  };

  const items = query.data?.items ?? [];

  return (
    <View style={styles.container}>
      <SearchBar
        value={queryInput}
        onChangeText={(value) => {
          setQueryInput(value);
          setPage(1);
        }}
        placeholder="Destination or activity"
        accessibilityLabel="Search open fellowships"
      />

      <View style={styles.filterToggleRow}>
        <Button
          label={showFilters ? 'Hide filters' : 'Filters'}
          variant="secondary"
          size="sm"
          onPress={() => setShowFilters((prev) => !prev)}
        />
        {(q || origin || pace || fromMonth || maxBudget) ? (
          <Button label="Clear" variant="ghost" size="sm" onPress={resetFilters} />
        ) : null}
      </View>

      {showFilters ? (
        <Card style={styles.filterCard}>
          <TextField
            label="Starting from (optional)"
            value={originInput}
            onChangeText={(value) => {
              setOriginInput(value);
              setPage(1);
            }}
            placeholder="e.g. Bengaluru"
          />
          <TextField
            label="Earliest month (YYYY-MM, optional)"
            value={fromMonth}
            onChangeText={(value) => {
              setFromMonth(value);
              setPage(1);
            }}
            placeholder="2027-04"
          />
          <View style={styles.paceRow}>
            {PACE_OPTIONS.map((option) => {
              const selected = pace === option.value;
              return (
                <Pressable
                  key={option.label}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    setPace(option.value);
                    setPage(1);
                  }}
                  style={[
                    styles.chip,
                    {
                      borderColor: selected ? palette.primary : palette.border,
                      backgroundColor: selected ? palette.muted : palette.card,
                    },
                  ]}
                >
                  <AppText variant="caption" tone={selected ? 'primary' : 'default'}>
                    {option.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.budgetRow}>
            <View style={styles.budgetField}>
              <TextField
                label={`Max budget (${currency}, optional)`}
                value={maxBudget}
                keyboardType="numeric"
                onChangeText={(value) => {
                  setMaxBudget(value.replace(/\D/g, ''));
                  setPage(1);
                }}
                placeholder="e.g. 6000"
              />
            </View>
            <Button
              label={currency}
              variant="secondary"
              size="sm"
              onPress={() => {
                const order: FellowshipCurrency[] = ['INR', 'USD', 'EUR', 'GBP'];
                setCurrency(order[(order.indexOf(currency) + 1) % order.length]);
                setPage(1);
              }}
            />
          </View>
        </Card>
      ) : null}

      <SectionHeader
        title="Open fellowships"
        caption="Small groups looking for travellers. Itineraries stay private."
      />

      {query.isError ? (
        <View style={styles.errorBox}>
          <InlineError
            message={
              query.error instanceof Error
                ? query.error.message
                : 'Could not load open fellowships right now.'
            }
          />
          <Button label="Retry" variant="secondary" size="sm" onPress={() => void query.refetch()} />
        </View>
      ) : query.isPending ? (
        <View style={styles.list}>
          <Skeleton height={112} />
          <Skeleton height={112} />
        </View>
      ) : items.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title="No open fellowships match yet"
          body="Try broadening your destination, month, pace, or budget."
          action={{ label: 'Reset filters', onPress: resetFilters }}
        />
      ) : (
        <View style={styles.list}>
          {items.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              onPress={() =>
                router.push({ pathname: '/fellowship/[id]', params: { id: item.id } })
              }
            >
              <Card style={styles.card}>
                <View style={styles.cardHeader}>
                  <AppText variant="caption" tone="primary">
                    {item.destination} · {item.month ? formatMonth(item.month) : 'Flexible dates'}
                  </AppText>
                  <AppText variant="caption" tone="muted">
                    {formatFellowshipOccupancy(item.occupancy, item.capacity)}
                  </AppText>
                </View>
                <AppText variant="heading">{item.title}</AppText>
                <AppText variant="caption" tone="muted" numberOfLines={2}>
                  {item.introduction}
                </AppText>
                <AppText variant="caption" tone="muted">
                  @{item.handle} · {formatFellowshipBudget(item.budget)}
                </AppText>
              </Card>
            </Pressable>
          ))}
          <View style={styles.pager}>
            <Button
              label="Previous"
              variant="secondary"
              size="sm"
              disabled={page === 1}
              onPress={() => setPage((p) => Math.max(1, p - 1))}
            />
            <AppText variant="caption" tone="muted">
              Page {page}
            </AppText>
            <Button
              label="Next"
              variant="secondary"
              size="sm"
              disabled={!query.data?.hasMore}
              onPress={() => setPage((p) => p + 1)}
            />
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: space.md },
  filterToggleRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  filterCard: { gap: space.sm },
  paceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  budgetRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.sm },
  budgetField: { flex: 1 },
  errorBox: { gap: space.sm },
  list: { gap: space.md },
  card: { gap: space.xs },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: space.xs },
  pager: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: space.xs },
});
