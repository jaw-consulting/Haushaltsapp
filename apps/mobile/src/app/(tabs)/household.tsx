import { Redirect } from 'expo-router';

/** Früher "Mehr". Seit spec 20 (D10) liegt alles auf dem Dashboard «Start» und unter Einstellungen. */
export default function More() {
  return <Redirect href="/" />;
}
