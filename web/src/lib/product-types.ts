import type { Activity } from './plans';
import type { Budget, DayMode, Energy, Place } from './local-planner';
export type MustDo = { title: string; duration_minutes: number };
export type PlanEngine = 'curated' | 'ai';
export type Preferences = { day_type: DayMode; energy: Energy; budget: Budget; place: Place; must_dos: MustDo[] };
export type Item = Activity & { id: string; locked: boolean; status: 'pending' | 'done' | 'skipped' };
export type Feedback = { fit: number; energy: number; reuse: boolean; completedItemIds?: string[]; changes?: string; submittedAt?: number };
export type Session = {
  id: string; createdAt: number; mode: DayMode; start: string; end: string;
  source: 'curated' | 'ai'; phase: 'review' | 'running' | 'complete';
  items: Item[]; priorities: string; budget: Budget; energy: Energy; place?: Place; mustDos?: MustDo[];
  excludedTitles?: string[]; feedback?: Feedback; updatedAt?: number;
  activeItemId?: string; timerStartedAt?: number; timerElapsedMs?: number; reminders?: boolean;
};
export type SavedPlan = { id: string; schema_version: 1; session: Session; revision: number; created_at: string; updated_at: string };
export type Personalization = { favorite_titles: string[]; avoided_titles: string[]; feedback_notes: string[]; preferred_day_type: DayMode | null; feedback_count: number };
export type Me = { profile: { user_id: string; display_name: string; preferences: Preferences; personalization_enabled: boolean; learning_reset_at: string | null; revision: number; updated_at: string }; personalization: Personalization };
export const EMPTY_SIGNALS: Personalization = { favorite_titles: [], avoided_titles: [], feedback_notes: [], preferred_day_type: null, feedback_count: 0 };
