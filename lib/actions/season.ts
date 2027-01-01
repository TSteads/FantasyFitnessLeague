'use server';

import { redirect } from 'next/navigation';
import { type ActionState, call, number, text } from './run';

const id = (f: FormData) => text(f, 'id');

export const saveSeason = async (_: ActionState, f: FormData) => call('save_season', {
  p_league: text(f, 'league'), p_season: text(f, 'season') || null, p_name: text(f, 'name'), p_weeks: number(f, 'weeks'), p_start_date: text(f, 'start_date') || null,
  p_start_time: text(f, 'start_time') || null, p_deadline_day: number(f, 'deadline_day'), p_deadline_time: text(f, 'deadline_time') || null,
  p_late_hours: number(f, 'late_hours'), p_review_weeks: number(f, 'review_weeks'),
}, text(f, 'season') ? 'Season saved' : 'Season created. Players can now set their goals.');
export const generateFixtures = async (_: ActionState, f: FormData) => call('generate_fixtures', { p_season: id(f) }, 'Fixtures generated');
export const startSeason = async (_: ActionState, f: FormData) => call('start_season', { p_season: id(f) }, 'The season has started');
export const endSeason = async (_: ActionState, f: FormData) => call('end_season', { p_season: id(f) }, 'The season has ended');
export const cancelSeason = async (_: ActionState, f: FormData) => call('cancel_season', { p_season: id(f) }, 'Season deleted');
export const archiveSeason = async (_: ActionState, f: FormData) => call('archive_season', { p_season: id(f), p_archived: text(f, 'archived') === 'true' }, text(f, 'archived') === 'true' ? 'Season archived' : 'Season restored');
export const setScoring = async (_: ActionState, f: FormData) => call('set_scoring', {
  p_league: text(f, 'league'), p_goal: number(f, 'goal'), p_partial: number(f, 'partial'), p_workouts: number(f, 'workouts'), p_nutrition: number(f, 'nutrition'), p_checkin: number(f, 'checkin'),
}, 'Scoring saved for upcoming gameweeks');
export const createCup = async (_: ActionState, f: FormData) => call('create_cup', { p_season: text(f, 'season'), p_name: text(f, 'name'), p_qualifiers: number(f, 'qualifiers'), p_start: number(f, 'start') }, 'The cup has been drawn');
export const cancelCup = async (_: ActionState, f: FormData) => call('cancel_cup', { p_cup: id(f) }, 'Cup cancelled');

export const approveCheckin = async (_: ActionState, f: FormData) => call('approve_checkin', { p_checkin: id(f) }, text(f, 'done') || 'Check-in approved');
export const approveAll = async (_: ActionState, f: FormData): Promise<ActionState> => {
  const r = await call('approve_all', { p_gameweek: id(f) }, 'Approved');
  return r.error ? r : { ok: r.value ? `${r.value} approved` : 'Nothing to approve. Another administrator has to review your own check-in.' };
};
export const reopenCheckin = async (_: ActionState, f: FormData) => call('reopen_checkin', { p_checkin: id(f), p_hours: number(f, 'hours'), p_reason: text(f, 'reason') }, 'Check-in reopened');
export const correctCheckin = async (_: ActionState, f: FormData) => call('correct_checkin', {
  p_checkin: id(f), p_workouts: number(f, 'workouts'), p_nutrition: text(f, 'nutrition'), p_goal_result: text(f, 'goal_result'), p_on_time: text(f, 'on_time') === 'true', p_reason: text(f, 'reason'),
}, 'Correction saved');

export async function saveGoal(season: string, goal: Record<string, unknown>): Promise<ActionState> {
  const r = await call('save_goal', { p_season: season, p_goal: goal }, 'Goal saved');
  return r.error ? r : { ok: r.value === 'pending' ? 'Sent to your administrator for approval' : 'Goal saved', value: r.value };
}
export const withdrawGoalRequest = async (_: ActionState, f: FormData) => call('withdraw_goal_request', { p_goal: id(f) }, 'Request withdrawn');
export const decideGoal = async (_: ActionState, f: FormData) => call('decide_goal', { p_goal: id(f), p_approve: text(f, 'approve') === 'true' }, text(f, 'approve') === 'true' ? 'Goal change approved' : 'Goal change declined');
export async function leaveSeason(_: ActionState, f: FormData): Promise<ActionState> {
  const r = await call('leave_season', { p_season: id(f) }, 'You have left the season');
  if (r.error) return r;
  redirect('/home');
}
