import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { Chips } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Hint, Screen, Title } from '@/components/ui';
import { getLang, tr } from '@/i18n';
import { openStripe, useAbo, WEB_SALES } from '@/lib/abo';
import { formatDate } from '@/lib/format';
import { ULTRA_PRICE } from '@/lib/ultra';
import { useHousehold } from '@/providers/household';

/** Web-Verkauf von Ultra (Verkaufsplan, Tab «Web-Verkauf»). Ohne WEB_SALES nur Anzeige, kein Kauf. */
export default function AboScreen() {
  const { kauf } = useLocalSearchParams<{ kauf?: string }>();
  const { household, me } = useHousehold();
  const { abo, loading, reload } = useAbo(household?.id);
  const [billing, setBilling] = useState<'month' | 'year'>('month');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waited, setWaited] = useState(0);
  const adult = !!me?.user_id;

  // Nach der Bezahlseite: freigeschaltet wird erst durch die Meldung von Stripe, darum kurz nachfragen (max. 1 Minute)
  useEffect(() => {
    if (kauf !== 'ok' || abo || waited >= 20) return;
    const t = setTimeout(() => {
      reload();
      setWaited((w) => w + 1);
    }, 3000);
    return () => clearTimeout(t);
  }, [kauf, abo, waited, reload]);

  const start = async () => {
    if (!household) return;
    setBusy(true);
    setError(null);
    const err = await openStripe('abo-start', { household_id: household.id, product: 'ultra', billing, locale: getLang() });
    setBusy(false);
    if (err) setError(err);
  };
  const manage = async () => {
    if (!household) return;
    setBusy(true);
    setError(null);
    const err = await openStripe('abo-verwalten', { household_id: household.id });
    setBusy(false);
    if (err) setError(err);
  };

  const until = abo?.period_end ? formatDate(abo.period_end) : '';
  return (
    <Screen>
      <Title>{tr('Haushalt Ultra')}</Title>
      {kauf === 'abbruch' && !abo ? <Hint>{tr('Kein Abo abgeschlossen, es wurde nichts abgebucht.')}</Hint> : null}
      {kauf === 'ok' && !abo ? <Hint>{tr('Deine Zahlung wird bestätigt. Das dauert meist nur einen Moment.')}</Hint> : null}

      {abo ? (
        <Card>
          {abo.status === 'active' && !abo.cancel_at_period_end ? (
            <ThemedText type="smallBold">{tr('Ultra ist aktiv. Tippe auf das Mikrofon und sag, was ansteht.')}</ThemedText>
          ) : null}
          {abo.cancel_at_period_end ? <ThemedText type="smallBold">{tr('Gekündigt. Ultra läuft noch bis {0}.', until)}</ThemedText> : null}
          {abo.status === 'past_due' && abo.mine ? (
            <ErrorText>{tr('Die letzte Zahlung hat nicht geklappt. Bitte prüfe dein Zahlungsmittel bis {0}.', until)}</ErrorText>
          ) : null}
          <Hint>{abo.billing === 'year' ? ULTRA_PRICE.yearly : ULTRA_PRICE.monthly}</Hint>
          {until && !abo.cancel_at_period_end ? <Hint>{tr('Nächste Zahlung am {0}', until)}</Hint> : null}
          <Hint>{abo.mine ? tr('Du bezahlst das Abo.') : tr('{0} bezahlt das Abo.', abo.payer ?? tr('Ein ehemaliges Mitglied'))}</Hint>
          {abo.mine ? <Button title={tr('Abo verwalten')} variant="secondary" onPress={manage} loading={busy} /> : null}
        </Card>
      ) : loading ? null : (
        <Card>
          <ThemedText>{tr('Alles aus Plus, dazu die App mit der Stimme steuern: Ämtli, Einkauf und mehr. Die KI versteht auch lange Sätze.')}</ThemedText>
          <Chips<'month' | 'year'>
            options={[
              { key: 'month', label: ULTRA_PRICE.monthly },
              { key: 'year', label: ULTRA_PRICE.yearly },
            ]}
            value={billing}
            onChange={setBilling}
          />
          <Hint>
            {billing === 'month'
              ? tr('CHF 7.90 pro Monat, verlängert sich automatisch. Jederzeit auf das Ende der Laufzeit kündbar.')
              : tr('CHF 79 pro Jahr, verlängert sich automatisch. Jederzeit auf das Ende der Laufzeit kündbar.')}
          </Hint>
          {WEB_SALES && adult ? (
            <Button title={tr('Kostenpflichtig abonnieren')} onPress={start} loading={busy} />
          ) : (
            <Hint>{adult ? tr('Den Kauf schalten wir bald frei.') : tr('Das Abo schliesst eine erwachsene Person mit Konto ab.')}</Hint>
          )}
          <Hint>{tr('Bezahlt wird auf einer sicheren Seite von Stripe, mit TWINT oder Karte. Ein Abo gilt für alle im Haushalt.')}</Hint>
        </Card>
      )}
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Fertig')} variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />
    </Screen>
  );
}
