import { router } from 'expo-router';
import { useState } from 'react';

import { Chips } from '@/components/controls';
import { Button, Card, ErrorText, Hint, Screen, Title } from '@/components/ui';
import { friendlyError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

/** S2: Haushalt verlassen. Die letzte Admin-Person übergibt zuerst, die letzte Person mit Konto löscht stattdessen. */
export default function Leave() {
  const { household, members, me, refresh } = useHousehold();
  const [newAdmin, setNewAdmin] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!household || !me) return null;

  const others = members.filter((m) => m.id !== me.id && m.user_id);
  const mustHandOver = me.role === 'admin' && !members.some((m) => m.id !== me.id && m.role === 'admin');

  async function leave() {
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc('leave_household', { p_household_id: household!.id, p_new_admin: mustHandOver ? newAdmin : null });
    setBusy(false);
    if (error) return setError(friendlyError(error));
    await refresh();
    router.replace('/');
  }

  if (others.length === 0) {
    return (
      <Screen>
        <Title>Du bist die letzte Person mit Konto</Title>
        <Hint>Ohne dich kann niemand mehr auf «{household.name}» zugreifen. Du kannst den Haushalt stattdessen löschen.</Hint>
        {me.role === 'admin' ? <Button title="Haushalt löschen" variant="danger" onPress={() => router.replace('/delete-household')} /> : null}
      </Screen>
    );
  }

  return (
    <Screen>
      <Title>{`«${household.name}» verlassen`}</Title>
      <Card>
        <Hint>Deine festen Ämtli und Ressorts gehen an eine Admin-Person, Rotationen laufen ohne dich weiter.</Hint>
        <Hint>Dein bisheriger Verlauf und deine Einzahlungen bleiben im Haushalt, angezeigt als «Ehemaliges Mitglied».</Hint>
      </Card>
      {mustHandOver ? (
        <>
          <Hint>Du bist die einzige Admin-Person. Wer übernimmt?</Hint>
          <Chips options={others.map((m) => ({ key: m.id, label: m.display_name }))} value={newAdmin} onChange={setNewAdmin} />
        </>
      ) : null}
      <ErrorText>{error}</ErrorText>
      <Button title="Haushalt verlassen" variant="danger" loading={busy} disabled={mustHandOver && !newAdmin} onPress={leave} />
    </Screen>
  );
}
