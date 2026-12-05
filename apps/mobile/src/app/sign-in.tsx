import { SignInForm } from '@/components/sign-in-form';
import { Hint, Screen, Title } from '@/components/ui';
import { tr } from '@/i18n';

export default function SignIn() {
  return (
    <Screen>
      <Title>{tr('Willkommen')}</Title>
      <Hint>{tr('Plant Ämtli, Projekte und Sparziele gemeinsam als Haushalt.')}</Hint>
      <SignInForm />
    </Screen>
  );
}
