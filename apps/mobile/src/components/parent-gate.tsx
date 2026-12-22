import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { tr } from '@/i18n';

import { Button, Card, ErrorText, Hint } from '@/components/ui';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { markParentOk } from '@/lib/kid-lock';
import { pickQuiz, QUIZ_NEEDED, quizPassed, quizWait, quizWrong } from '@/lib/parent-quiz';

/** K2: Eltern-Prüfung mit Fremdwörtern, bevor Kinder in den Eltern-Bereich kommen. Nur antippen, kein Rechnen. */
export function ParentGate({ onPass, onCancel }: { onPass: () => void; onCancel?: () => void }) {
  const [quiz, setQuiz] = useState(() => pickQuiz(null));
  const [right, setRight] = useState(0);
  const [wait, setWait] = useState(() => quizWait());
  const waiting = wait > 0;

  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setWait(quizWait()), 500);
    return () => clearInterval(t);
  }, [waiting]);

  function answer(o: string) {
    if (o !== quiz.right) {
      quizWrong();
      setWait(quizWait());
      setRight(0);
    } else if (right + 1 >= QUIZ_NEEDED) {
      quizPassed();
      markParentOk();
      onPass();
      return;
    } else {
      setRight(right + 1);
    }
    setQuiz(pickQuiz(quiz.q));
  }

  return (
    <Card>
      <ThemedText type="subtitle">{tr('Nur für Eltern')}</ThemedText>
      {waiting ? (
        <ErrorText>{tr('Leider falsch. Neue Frage in {0} Sekunden.', wait)}</ErrorText>
      ) : (
        <>
          <Hint>{tr('Frage {0} von {1}', right + 1, QUIZ_NEEDED)}</Hint>
          <ThemedText type="smallBold">{quiz.q}</ThemedText>
          <View style={{ gap: Spacing.two }}>
            {quiz.options.map((o) => (
              <Button key={`${quiz.q}${o}`} title={o} variant="secondary" onPress={() => answer(o)} />
            ))}
          </View>
        </>
      )}
      {onCancel ? <Button title={tr('Abbrechen')} variant="ghost" onPress={onCancel} /> : null}
    </Card>
  );
}
