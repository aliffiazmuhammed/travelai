import React, { useEffect, useMemo, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDestructive } from "@/components/ui/confirm-destructive";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  EXPENSE_CATEGORIES,
  getCategoryMeta,
  plannedByCategory,
} from "@/lib/budget";
import {
  DEFAULT_BASE_CURRENCY,
  SUPPORTED_CURRENCIES,
  formatMoney,
} from "@/lib/currency";
import { isPdfReceipt, receiptDisplayName, receiptUrl } from "@/lib/receipt";
import { settleUp } from "@/lib/settlement";
import { api } from "@/services/api";
import { toast } from "sonner";
import {
  Plus,
  Trash2,
  Pencil,
  UserPlus,
  Users,
  Loader2,
  RefreshCw,
  ArrowRight,
  HandCoins,
  FileText,
  Image as ImageIcon,
} from "lucide-react";
import { JourneyEmpty } from "@/components/fellowship/JourneyEmpty";
import { ExpenseEditor } from "./ExpenseEditor";
import { formatDate } from "@/lib/date";
import type {
  ExpenseInput,
  ItineraryData,
  Trip,
  TripExpense,
  TripParticipant,
} from "@/types/trip";

interface ExpenseTrackerProps {
  tripId?: string;
  expenses: TripExpense[];
  participants: TripParticipant[];
  baseCurrency: string;
  /** Base-per-unit rates cached on the trip (1 unit of X in the base currency). */
  exchangeRates?: Record<string, number>;
  ratesUpdatedAt?: string;
  plannedBudget: ItineraryData["budget_breakdown"];
  daysCount: number;
  /** Whether the current trip is persisted and editable. */
  canEdit: boolean;
  onUpdated?: (trip: Trip) => void;
}

const viewStyle =
  "h-11 min-w-0 flex-1 rounded-xl px-1 text-xs font-semibold sm:text-sm";

/** Id of the most recently created expense on a freshly saved trip. */
function newestExpenseId(trip: Trip): string | null {
  const list = trip.expenses || [];
  if (list.length === 0) return null;

  return list.reduce((latest, expense) =>
    new Date(expense.createdAt || 0).getTime() >=
    new Date(latest.createdAt || 0).getTime()
      ? expense
      : latest,
  )._id;
}

export const ExpenseTracker: React.FC<ExpenseTrackerProps> = ({
  tripId,
  expenses,
  participants,
  baseCurrency,
  exchangeRates,
  ratesUpdatedAt,
  plannedBudget,
  daysCount,
  canEdit,
  onUpdated,
}) => {
  const [items, setItems] = useState<TripExpense[]>(expenses || []);
  const [people, setPeople] = useState<TripParticipant[]>(participants || []);
  const [base, setBase] = useState(baseCurrency || DEFAULT_BASE_CURRENCY);
  const [rates, setRates] = useState<Record<string, number>>(
    exchangeRates || {},
  );
  const [ratesAt, setRatesAt] = useState<string | undefined>(ratesUpdatedAt);
  const [refreshing, setRefreshing] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<TripExpense | null>(
    null,
  );
  // M7.4: expense deletion is irreversible (there is no expense history), so
  // the row button opens a confirmation instead of deleting immediately.
  const [deleteTarget, setDeleteTarget] = useState<TripExpense | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [newParticipant, setNewParticipant] = useState("");
  const [savingPeople, setSavingPeople] = useState(false);

  useEffect(() => setItems(expenses || []), [expenses]);
  useEffect(() => setPeople(participants || []), [participants]);
  useEffect(
    () => setBase(baseCurrency || DEFAULT_BASE_CURRENCY),
    [baseCurrency],
  );
  useEffect(() => setRates(exchangeRates || {}), [exchangeRates]);
  useEffect(() => setRatesAt(ratesUpdatedAt), [ratesUpdatedAt]);

  const applyTrip = (trip: Trip) => {
    setItems(trip.expenses || []);
    setPeople(trip.participants || []);
    if (trip.finance?.baseCurrency) setBase(trip.finance.baseCurrency);
    if (trip.finance?.exchangeRates) setRates(trip.finance.exchangeRates);
    if (trip.finance?.ratesUpdatedAt) setRatesAt(trip.finance.ratesUpdatedAt);
    onUpdated?.(trip);
  };

  const summary = useMemo(() => {
    const planned = plannedByCategory(plannedBudget);
    const byCategory = EXPENSE_CATEGORIES.map((category) => {
      const actual = (items || [])
        .filter((expense) => (expense.category || "other") === category.id)
        .reduce((sum, expense) => sum + (Number(expense.amountInBase) || 0), 0);
      return {
        ...category,
        planned: Number(planned[category.id]) || 0,
        actual,
      };
    });

    const totalActual = byCategory.reduce(
      (sum, category) => sum + category.actual,
      0,
    );
    const totalPlanned = byCategory.reduce(
      (sum, category) => sum + category.planned,
      0,
    );

    return { byCategory, totalActual, totalPlanned };
  }, [items, plannedBudget]);

  const remaining = summary.totalPlanned - summary.totalActual;
  const spentPercent =
    summary.totalPlanned > 0
      ? Math.round((summary.totalActual / summary.totalPlanned) * 100)
      : null;

  const sortedItems = useMemo(
    () =>
      [...(items || [])].sort(
        (a, b) =>
          new Date(b.date || b.createdAt).getTime() -
          new Date(a.date || a.createdAt).getTime(),
      ),
    [items],
  );

  const settlement = useMemo(
    () => settleUp(items || [], people || []),
    [items, people],
  );

  const personName = (id?: string) =>
    id ? people.find((p) => p._id === id)?.name || "Traveller" : null;

  const handleSaveExpense = async (
    payload: ExpenseInput,
    receipt?: { file?: File | null; remove?: boolean },
  ) => {
    if (!tripId) return;

    const isUpdate = editingExpense != null;
    const trip = isUpdate
      ? await api.updateExpense(tripId, editingExpense._id, payload)
      : await api.addExpense(tripId, payload);

    applyTrip(trip);
    toast.success(isUpdate ? "Expense updated" : "Expense logged");

    if (!receipt?.file && !receipt?.remove) return;

    // The expense is already saved; a receipt problem must not lose it, so the
    // failure is reported rather than rethrown (which would re-save on retry).
    const expenseId = isUpdate ? editingExpense._id : newestExpenseId(trip);
    if (!expenseId) return;

    try {
      if (receipt.file) {
        applyTrip(
          await api.uploadExpenseReceipt(tripId, expenseId, receipt.file),
        );
        toast.success("Receipt attached");
      } else if (receipt.remove) {
        applyTrip(await api.deleteExpenseReceipt(tripId, expenseId));
        toast.success("Receipt removed");
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "The receipt could not be saved.",
      );
    }
  };

  const handleDeleteExpense = async (expense: TripExpense) => {
    if (!tripId) return;
    try {
      setBusyId(expense._id);
      const trip = await api.deleteExpense(tripId, expense._id);
      applyTrip(trip);
      toast.success("Expense removed");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not remove the expense.",
      );
    } finally {
      setBusyId(null);
    }
  };

  const confirmDeleteExpense = () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    void handleDeleteExpense(target);
  };

  const handleBaseCurrencyChange = async (code: string) => {
    if (!tripId || code === base) return;
    try {
      setRefreshing(true);
      const trip = await api.updateFinance(tripId, { baseCurrency: code });
      applyTrip(trip);
      toast.success(`Budget currency changed to ${code}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not change the currency.",
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleRefreshRates = async () => {
    if (!tripId) return;
    try {
      setRefreshing(true);
      const trip = await api.updateFinance(tripId, { refresh: true });
      applyTrip(trip);
      toast.success("Exchange rates refreshed");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not refresh rates.",
      );
    } finally {
      setRefreshing(false);
    }
  };

  const handleAddParticipant = async () => {
    if (!tripId || !newParticipant.trim()) return;
    try {
      setSavingPeople(true);
      const trip = await api.updateParticipants(tripId, [
        ...people.map((p) => ({ _id: p._id, name: p.name, isMe: p.isMe })),
        { name: newParticipant.trim() },
      ]);
      applyTrip(trip);
      setNewParticipant("");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not add the traveller.",
      );
    } finally {
      setSavingPeople(false);
    }
  };

  const handleRemoveParticipant = async (id: string) => {
    if (!tripId) return;
    try {
      setSavingPeople(true);
      const trip = await api.updateParticipants(
        tripId,
        people
          .filter((p) => p._id !== id)
          .map((p) => ({ _id: p._id, name: p.name, isMe: p.isMe })),
      );
      applyTrip(trip);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not remove the traveller.",
      );
    } finally {
      setSavingPeople(false);
    }
  };

  const ratesCount = Object.keys(rates || {}).length;

  return (
    <div className="space-y-6 animate-fade-in">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-sm font-medium text-muted-foreground">
            Total spent · {base}
          </h2>
          <p className="break-words font-display text-3xl font-semibold tabular-nums">
            {formatMoney(summary.totalActual, base)}
          </p>
          {summary.totalPlanned > 0 && (
            <p
              className={
                remaining < 0
                  ? "text-sm text-destructive"
                  : "text-sm text-muted-foreground"
              }
            >
              {formatMoney(Math.abs(remaining), base)}{" "}
              {remaining < 0 ? "over budget" : "remaining"}
            </p>
          )}
        </div>
        {canEdit && (
          <Button
            className="h-11 rounded-full"
            onClick={() => {
              setEditingExpense(null);
              setEditorOpen(true);
            }}
          >
            <Plus className="size-4" aria-hidden />
            Add expense
          </Button>
        )}
      </header>
      <Tabs key={String(canEdit)} defaultValue="activity">
        <TabsList
          aria-label="Expense views"
          className="flex h-auto w-full rounded-2xl p-1"
        >
          <TabsTrigger className={viewStyle} value="activity">
            Activity
          </TabsTrigger>
          {canEdit && (
            <TabsTrigger className={viewStyle} value="settle">
              Settle up
            </TabsTrigger>
          )}
          <TabsTrigger className={viewStyle} value="budget">
            Budget
          </TabsTrigger>
          {canEdit && (
            <TabsTrigger className={viewStyle} value="settings">
              Settings
            </TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="activity" className="mt-4 space-y-3">
          {sortedItems.length === 0 ? (
            <JourneyEmpty
              scene="wallet"
              title="No expenses yet"
              description={
                canEdit
                  ? "Add a cost above or set up travellers in Settings to split a bill."
                  : "Expenses logged during the trip will appear here."
              }
            />
          ) : (
            sortedItems.map((expense) => {
              const meta = getCategoryMeta(expense.category);
              const payer = personName(expense.paidBy);
              const isForeign =
                (expense.currency || base).toUpperCase() !== base;
              return (
                <div
                  key={expense._id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl border border-border/60 bg-background/60"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full mt-1.5 shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-bold text-foreground truncate">
                        {expense.label}
                      </p>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Badge
                          variant="outline"
                          className="text-xs px-2 py-0 border-border/60"
                        >
                          {meta.label}
                        </Badge>
                        {expense.day != null && (
                          <Badge
                            variant="secondary"
                            className="text-xs px-2 py-0"
                          >
                            Day {expense.day}
                          </Badge>
                        )}
                        {payer && (
                          <span className="text-xs text-muted-foreground font-semibold">
                            Paid by {payer}
                          </span>
                        )}
                        {expense.splitMode === "equal" && (
                          <span className="text-xs text-primary font-semibold">
                            Split equally
                          </span>
                        )}
                        {expense.splitMode === "custom" && (
                          <span className="text-xs text-primary font-semibold">
                            Custom split
                          </span>
                        )}
                        {isForeign && (
                          <span className="text-xs text-muted-foreground font-semibold">
                            {formatMoney(expense.amount, expense.currency)}
                          </span>
                        )}
                        {expense.receiptUrl && (
                          <a
                            href={receiptUrl(expense.receiptUrl)}
                            target="_blank"
                            rel="noreferrer"
                            title={receiptDisplayName(expense.receiptUrl)}
                            className="inline-flex items-center gap-0.5 text-xs font-bold text-primary hover:underline"
                          >
                            {isPdfReceipt(expense.receiptUrl) ? (
                              <FileText className="w-3 h-3" />
                            ) : (
                              <ImageIcon className="w-3 h-3" />
                            )}
                            Receipt
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="ml-auto flex max-w-full flex-wrap items-center gap-1.5">
                    <span className="break-words text-sm font-semibold text-foreground">
                      {formatMoney(expense.amountInBase, base)}
                    </span>
                    {canEdit && (
                      <>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={"Edit " + expense.label}
                          title="Edit expense"
                          className="h-11 w-11 text-muted-foreground hover:text-primary rounded-lg"
                          onClick={() => {
                            setEditingExpense(expense);
                            setEditorOpen(true);
                          }}
                        >
                          <Pencil className="w-3 h-3" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={"Delete " + expense.label}
                          title="Delete expense"
                          disabled={busyId === expense._id}
                          className="h-11 w-11 text-muted-foreground hover:text-destructive rounded-lg"
                          onClick={() => setDeleteTarget(expense)}
                        >
                          {busyId === expense._id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Trash2 className="w-3 h-3" />
                          )}
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </TabsContent>
        {canEdit && (
          <TabsContent value="settle" className="mt-4">
            {!people.length || !items.length ? (
              <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                {!people.length
                  ? "Add travellers in Settings to split expenses."
                  : "Add a shared expense to see who owes what."}
              </p>
            ) : (
              <Card className="rounded-3xl border-border/70 bg-card/60">
                <CardHeader className="pb-2">
                  <CardTitle className="text-base font-black flex items-center gap-2">
                    <HandCoins className="w-4 h-4 text-primary" />
                    Settle Up
                  </CardTitle>
                  <CardDescription className="text-xs">
                    See each traveller’s share and suggested transfers.
                  </CardDescription>
                </CardHeader>
                <CardContent className="pt-0 space-y-4">
                  <div className="grid gap-2 sm:grid-cols-2">
                    {settlement.balances.map((balance) => (
                      <div
                        key={balance.participantId}
                        className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl border border-border/60 bg-background/60"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-foreground truncate">
                            {balance.name ||
                              personName(balance.participantId) ||
                              "Traveller"}
                          </p>
                          <p className="text-xs text-muted-foreground font-semibold">
                            paid {formatMoney(balance.paid, base)} · share{" "}
                            {formatMoney(balance.share, base)}
                          </p>
                        </div>
                        <span
                          className={`text-sm font-black shrink-0 ${
                            balance.net > 0.004
                              ? "text-success-ink"
                              : balance.net < -0.004
                                ? "text-destructive"
                                : "text-muted-foreground"
                          }`}
                        >
                          {balance.net > 0.004
                            ? `gets ${formatMoney(balance.net, base)}`
                            : balance.net < -0.004
                              ? `owes ${formatMoney(-balance.net, base)}`
                              : "settled"}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-bold text-foreground">
                      Suggested transfers
                    </p>
                    {settlement.transfers.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Everyone is settled up.
                      </p>
                    ) : (
                      settlement.transfers.map((transfer, index) => (
                        <div
                          key={`${transfer.from}-${transfer.to}-${index}`}
                          className="flex items-center gap-2 text-xs font-semibold p-2.5 rounded-xl bg-primary/5 border border-primary/15"
                        >
                          <span className="text-foreground truncate">
                            {personName(transfer.from) || "Traveller"}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span className="text-foreground truncate">
                            {personName(transfer.to) || "Traveller"}
                          </span>
                          <span className="ml-auto font-black text-primary shrink-0">
                            {formatMoney(transfer.amount, base)}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
          </TabsContent>
        )}
        <TabsContent
          value="budget"
          className="mt-4 rounded-2xl border bg-card p-4"
        >
          {summary.totalPlanned > 0 ? (
            <p className="mb-4 font-semibold">
              Planned · {formatMoney(summary.totalPlanned, base)}{" "}
              {spentPercent !== null && (
                <span className="text-sm font-normal text-muted-foreground">
                  ({spentPercent}% spent)
                </span>
              )}
            </p>
          ) : (
            <p className="mb-4 text-sm text-muted-foreground">
              No category budgets set.
            </p>
          )}
          <table className="w-full table-fixed break-words text-right text-xs tabular-nums sm:text-sm">
            <caption className="sr-only">
              Spending by category in {base}
            </caption>
            <thead>
              <tr>
                <th scope="col" className="w-[44%] text-left">
                  Category
                </th>
                <th scope="col">Planned</th>
                <th scope="col">Spent</th>
              </tr>
            </thead>
            <tbody>
              {summary.byCategory.map((row) => (
                <tr className="border-t" key={row.id}>
                  <th scope="row" className="py-3 text-left font-medium">
                    {row.label}
                  </th>
                  <td>{row.planned ? formatMoney(row.planned, base) : "—"}</td>
                  <td>{formatMoney(row.actual, base)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabsContent>
        {canEdit && (
          <TabsContent value="settings" className="mt-4 space-y-4">
            {" "}
            <Card className="rounded-3xl border-border/70 bg-card/60">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-black flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary" />
                  Travellers
                </CardTitle>
                <CardDescription className="text-xs">
                  Trip members are added automatically. Add other companions to
                  track who paid and enable bill splitting.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  {people.length === 0 && (
                    <span className="text-xs text-muted-foreground">
                      No travellers added yet.
                    </span>
                  )}
                  {people.map((person) => (
                    <Badge
                      key={person._id}
                      variant="outline"
                      className="max-w-full break-all text-xs px-2.5 py-1 rounded-full gap-1.5 border-border/70"
                    >
                      {person.name}
                      {person.isMe && (
                        <span className="text-xs text-primary font-bold">
                          you
                        </span>
                      )}
                      {person.departedAt ? (
                        <span className="text-xs text-muted-foreground font-semibold">
                          left the trip
                        </span>
                      ) : person.userId ? (
                        <span className="text-xs text-muted-foreground font-semibold">
                          member
                        </span>
                      ) : null}
                      {/* Members join and leave the ledger with the trip itself. */}
                      {!person.userId && (
                        <button
                          type="button"
                          onClick={() => handleRemoveParticipant(person._id)}
                          disabled={savingPeople}
                          className="text-muted-foreground hover:text-destructive"
                          aria-label={`Remove ${person.name}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </Badge>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    value={newParticipant}
                    onChange={(e) => setNewParticipant(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddParticipant();
                      }
                    }}
                    placeholder="Add a traveller's name..."
                    aria-label="Traveller name"
                    className="h-9 text-sm rounded-xl max-w-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleAddParticipant}
                    disabled={savingPeople || !newParticipant.trim()}
                    className="rounded-xl text-xs font-bold h-9 gap-1.5"
                  >
                    {savingPeople ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UserPlus className="w-3.5 h-3.5" />
                    )}
                    <span>Add</span>
                  </Button>
                </div>
              </CardContent>
            </Card>{" "}
            <Card className="rounded-3xl border-border/70 bg-card/60">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-black flex items-center gap-2">
                  <HandCoins className="w-4 h-4 text-primary" />
                  Currency &amp; Rates
                </CardTitle>
                <CardDescription className="text-xs">
                  Pick the currency you settle up in. Logged expenses are
                  converted automatically.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0 flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-muted-foreground">
                    Base currency
                  </span>
                  <Select value={base} onValueChange={handleBaseCurrencyChange}>
                    <SelectTrigger
                      className="h-11 w-full min-w-0 text-sm rounded-xl sm:w-52"
                      aria-label="Base currency"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {SUPPORTED_CURRENCIES.map((option) => (
                        <SelectItem key={option.code} value={option.code}>
                          {option.code} — {option.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                  <span className="text-xs text-muted-foreground">
                    {ratesCount > 0
                      ? `${ratesCount} rates cached${
                          ratesAt ? ` · ${formatDate(ratesAt)}` : ""
                        }`
                      : "No rates cached yet"}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleRefreshRates}
                    disabled={refreshing}
                    className="rounded-xl text-xs h-9 font-bold gap-1.5"
                  >
                    {refreshing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>Refresh rates</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      {/* Delete confirmation (M7.4) */}
      <ConfirmDestructive
        open={deleteTarget != null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        icon={Trash2}
        title="Remove this expense?"
        description="It is deleted from the budget and settlement. Expenses have no history, so this cannot be undone."
        confirmLabel="Remove expense"
        cancelLabel="Keep it"
        detail={
          deleteTarget ? (
            <>
              {deleteTarget.label?.trim() || "This expense"}
              {` (${formatMoney(deleteTarget.amountInBase, base)})`}
            </>
          ) : null
        }
        onConfirm={confirmDeleteExpense}
      />

      {canEdit && (
        <ExpenseEditor
          open={editorOpen}
          onOpenChange={setEditorOpen}
          expense={editingExpense}
          participants={people}
          baseCurrency={base}
          exchangeRates={rates}
          days={daysCount}
          onSave={handleSaveExpense}
        />
      )}
    </div>
  );
};

export default ExpenseTracker;
