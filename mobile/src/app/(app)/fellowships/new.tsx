import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ApiError } from '@/api/client';
import {
  createFellowshipIdea,
  fetchFellowshipConfig,
  reviseFellowshipIdea,
  type FellowshipIdeaInput,
} from '@/api/fellowships';
import { fetchMyTrip } from '@/api/trips';
import { type FellowshipCurrency, type FellowshipPace } from '@/lib/fellowship';
import { formatMonth } from '@/lib/format';
import { radius, space } from '@/theme/tokens';
import { useTheme } from '@/theme/useTheme';
import { AppText, Button, Card, InlineError, Screen, TextField } from '@/ui';

const PACE_OPTIONS: readonly { value: FellowshipPace | ''; label: string }[] = [
  { value: '', label: 'Flexible' },
  { value: 'relaxed', label: 'Relaxed' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'active', label: 'Active' },
];

export default function NewFellowshipScreen() {
  const { edit } = useLocalSearchParams<{ edit?: string | string[] }>();
  const editId = Array.isArray(edit) ? edit[0] : edit;
  const router = useRouter();
  const client = useQueryClient();
  const { palette } = useTheme();

  const configQuery = useQuery({
    queryKey: ['fellowship', 'config'],
    queryFn: fetchFellowshipConfig,
    retry: false,
  });
  const limit = Math.min(8, Math.max(2, configQuery.data?.capacityLimit ?? 8));

  const existingQuery = useQuery({
    queryKey: ['my-trip', editId],
    queryFn: () => fetchMyTrip(editId!, true),
    enabled: Boolean(editId),
    retry: false,
  });

  const [step, setStep] = useState<1 | 2>(1);
  const [title, setTitle] = useState('');
  const [destination, setDestination] = useState('');
  const [introduction, setIntroduction] = useState('');
  const [origin, setOrigin] = useState('');
  const [month, setMonth] = useState('');
  const [budgetMin, setBudgetMin] = useState('');
  const [budgetMax, setBudgetMax] = useState('');
  const [currency, setCurrency] = useState<FellowshipCurrency>('INR');
  const [pace, setPace] = useState<FellowshipPace | ''>('');
  const [capacity, setCapacity] = useState('4');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const initializedRef = useRef(false);
  const attemptRef = useRef<string | null>(null);

  useEffect(() => {
    const trip = existingQuery.data;
    if (!trip || !trip.fellowship || initializedRef.current) return;
    initializedRef.current = true;
    setTitle(trip.title ?? '');
    setDestination(trip.fellowship.destination);
    setIntroduction(trip.fellowship.introduction);
    setOrigin(trip.fellowship.origin ?? '');
    setMonth(trip.fellowship.month ?? '');
    setBudgetMin(trip.fellowship.budget ? String(trip.fellowship.budget.min) : '');
    setBudgetMax(trip.fellowship.budget ? String(trip.fellowship.budget.max) : '');
    setCurrency(trip.fellowship.budget?.currency ?? 'INR');
    setPace(trip.fellowship.pace ?? '');
    setCapacity(String(trip.fellowship.capacity));
  }, [existingQuery.data]);

  const validateIdea = (): FellowshipIdeaInput => {
    if (!title.trim() || !destination.trim() || !introduction.trim()) {
      throw new Error('Add a title, destination or activity, and an invitation.');
    }
    if (month.trim() && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month.trim())) {
      throw new Error('Use YYYY-MM for the month, or leave it blank for flexible dates.');
    }
    const minVal = budgetMin.trim();
    const maxVal = budgetMax.trim();
    const hasBudget = Boolean(minVal || maxVal);
    if (hasBudget && (!minVal || !maxVal || Number(minVal) > Number(maxVal))) {
      throw new Error('Enter both budget amounts in ascending order, or leave both blank.');
    }
    const cap = Number(capacity);
    if (!Number.isInteger(cap) || cap < 2 || cap > limit) {
      throw new Error(`Choose between 2 and ${limit} travellers, including yourself.`);
    }
    return {
      title: title.trim(),
      destination: destination.trim(),
      introduction: introduction.trim(),
      capacity: cap,
      ...(origin.trim() ? { origin: origin.trim() } : {}),
      ...(month.trim() ? { month: month.trim() } : {}),
      ...(hasBudget ? { budget: { min: Number(minVal), max: Number(maxVal), currency } } : {}),
      ...(pace ? { pace } : {}),
    };
  };

  const handleSave = async () => {
    if (saving) return;
    let idea: FellowshipIdeaInput;
    try {
      idea = validateIdea();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check the fields and try again.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      let id = editId;
      if (editId && existingQuery.data?.rev) {
        const res = await reviseFellowshipIdea(editId, existingQuery.data.rev, idea);
        id = res.id;
      } else {
        const attempt = attemptRef.current ?? Crypto.randomUUID();
        attemptRef.current = attempt;
        const res = await createFellowshipIdea(attempt, idea);
        id = res.id;
      }
      void client.invalidateQueries({ queryKey: ['my-trips'] });
      if (id) {
        void client.invalidateQueries({ queryKey: ['my-trip', id] });
        router.replace({ pathname: '/my-trip/[id]', params: { id } });
      } else {
        router.replace('/trips');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save this draft. Please retry.');
    } finally {
      setSaving(false);
    }
  };

  if (configQuery.isSuccess && !configQuery.data.enabled) {
    return (
      <Screen scroll contentContainerStyle={styles.container}>
        <Card style={styles.card}>
          <AppText variant="heading">Fellowship creation is paused</AppText>
          <AppText variant="caption" tone="muted">
            Existing private trips and fellowships remain accessible from My trips.
          </AppText>
          <Button label="Back to trips" onPress={() => router.back()} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen scroll contentContainerStyle={styles.container}>
      <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.backRow}>
        <Ionicons name="arrow-back" size={20} color={palette.foreground} />
        <AppText variant="label">Back</AppText>
      </Pressable>

      <AppText variant="display">{editId ? 'Edit fellowship' : 'Start a fellowship'}</AppText>
      <AppText variant="caption" tone="muted">
        Step {step} of 2 · Saved privately until you choose to publish.
      </AppText>

      {error ? <InlineError message={error} /> : null}

      {step === 1 ? (
        <Card style={styles.card}>
          <TextField
            label="Title"
            value={title}
            maxLength={90}
            onChangeText={setTitle}
            placeholder="e.g. Quiet Coorg coffee weekend"
          />
          <TextField
            label="Destination or activity"
            value={destination}
            maxLength={100}
            onChangeText={setDestination}
            placeholder="e.g. Coorg, easy trails"
          />
          <TextField
            label="Short invitation"
            value={introduction}
            maxLength={600}
            multiline
            placeholder="Share the vibe, pace, and who would enjoy joining. Omit phone numbers."
            onChangeText={setIntroduction}
          />
          <TextField
            label="Starting from (optional)"
            value={origin}
            maxLength={80}
            onChangeText={setOrigin}
            placeholder="e.g. Bengaluru"
          />
          <TextField
            label="Approximate month (YYYY-MM, optional)"
            value={month}
            onChangeText={setMonth}
            placeholder="Leave blank if flexible"
          />
          <View style={styles.row}>
            <View style={styles.half}>
              <TextField
                label={`Min budget (${currency})`}
                keyboardType="numeric"
                value={budgetMin}
                onChangeText={(v) => setBudgetMin(v.replace(/\D/g, ''))}
                placeholder="Optional"
              />
            </View>
            <View style={styles.half}>
              <TextField
                label={`Max budget (${currency})`}
                keyboardType="numeric"
                value={budgetMax}
                onChangeText={(v) => setBudgetMax(v.replace(/\D/g, ''))}
                placeholder="Optional"
              />
            </View>
          </View>
          <View style={styles.paceRow}>
            {PACE_OPTIONS.map((option) => {
              const selected = pace === option.value;
              return (
                <Pressable
                  key={option.label}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setPace(option.value)}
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
          <Button
            label="Continue"
            onPress={() => {
              setError(null);
              if (!title.trim() || !destination.trim() || !introduction.trim()) {
                setError('Add a title, destination or activity, and an invitation.');
                return;
              }
              setStep(2);
            }}
          />
        </Card>
      ) : (
        <Card style={styles.card}>
          <TextField
            label={`Group size including you (2–${limit})`}
            keyboardType="numeric"
            value={capacity}
            onChangeText={(v) => setCapacity(v.replace(/\D/g, ''))}
          />
          <View style={styles.preview}>
            <AppText variant="label" tone="primary">
              Public invitation preview
            </AppText>
            <AppText variant="heading">{title}</AppText>
            <AppText variant="caption" tone="muted">
              {destination} · {month.trim() ? formatMonth(month.trim()) : 'Flexible dates'} · Up to {capacity} travellers
            </AppText>
            <AppText variant="body">{introduction}</AppText>
            <AppText variant="caption" tone="muted">
              Keep exact meeting points, phone numbers, and private plans out of the invitation.
            </AppText>
          </View>
          <View style={styles.actions}>
            <Button label="Back" variant="secondary" disabled={saving} onPress={() => setStep(1)} />
            <Button
              label={saving ? 'Saving…' : 'Save privately'}
              loading={saving}
              onPress={() => void handleSave()}
            />
          </View>
        </Card>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { gap: space.md, paddingBottom: space.xxl },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  card: { gap: space.md },
  row: { flexDirection: 'row', gap: space.sm },
  half: { flex: 1 },
  paceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  chip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
    paddingVertical: space.xs,
  },
  preview: { gap: space.xs, padding: space.md, borderRadius: radius.md, backgroundColor: 'rgba(127,140,134,0.1)' },
  actions: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
});
