/**
 * Texte Deutsch (Schweiz). Kein ß, "Ämtli", CHF. Neue Texte kommen hierher; FR/EN ergänzen später
 * dieselben Schlüssel in fr-CH.ts / en.ts. Fehlt ein Schlüssel, gilt Deutsch.
 */
export const deCH = {
  'tab.today': 'Heute',
  'tab.tasks': 'Ämtli',
  'tab.projects': 'Bau',
  'tab.savings': 'Sparen',
  'tab.shopping': 'Einkauf',
  'tab.household': 'Haushalt',
  'common.cancel': 'Abbrechen',
  'common.save': 'Speichern',
  'common.delete': 'Löschen',
  'common.close': 'Schliessen',
  'common.formerMember': 'Ehemaliges Mitglied',
  'common.today': 'Heute',
  'survey.title': 'Kurze Frage',
  'survey.question': 'Gibt es bei euch weniger Diskussionen über den Haushalt?',
  'survey.scale': '1 = gar nicht, 5 = viel weniger',
  'survey.skip': 'Überspringen',
  'survey.thanks': 'Danke für deine Antwort!',
} as const;

export type TextKey = keyof typeof deCH;
