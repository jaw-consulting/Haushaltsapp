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
  created_at: string;
};

export type Task = {
  phase_id?: string | null;
  id: string;
  household_id: string;
  module: 'chores' | 'renovation';
  project_id: string | null;
  title: string;
  category: Category;
  effort: Effort;
  assignment: Assignment;
  assignee_id: string | null;
  area_id: string | null;
  rotation_ids: string[];
  repeat_unit: RepeatUnit;
  repeat_every: number;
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

export type Thanks = { id: string; completion_id: string; member_id: string };

export type Comment = { id: string; task_id: string; member_id: string | null; body: string; created_at: string };

export type ShoppingList = { id: string; household_id: string; name: string; created_at: string };

export type ShoppingItem = {
  id: string;
  household_id: string;
  list_id?: string | null;
  title: string;
  note: string | null;
  checked_at: string | null;
  checked_by: string | null;
  created_at: string;
};

export type Absence = { id: string; member_id: string; starts_on: string; ends_on: string; reason: string | null };

export const TASK_COLUMNS =
  'id, household_id, module, project_id, title, category, effort, assignment, assignee_id, area_id, rotation_ids, repeat_unit, repeat_every, season_months, due_on, stand_in_for, swap_offered_by, done_at, archived_at, created_by, created_at';

export type Project = {
  id: string;
  household_id: string;
  title: string;
  description: string | null;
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

export type Contact = { id: string; household_id: string; name: string; trade: string | null; phone: string | null; email: string | null; notes: string | null };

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

export const PROJECT_COLUMNS = 'id, household_id, title, description, status, owner_id, starts_on, due_on, budget, currency, archived_at, created_at';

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
export type SavingsDeposit = { id: string; goal_id: string; amount: number; member_id: string | null; deposited_on: string; note: string | null };
export type SavingsMilestone = { goal_id: string; percent: number; reached_at: string };
export type SavingsSummary = { goal_id: string; saved: number; progress: number; per_month_needed: number | null; last_milestone: number | null };
export const GOAL_COLUMNS = 'id, household_id, title, target_amount, target_date, currency, archived_at, created_at';
