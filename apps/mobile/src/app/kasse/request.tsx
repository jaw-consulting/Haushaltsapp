import { useState } from 'react';
import { tr } from '@/i18n';

import { usePersonFigure } from '@/components/avatar';
import { Chips, SectionTitle } from '@/components/controls';
import { useKasse } from '@/components/kasse-bits';
import { useMoneyRequests } from '@/components/money-bits';
import { Button, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { inKasse, money2, notYetRequested, settleUp } from '@/lib/kasse';
import { goBack } from '@/lib/nav';
import { parseMoney } from '@/lib/projects';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

/** spec 37: Geld fordern. Entweder den offenen Ausgleich oder einen neuen Betrag, der gleich in der Kasse verbucht wird. */
export default function RequestScreen() {
  const { household, members, me } = useHousehold();
  const others = members.filter((m) => inKasse(m) && m.id !== me?.id);
  const figureOf = usePersonFigure(members);
  const { total } = useKasse();
  const requests = useMoneyRequests();
  const [picked, setPicked] = useState<string | null>(others.length === 1 ? others[0].id : null);
  const [kind, setKind] = useState<'balance' | 'new' | null>(null);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const person = others.find((m) => m.id === picked);
  const transfer = settleUp(total).transfers.find((t) => t.from === picked && t.to === me?.id);
  const open = transfer ? notYetRequested(transfer, requests.rows) : 0;
  const isNew = open <= 0 || kind === 'new';
  const amount = isNew ? parseMoney(text) : open;

  async function send() {
    if (!household || !picked || !amount) return;
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('request_money', {
      p_household_id: household.id,
      p_debtor: picked,
      p_amount: amount,
      p_note: isNew ? note.trim() : null,
      p_new: isNew,
    });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    goBack();
  }

  return (
    <Screen>
      <SectionTitle>{tr('Von wem?')}</SectionTitle>
      <Chips options={others.map((m) => ({ key: m.id, label: `${figureOf(m.id) ?? ''} ${m.display_name}`.trim() }))} value={picked} onChange={setPicked} />
      {others.length === 0 ? <Hint>{tr('Dafür braucht es eine zweite erwachsene Person im Haushalt.')}</Hint> : null}
      {open > 0 ? (
        <>
          <SectionTitle>{tr('Was?')}</SectionTitle>
          <Chips
            options={[
              { key: 'balance' as const, label: tr('Offen in der Kasse: {0}', money2(open)) },
              { key: 'new' as const, label: tr('Etwas Neues') },
            ]}
            value={isNew ? 'new' : 'balance'}
            onChange={setKind}
          />
        </>
      ) : null}
      {isNew ? (
        <>
          <Field label={tr('Betrag in CHF')} size="large" value={text} onChangeText={setText} keyboardType="decimal-pad" placeholder="0.00" />
          <Field label={tr('Wofür?')} value={note} onChangeText={setNote} placeholder={tr('z. B. Kinobillett')} maxLength={80} />
          <Hint>{tr('Der Betrag kommt gleich in die Kasse, damit eure Bilanz stimmt.')}</Hint>
        </>
      ) : null}
      {person && !person.user_id ? (
        <Hint>{tr('{0} hat kein eigenes Konto und sieht die Anfrage nicht. Du kannst den Eingang trotzdem bestätigen.', person.display_name)}</Hint>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button title={amount ? tr('{0} fordern', money2(amount)) : tr('Geld fordern')} onPress={send} loading={busy} disabled={!picked || !amount || (isNew && !note.trim())} />
    </Screen>
  );
}
