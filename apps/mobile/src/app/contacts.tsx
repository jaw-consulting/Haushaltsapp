import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { tr } from '@/i18n';

import { CheckCircle, SectionTitle } from '@/components/controls';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, ErrorText, Field, Hint, Screen } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { useLive } from '@/hooks/use-live';
import { friendlyError } from '@/lib/errors';
import { supabase, type Contact } from '@/lib/supabase';
import { useHousehold } from '@/providers/household';

/** F12: Handwerker-Kontakte. Mit projectId: Kontakte mit dem Projekt verknüpfen. */
export default function Contacts() {
  const { projectId } = useLocalSearchParams<{ projectId?: string }>();
  const { household } = useHousehold();
  const contacts = useLive<Contact>('contacts', 'id, household_id, name, trade, phone, email, notes', (q) => q.order('name'));
  const links = useLive<{ contact_id: string }>('project_contacts', 'contact_id', (q) => (projectId ? q.eq('project_id', projectId) : q.limit(0)), [projectId]);
  const [name, setName] = useState('');
  const [trade, setTrade] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function add() {
    if (!household || !name.trim()) return;
    const { data, error } = await supabase
      .from('contacts')
      .insert({ household_id: household.id, name: name.trim(), trade: trade.trim() || null, phone: phone.trim() || null, email: email.trim() || null })
      .select('id')
      .single();
    if (error) return setError(friendlyError(error));
    if (projectId) await supabase.from('project_contacts').insert({ household_id: household.id, project_id: projectId, contact_id: (data as { id: string }).id });
    setName('');
    setTrade('');
    setPhone('');
    setEmail('');
    contacts.reload();
    links.reload();
  }

  async function toggleLink(c: Contact) {
    if (!household || !projectId) return;
    if (links.rows.some((l) => l.contact_id === c.id)) await supabase.from('project_contacts').delete().eq('project_id', projectId).eq('contact_id', c.id);
    else await supabase.from('project_contacts').insert({ household_id: household.id, project_id: projectId, contact_id: c.id });
    links.reload();
  }

  async function remove(c: Contact) {
    await supabase.from('contacts').delete().eq('id', c.id);
    contacts.reload();
  }

  return (
    <Screen>
      {projectId ? <Hint>{tr('Tippe auf den Kreis, um einen Kontakt mit dem Projekt zu verknüpfen.')}</Hint> : null}
      {contacts.rows.map((c) => (
        <Card key={c.id}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.three }}>
            {projectId ? <CheckCircle checked={links.rows.some((l) => l.contact_id === c.id)} onPress={() => toggleLink(c)} label={tr('{0} verknüpfen', c.name)} /> : null}
            <View style={{ flex: 1 }}>
              <ThemedText type="smallBold">{c.name}</ThemedText>
              <Hint>{[c.trade, c.phone, c.email].filter(Boolean).join(' · ')}</Hint>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: Spacing.two }}>
            {c.phone ? <Button title={tr('Anrufen')} variant="secondary" onPress={() => Linking.openURL(`tel:${c.phone}`)} /> : null}
            {!projectId ? <Button title={tr('Löschen')} variant="danger" onPress={() => remove(c)} /> : null}
          </View>
        </Card>
      ))}
      <SectionTitle>{tr('Neuer Kontakt')}</SectionTitle>
      <Field label={tr('Name oder Firma')} value={name} onChangeText={setName} maxLength={80} />
      <Field label={tr('Fachgebiet')} value={trade} onChangeText={setTrade} placeholder={tr('z. B. Elektriker')} maxLength={60} />
      <Field label={tr('Telefon')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" maxLength={40} />
      <Field label={tr('E-Mail')} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" maxLength={120} />
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Hinzufügen')} onPress={add} disabled={!name.trim()} />
    </Screen>
  );
}
