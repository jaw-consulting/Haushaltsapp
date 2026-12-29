import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

import { authStorage } from './storage';

import type { ModuleKey } from './modules';
import type { Assignment, Category, Effort, RepeatUnit } from './tasks';
import type { HouseholdProfile } from './library';
import type { HouseholdType } from './templates';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  throw new Error('EXPO_PUBLIC_SUPABASE_URL und EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY fehlen (.env, siehe .env.example).');
}

export const supabase = createClient(url, key, {
  auth: {
    storage: authStorage,
    autoRefreshToken: true,
    persistSession: true,
    // Web: Link aus "Passwort vergessen" / E-Mail-Bestätigung meldet direkt an
    detectSessionInUrl: Platform.OS === 'web',
  },
});

// Token nur erneuern, solange die App im Vordergrund ist (Empfehlung von Supabase für React Native)
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

export type Household = {
  id: string;
  name: string;
  enabled_modules: ModuleKey[];
  household_type: HouseholdType | null;
  /** H2: Antworten der Einrichtungsfragen */
  profile: HouseholdProfile | null;
  created_at: string;
  plus_until: string;
  plus_source: 'trial' | 'store' | 'gift';
};

export type Member = {
  id: string;
  household_id: string;
  user_id: string | null;
  display_name: string;
  role: 'admin' | 'member';
  share_weight: number;
  /** Nutzertest R9 E30: Person ohne Login, aber erwachsen (kein Kind) */
  is_adult?: boolean;
  /** Figur (Emoji): Kinder wählen ihr Tier im Kindermodus, Erwachsene in den Einstellungen (Richtung A). */
  avatar?: string | null;
  created_at: string;
};

export type Task = {
  phase_id?: string | null;
  /** E-A: Raum; null = aus Bereich und Titel abgeleitet */
  room?: string | null;
  id: string;
  household_id: string;
  module: 'chores' | 'renovation';
  project_id: string | null;
  title: string;
  category: Category;
  effort: Effort;
  /** spec 24: 1 = wichtig, 2 = normal, 3 = kann warten; null = Vorschlag aus lib/priority.ts */
  priority?: number | null;
  assignment: Assignment;
  assignee_id: string | null;
  area_id: string | null;
  rotation_ids: string[];
  repeat_unit: RepeatUnit;
  repeat_every: number;
  /** Auftrag 19: Wochentage bei wöchentlich (ISO 1 = Mo … 7 = So); null = egal */
  repeat_weekdays?: number[] | null;
  /** Monate (1–12), in denen das Ämtli fällig sein kann; null = ganzjährig */
  season_months: number[] | null;
  due_on: string | null;
  stand_in_for: string | null;
  swap_offered_by: string | null;
  done_at: string | null;
  archived_at: string | null;
  created_by: string | null;
  created_at: string;
};

export type Area = { id: string; household_id: string; name: string; member_id: string | null };

export type Completion = {
  id: string;
  task_id: string;
  member_id: string | null;
  recorded_by: string | null;
  points: number;
  completed_at: string;
};

export type Thanks = { id: string; completion_id: string | null; member_id: string };

export type Comment = { id: string; task_id: string; member_id: string | null; body: string; created_at: string };

export type ShoppingList = { id: string; household_id: string; name: string; created_at: string };

export type ShoppingItem = {
  id: string;
  household_id: string;
  list_id?: string | null;
  title: string;
  note: string | null;
  /** Foto im privaten Bucket, <haushalt>/einkauf/<id>.jpg */
  photo_path: string | null;
  /** Bereich «Online» statt Laden */
  online: boolean;
  /** Link zum Produkt im Shop */
  link: string | null;
  /** «Ich hole es»: wer das übernimmt */
  claimed_by: string | null;
  /** Laden, nach dem die Liste geordnet wird, z. B. Migros */
  store: string | null;
  /** W1: erwarteter Liefertag bei Online-Einkäufen, erscheint in «Woche» */
  delivery_on?: string | null;
  checked_at: string | null;
  checked_by: string | null;
  created_at: string;
};

export type Absence = { id: string; member_id: string; starts_on: string; ends_on: string; reason: string | null };

export const TASK_COLUMNS =
  'id, household_id, module, project_id, title, category, effort, priority, assignment, assignee_id, area_id, rotation_ids, repeat_unit, repeat_every, repeat_weekdays, season_months, due_on, stand_in_for, swap_offered_by, done_at, archived_at, created_by, created_at, room';

export type Project = {
  id: string;
  household_id: string;
  title: string;
  description: string | null;
  category: import('./planner').ProjectCategory;
  status: import('./projects').ProjectStatus;
  owner_id: string | null;
  starts_on: string | null;
  due_on: string | null;
  budget: number | null;
  currency: string;
  archived_at: string | null;
  created_at: string;
};

export type ProjectSummary = {
  project_id: string;
  offered: number;
  spent: number;
  open_tasks: number;
  done_tasks: number;
  next_due: string | null;
};

export type Expense = {
  id: string;
  project_id: string;
  kind: import('./projects').ExpenseKind;
  title: string;
  amount: number;
  spent_on: string;
  contact_id: string | null;
  paid: boolean;
};

export type Contact = {
  id: string;
  household_id: string;
  name: string;
  trade: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
};

export type Attachment = {
  id: string;
  project_id: string;
  expense_id: string | null;
  storage_path: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  kind?: 'file' | 'plan' | 'photo';
  caption?: string | null;
};
export const ATTACHMENT_COLUMNS = 'id, project_id, expense_id, storage_path, file_name, mime_type, size_bytes, created_at, kind, caption';

export const PROJECT_COLUMNS =
  'id, household_id, title, description, category, status, owner_id, starts_on, due_on, budget, currency, archived_at, created_at';

export type SavingsGoal = {
  id: string;
  household_id: string;
  title: string;
  target_amount: number;
  target_date: string | null;
  currency: string;
  archived_at: string | null;
  created_at: string;
};
export type SavingsDeposit = {
  id: string;
  goal_id: string;
  amount: number;
  member_id: string | null;
  deposited_on: string;
  note: string | null;
};
export type SavingsMilestone = { goal_id: string; percent: number; reached_at: string };
export type SavingsSummary = {
  goal_id: string;
  saved: number;
  progress: number;
  per_month_needed: number | null;
  last_milestone: number | null;
};
export const GOAL_COLUMNS = 'id, household_id, title, target_amount, target_date, currency, archived_at, created_at';

// Auftrag 14: Haushaltskasse
export type CashPlan = { household_id: string; member_id: string; amount: number };
export const CASH_PLAN_COLUMNS = 'household_id, member_id, amount';

export type CashDeposit = { id: string; member_id: string; amount: number; month: string; deposited_on: string };
export const CASH_DEPOSIT_COLUMNS = 'id, member_id, amount, month, deposited_on';

export type HouseholdExpense = {
  id: string;
  title: string;
  category: string;
  amount: number;
  spent_on: string;
  paid_by: string | null;
  split_mode: 'equal' | 'percent' | 'amount' | 'treat';
  shop: string | null;
  receipt_path: string | null;
  recurring_id: string | null;
  project_expense_id: string | null;
  created_at: string;
};
export const HOUSEHOLD_EXPENSE_COLUMNS =
  'id, title, category, amount, spent_on, paid_by, split_mode, shop, receipt_path, recurring_id, project_expense_id, created_at';

export type ExpenseShare = { expense_id: string; member_id: string; amount: number };

export type Settlement = { id: string; from_member: string; to_member: string; amount: number; month: string | null; settled_on: string; created_by: string | null };
export const SETTLEMENT_COLUMNS = 'id, from_member, to_member, amount, month, settled_on, created_by';

/** spec 37: Geld fordern. Sichtbar nur für die zwei Beteiligten. */
export type MoneyRequest = {
  id: string;
  creditor_id: string;
  debtor_id: string;
  amount: number;
  received: number;
  note: string | null;
  status: 'open' | 'sent' | 'paid' | 'declined';
  month: string;
  expense_id: string | null;
  created_at: string;
};
export const MONEY_REQUEST_COLUMNS = 'id, creditor_id, debtor_id, amount, received, note, status, month, expense_id, created_at';

export type RecurringExpense = {
  id: string;
  title: string;
  category: string;
  amount: number;
  paid_by: string | null;
  split_mode: 'equal' | 'percent' | 'amount';
  split: { member_id: string; value: number }[];
  every_months: number;
  next_on: string;
  ask_amount: boolean;
  active: boolean;
};
export const VEHICLE_COLUMNS = 'id, name, drive, plate, monthly_budget, home_kwh_price, share_to_kasse, archived_at';
export const VEHICLE_COST_COLUMNS =
  'id, vehicle_id, kind, amount, spent_on, odometer, kwh, liters, charge_place, business, note, receipt_path, paid_by, household_expense_id';
export const VEHICLE_TRIP_COLUMNS = 'id, vehicle_id, trip_on, km, purpose, business';
export const RECURRING_COLUMNS = 'id, title, category, amount, paid_by, split_mode, split, every_months, next_on, ask_amount, active';
