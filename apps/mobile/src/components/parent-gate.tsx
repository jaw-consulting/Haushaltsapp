import { useState } from 'react';
import { tr } from '@/i18n';

import { Button, Card, ErrorText, Field, Hint } from '@/components/ui';
import { ThemedText } from '@/components/themed-text';
import { markParentOk, parentQuestion } from '@/lib/kid-lock';

/** Auftrag 23 (K2): Eltern-Prüfung mit Rechenaufgabe, bevor Kinder in den Eltern-Bereich kommen. */
export function ParentGate({ onPass, onCancel }: { onPass: () => void; onCancel?: () => void }) {
  const [q, setQ] = useState(() => parentQuestion());
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);

  function check() {
    if (Number(value.trim()) === q.answer) {
      markParentOk();
      onPass();
      return;
    }
    setError(tr('Leider falsch. Neue Aufgabe.'));
    setValue('');
    setQ(parentQuestion());
  }

  return (
    <Card>
      <ThemedText type="subtitle">{tr('Nur für Eltern')}</ThemedText>
      <Hint>{tr('Bitte rechne: {0} × {1}', q.a, q.b)}</Hint>
      <Field
        label={tr('Ergebnis')}
        value={value}
        onChangeText={setValue}
        keyboardType="number-pad"
        inputMode="numeric"
        onSubmitEditing={check}
        autoFocus
      />
      <ErrorText>{error}</ErrorText>
      <Button title={tr('Weiter')} onPress={check} disabled={!value.trim()} />
      {onCancel ? <Button title={tr('Abbrechen')} variant="secondary" onPress={onCancel} /> : null}
    </Card>
  );
}
