import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { Avatar, usePersonColor, usePersonFigure } from '@/components/avatar';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Hint } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { friendlyError } from '@/lib/errors';
import { personKey } from '@/lib/family-tablet';
import { freshReport, money2, monthEnd, monthLabel, notYetRequested, owedByMe, requestRest, type SettlePlan, type Transfer } from '@/lib/kasse';
import { parseMoney } from '@/lib/projects';
import { MONEY_REQUEST_COLUMNS, supabase, type MoneyRequest } from '@/lib/supabase';
import { isoDate } from '@/lib/tasks';
import { useHousehold } from '@/providers/household';

/** spec 37: offene, als bezahlt gemeldete und abgelehnte Forderungen, an denen ich beteiligt bin. */
export function useMoneyRequests() {
  return useLive<MoneyRequest>('money_requests', MONEY_REQUEST_COLUMNS, (q) => q.in('status', ['open', 'sent', 'declined']).order('created_at'));
}

function useNames() {
  const { members } = useHousehold();
  return (id: string) => members.find((m) => m.id === id)?.display_name ?? tr('Ehemalig');
}

/** Aufruf einer Datenbankfunktion mit Lade- und Fehlerzustand. */
function useAction(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => PromiseLike<{ error: unknown }>) {
    setBusy(true);
    setError(null);
    const { error } = await fn();
    setBusy(false);
    if (error) return setError(friendlyError(error));
    onDone();
  }
  return { busy, error, run };
}

function Row({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two }}>{children}</View>;
}

/** Eingang bestätigen: Betrag ist vorausgefüllt und lässt sich für eine Teilzahlung ändern. */
function ReceivedForm({ debtor, amount, requestId, month, onDone }: { debtor: string; amount: number; requestId?: string; month?: string; onDone: () => void }) {
  const { household } = useHousehold();
  const [text, setText] = useState(amount.toFixed(2));
  const { busy, error, run } = useAction(onDone);
  const value = parseMoney(text);
  const rest = value ? Math.round((amount - value) * 100) / 100 : 0;
  return (
    <View style={{ gap: Spacing.two }}>
      <Field label={tr('Erhaltener Betrag in CHF')} value={text} onChangeText={setText} keyboardType="decimal-pad" />
      <Hint>{rest > 0 ? tr('Teilzahlung: {0} bleiben offen.', money2(rest)) : tr('Nur ein Teil angekommen? Ändere den Betrag, der Rest bleibt offen.')}</Hint>
      <ErrorText>{error}</ErrorText>
      <Button
        title={tr('Eingang bestätigen')}
        loading={busy}
        disabled={!value}
        onPress={() =>
          run(() =>
            supabase.rpc('confirm_money_received', {
              p_household_id: household!.id,
              p_debtor: debtor,
              p_amount: value,
              p_request_id: requestId ?? null,
              p_month: month ?? null,
            }),
          )
        }
      />
    </View>
  );
}

function RequestCard({ r, onChanged }: { r: MoneyRequest; onChanged: () => void }) {
  const { household, me } = useHousehold();
  const name = useNames();
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useAction(onChanged);
  const rest = requestRest(r);
  const received = Number(r.received);
  const partial = received > 0 ? tr('{0} sind schon da, es fehlen noch {1}.', money2(received), money2(rest)) : null;
  const withdraw = () => run(() => supabase.rpc('withdraw_money_request', { p_id: r.id }));

  if (r.creditor_id === me?.id) {
    const who = name(r.debtor_id);
    if (r.status === 'declined')
      return (
        <Card>
          <ThemedText type="smallBold">{r.note ? tr('{0} ist mit «{1}» nicht einverstanden.', who, r.note) : tr('{0} ist mit dem Betrag nicht einverstanden.', who)}</ThemedText>
          <Hint>{r.note ? tr('Der Betrag ist wieder aus der Kasse. Redet am besten kurz miteinander.') : tr('Schaut die Ausgaben am besten kurz zusammen an.')}</Hint>
          <ErrorText>{error}</ErrorText>
          <Button title={tr('Verstanden')} variant="secondary" onPress={withdraw} loading={busy} />
        </Card>
      );
    const sent = r.status === 'sent';
    return (
      <Card>
        <ThemedText type="smallBold">{sent ? tr('💸 {0} hat dir {1} überwiesen.', who, money2(rest)) : tr('💸 Angefragt bei {0}: {1}', who, money2(rest))}</ThemedText>
        {r.note ? <Hint>{tr('Für «{0}»', r.note)}</Hint> : null}
        {sent ? <Hint>{tr('Ist das Geld angekommen?')}</Hint> : null}
        {partial ? <Hint>{partial}</Hint> : null}
        {sent || open ? <ReceivedForm key={rest} debtor={r.debtor_id} amount={rest} requestId={r.id} onDone={() => { setOpen(false); onChanged(); }} /> : null}
        <ErrorText>{error}</ErrorText>
        {sent || open ? null : (
          <Row>
            <Button title={tr('Geld erhalten')} variant="secondary" onPress={() => setOpen(true)} />
            <Button title={tr('Zurückziehen')} variant="ghost" onPress={withdraw} disabled={busy} />
          </Row>
        )}
      </Card>
    );
  }

  const who = name(r.creditor_id);
  if (r.status === 'declined') return null;
  if (r.status === 'sent')
    return (
      <Card>
        <ThemedText type="smallBold">{tr('💸 Du hast {0} {1} überwiesen.', who, money2(rest))}</ThemedText>
        <Hint>{tr('{0} bestätigt noch, dass es angekommen ist.', who)}</Hint>
      </Card>
    );
  return (
    <Card>
      <ThemedText type="smallBold">{tr('💸 {0} bittet dich um {1}', who, money2(rest))}</ThemedText>
      <Hint>{r.note ? tr('Für «{0}»', r.note) : tr('Für den Ausgleich in eurer Kasse')}</Hint>
      {partial ? <Hint>{partial}</Hint> : null}
      <Hint>{tr('Überweise es wie gewohnt und tippe danach hier.')}</Hint>
      <ErrorText>{error}</ErrorText>
      <Row>
        <Button
          title={tr('Ich habe bezahlt')}
          loading={busy}
          onPress={() => run(() => supabase.rpc('mark_money_sent', { p_household_id: household!.id, p_creditor: r.creditor_id, p_amount: rest, p_request_id: r.id }))}
        />
        {received > 0 ? null : (
          <Button title={tr('Stimmt nicht')} variant="ghost" disabled={busy} onPress={() => run(() => supabase.rpc('decline_money_request', { p_id: r.id }))} />
        )}
      </Row>
    </Card>
  );
}

/** Grosse Zahl beim Ausgleich: Figur, «Ben gibt dir noch», Betrag. */
function BigAmount({ id, label, amount }: { id: string; label: string; amount: number }) {
  const { members } = useHousehold();
  const colorOf = usePersonColor(members);
  const figureOf = usePersonFigure(members);
  const name = useNames();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
      <Avatar name={name(id)} color={colorOf(id)} emoji={figureOf(id)} size={52} />
      <View style={{ flex: 1 }}>
        <ThemedText type="smallBold">{label}</ThemedText>
        <ThemedText style={{ fontSize: 34, lineHeight: 42, fontWeight: 800 }}>{money2(amount)}</ThemedText>
      </View>
    </View>
  );
}

/**
 * Eine Zahlung aus dem Ausgleich: fordern, Eingang bestätigen oder als bezahlt melden.
 * `total` (Finanzen): gross anzeigen, was insgesamt offen ist; `t.amount` ist dann der Rest, der noch nicht angefragt oder unterwegs ist.
 */
export function TransferCard({ t, month, total, children, onChanged }: { t: Transfer; month?: string; total?: number; children?: ReactNode; onChanged: () => void }) {
  const { household, members, me } = useHousehold();
  const name = useNames();
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useAction(onChanged);
  const login = (id: string) => !!members.find((m) => m.id === id)?.user_id;
  const amount = money2(t.amount);
  const partly = total !== undefined && t.amount < total;
  const nothingLeft = t.amount <= 0;

  if (t.to === me?.id)
    return (
      <Card>
        {total !== undefined ? <BigAmount id={t.from} label={tr('{0} gibt dir noch', name(t.from))} amount={total} /> : <ThemedText type="smallBold">{tr('{0} gibt dir noch {1}', name(t.from), amount)}</ThemedText>}
        {children}
        {nothingLeft ? null : open ? (
          <ReceivedForm key={t.amount} debtor={t.from} amount={t.amount} month={month} onDone={() => { setOpen(false); onChanged(); }} />
        ) : (
          <Row>
            {login(t.from) ? (
              <Button
                title={partly ? tr('{0} fordern', amount) : tr('Geld fordern')}
                loading={busy}
                onPress={() => run(() => supabase.rpc('request_money', { p_household_id: household!.id, p_debtor: t.from, p_amount: t.amount, p_month: month ?? null }))}
              />
            ) : null}
            <Button title={tr('Geld erhalten')} variant="secondary" onPress={() => setOpen(true)} />
          </Row>
        )}
        <ErrorText>{error}</ErrorText>
      </Card>
    );

  // Wer kein eigenes Konto hat, kann nicht bestätigen: dann reicht ein Tipp von jemand anderem
  const direct = !login(t.to);
  const mine = t.from === me?.id;
  return (
    <Card>
      {total !== undefined ? <BigAmount id={t.to} label={tr('Du gibst {0} noch', name(t.to))} amount={total} /> : <ThemedText type="smallBold">{mine ? tr('Du gibst {0} noch {1}', name(t.to), amount) : tr('{0} gibt {1} noch {2}', name(t.from), name(t.to), amount)}</ThemedText>}
      {children}
      <ErrorText>{error}</ErrorText>
      {(mine || direct) && !nothingLeft ? (
        <Row>
          <Button
            title={!mine ? tr('Erledigt') : partly ? tr('Ich habe {0} bezahlt', amount) : tr('Ich habe bezahlt')}
            variant="secondary"
            loading={busy}
            onPress={() =>
              run(() =>
                direct
                  ? supabase.from('settlements').insert({ household_id: household!.id, from_member: t.from, to_member: t.to, amount: t.amount, month: month ?? `${isoDate(new Date()).slice(0, 7)}-01` })
                  : supabase.rpc('mark_money_sent', { p_household_id: household!.id, p_creditor: t.to, p_amount: t.amount, p_month: month ?? null }),
              )
            }
          />
        </Row>
      ) : null}
    </Card>
  );
}

/**
 * Finanzen › Kasse, ganz oben: wer gibt wem noch wie viel, gross und mit einer Zahl pro Person
 * (Testkunden 30.12., Pascal: «Ich will nur sehen, wer wem was gibt»). Darunter, was auf eine Antwort wartet.
 */
export function MoneyCards({ plan, started, onChanged }: { plan: SettlePlan; started: boolean; onChanged: () => void }) {
  const { me } = useHousehold();
  const requests = useMoneyRequests();
  const name = useNames();
  if (requests.loading || !me) return null;
  const changed = () => {
    requests.reload();
    onChanged();
  };
  const mine = plan.transfers.filter((t) => t.from === me.id || t.to === me.id);
  const others = plan.transfers.filter((t) => t.from !== me.id && t.to !== me.id);
  const topUp = plan.topUps.find((t) => t.member_id === me.id);
  const owed = owedByMe(me.id, plan.transfers, requests.rows);
  const nobody = plan.transfers.length === 0 && plan.topUps.length === 0;
  return (
    <>
      {mine.map((t) => {
        // Runde 23 E67/E68: eine einzige Zahl, Anfragen und Unterwegs darunter
        const o = t.from === me.id ? owed.find((x) => x.to === t.to) : undefined;
        return (
          <TransferCard key={`${t.from}-${t.to}`} t={{ ...t, amount: notYetRequested(t, requests.rows) }} total={t.amount} onChanged={changed}>
            {o?.asked.map((a, i) => (
              <Hint key={i}>{a.note ? tr('davon {0} für «{1}»', money2(a.amount), a.note) : tr('davon {0} angefragt', money2(a.amount))}</Hint>
            ))}
            {o && o.onTheWay > 0 ? <Hint>{tr('{0} unterwegs, wartet auf {1}', money2(o.onTheWay), name(o.to))}</Hint> : null}
          </TransferCard>
        );
      })}
      {topUp ? (
        <Card>
          <BigAmount id={me.id} label={tr('Du zahlst noch in die Kasse')} amount={topUp.amount} />
        </Card>
      ) : null}
      {mine.length === 0 && !topUp ? (
        <Card>
          <ThemedText style={{ fontSize: 22, lineHeight: 30, fontWeight: 800 }}>
            {!started ? tr('Wer gibt wem wie viel?') : nobody ? tr('🎉 Alles ausgeglichen') : tr('Bei dir ist alles ausgeglichen')}
          </ThemedText>
          {started ? null : <Hint>{tr('Sobald ihr eine Ausgabe erfasst, steht es hier.')}</Hint>}
        </Card>
      ) : null}
      {others.length ? (
        <Card>
          {others.map((t) => (
            <ThemedText key={`${t.from}-${t.to}`} type="small">
              {tr('{0} gibt {1} noch {2}', name(t.from), name(t.to), money2(t.amount))}
            </ThemedText>
          ))}
        </Card>
      ) : null}
      {requests.rows
        // Testkunden 30.12.: «überwiesen, bestätigt noch» steht schon als «unterwegs» in der Summe
        .filter((r) => !(r.status === 'sent' && r.debtor_id === me.id && owed.some((o) => o.to === r.creditor_id && o.onTheWay > 0)))
        .map((r) => (
          <RequestCard key={r.id} r={r} onChanged={changed} />
        ))}
    </>
  );
}

// ---------- Startseite ----------

const REPORT_SEEN = 'kasse:bilanz-gesehen';
function readSeen(): string | null {
  try {
    return globalThis.localStorage?.getItem(personKey(REPORT_SEEN)) ?? null;
  } catch {
    return null;
  }
}
/** Bilanz dieses Monats angesehen: der Hinweis auf Start verschwindet. */
export function markReportSeen(month: string) {
  try {
    if ((readSeen() ?? '') < month) globalThis.localStorage?.setItem(personKey(REPORT_SEEN), month);
  } catch {
    // nicht speicherbar: Hinweis bleibt bis zum 10. stehen
  }
}

/** Hinweise für Start: Forderungen an mich, Zahlungen zum Bestätigen, neue Monatsbilanz (1. bis 10.). */
export function useMoneyNotices(): { key: string; emoji: string; text: string; month?: string }[] {
  const { household, me } = useHousehold();
  const name = useNames();
  const active = !!household?.enabled_modules.includes('savings') && !!me?.user_id;
  const requests = useMoneyRequests();
  const [report, setReport] = useState<string | null>(null);
  const month = freshReport(isoDate(new Date()));
  const householdId = household?.id;
  useEffect(() => {
    if (!active || !month || !householdId || (readSeen() ?? '') >= month) return;
    let alive = true;
    supabase
      .from('household_expenses')
      .select('id')
      .eq('household_id', householdId)
      .gte('spent_on', month)
      .lte('spent_on', monthEnd(month))
      .limit(1)
      .then(({ data }) => alive && setReport(data?.length ? month : null));
    return () => {
      alive = false;
    };
  }, [active, month, householdId]);
  if (!active || !me) return [];
  const out: { key: string; emoji: string; text: string; month?: string }[] = [];
  for (const r of requests.rows) {
    const amount = money2(requestRest(r));
    if (r.debtor_id === me.id && r.status === 'open') out.push({ key: r.id, emoji: '💸', text: tr('{0} bittet dich um {1}', name(r.creditor_id), amount) + (r.note ? `: ${r.note}` : '') });
    if (r.creditor_id === me.id && r.status === 'sent') out.push({ key: r.id, emoji: '💸', text: tr('{0} hat dir {1} überwiesen. Angekommen?', name(r.debtor_id), amount) });
  }
  if (report && (readSeen() ?? '') < report) out.push({ key: 'report', emoji: '🧾', text: tr('Die Bilanz für {0} ist da', monthLabel(report)), month: report });
  return out;
}

