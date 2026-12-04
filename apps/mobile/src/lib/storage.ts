// Native: localStorage-Ersatz auf Basis von SQLite (empfohlen von Supabase für Expo)
import 'expo-sqlite/localStorage/install';

export const authStorage = globalThis.localStorage;
