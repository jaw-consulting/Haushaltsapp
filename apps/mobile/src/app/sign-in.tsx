import { SignInForm } from '@/components/sign-in-form';
import { Hint, Screen, Title } from '@/components/ui';

export default function SignIn() {
  return (
    <Screen>
      <Title>Willkommen</Title>
      <Hint>Plant Ämtli, Projekte und Sparziele gemeinsam als Haushalt.</Hint>
      <SignInForm />
    </Screen>
  );
}
