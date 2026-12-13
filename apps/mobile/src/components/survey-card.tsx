import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button, Card, Hint } from '@/components/ui';
import { Spacing } from '@/constants/theme';
import { t } from '@/i18n';
import { supabase } from '@/lib/supabase';

/** In-App-Frage nach 4 Wochen (spec 9): einmalig, überspringbar, Antwort ohne Personenbezug. */
export function SurveyCard() {
  const [due, setDue] = useState(false);
  const [thanks, setThanks] = useState(false);

  useEffect(() => {
    let alive = true;
    supabase.rpc('survey_due').then(({ data }) => alive && setDue(data === true));
    return () => {
      alive = false;
    };
  }, []);

  async function answer(score: number | null) {
    setDue(false);
    await supabase.rpc('answer_survey', { p_score: score });
    if (score !== null) setThanks(true);
  }

  if (thanks) {
    return (
      <Card>
        <Hint>{t('survey.thanks')}</Hint>
      </Card>
    );
  }
  if (!due) return null;
  return (
    <Card>
      <ThemedText type="smallBold">{t('survey.title')}</ThemedText>
      <ThemedText>{t('survey.question')}</ThemedText>
      <View style={{ flexDirection: 'row', gap: Spacing.one }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <View key={n} style={{ flex: 1 }}>
            <Button title={String(n)} variant="secondary" onPress={() => answer(n)} />
          </View>
        ))}
      </View>
      <Hint>{t('survey.scale')}</Hint>
      <Button title={t('survey.skip')} variant="secondary" onPress={() => answer(null)} />
    </Card>
  );
}
