import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { createClient, getUserId } from './supabase/server';
import type {
  Achievement, Checkin, Fixture, FixtureResult, Gameweek, League, Member, People, PlayerAchievement, Profile, Progress, Score, Scoring, Season, SeasonPlayer, Standing,
} from './types';

export const LEAGUE_COOKIE = 'ffl_league';
export const VIEW_AS_COOKIE = 'ffl_view_as';

// Unwraps a Supabase response. Failures reach the error page instead of showing as empty data.
export async function rows<T>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}
export async function one<T>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T | null> {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return (data ?? null) as T | null;
}

// Who is signed in, which leagues they have, and which one they are looking at.
export const getViewer = cache(async () => {
  const userId = await getUserId();
  if (!userId) redirect('/login');
  const db = await createClient();
  const [me, memberships, leagues, unread, jar] = await Promise.all([
    one<Profile>(db.from('profiles').select('*').eq('id', userId).maybeSingle()),
    rows<Member>(db.from('league_members').select('*').eq('user_id', userId).in('status', ['active', 'pending'])),
    rows<League>(db.from('leagues').select('*').order('created_at')),
    rows<{ id: number }>(db.from('notifications').select('id').eq('user_id', userId).is('read_at', null).limit(20)),
    cookies(),
  ]);
  if (!me) redirect('/auth/signout');
  const mine = leagues.flatMap((league) => {
    const membership = memberships.find((m) => m.league_id === league.id);
    return membership ? [{ league, role: membership.role, pending: membership.status === 'pending' }] : [];
  });
  const active = mine.filter((m) => !m.pending);
  const chosen = jar.get(LEAGUE_COOKIE)?.value;
  const current = active.find((m) => m.league.id === chosen) ?? active.find((m) => !m.league.archived_at && !m.league.is_demo) ?? active[0] ?? null;
  return { userId, me, leagues: mine, current, unread: unread.length, viewAs: jar.get(VIEW_AS_COOKIE)?.value };
});

export const getSeason = cache(async (seasonId: string) => {
  const db = await createClient();
  const [season, gameweeks, players] = await Promise.all([
    one<Season>(db.from('seasons').select('*').eq('id', seasonId).maybeSingle()),
    rows<Gameweek>(db.from('gameweeks').select('*').eq('season_id', seasonId).order('number')),
    rows<SeasonPlayer>(db.from('season_players').select('*').eq('season_id', seasonId)),
  ]);
  return season && { season, gameweeks, players };
});

// The active league with its current season. Opening any page also moves due gameweeks along.
export const getLeague = cache(async () => {
  const viewer = await getViewer();
  if (!viewer.current) redirect('/leagues');
  const { league, role } = viewer.current;
  const db = await createClient();
  const now = await one<string>(db.rpc('sync_league', { p_league: league.id }));
  const [seasons, members] = await Promise.all([
    rows<Season>(db.from('seasons').select('*').eq('league_id', league.id).order('number', { ascending: false })),
    rows<Member>(db.from('league_members').select('*').eq('league_id', league.id)),
  ]);
  const people = await getPeople(members.map((m) => m.user_id));
  const live = seasons.find((s) => s.status === 'active' || s.status === 'setup') ?? seasons.find((s) => s.status === 'completed') ?? null;
  const detail = live && (await getSeason(live.id));
  // In the demo league the owner looks through the eyes of one of the fictional players.
  const demoPlayers = league.is_demo ? members.filter((m) => people[m.user_id]?.is_demo).map((m) => m.user_id).sort() : [];
  const subjectId = league.is_demo ? (demoPlayers.find((id) => id === viewer.viewAs) ?? demoPlayers[0]) : viewer.userId;
  const gameweeks = detail?.gameweeks ?? [];
  const nowMs = Date.parse(now!);
  return {
    ...viewer, league, role, isAdmin: role !== 'member', isOwner: role === 'owner',
    members, people, seasons, season: detail?.season ?? null, gameweeks, players: detail?.players ?? [],
    demoPlayers, subjectId, subject: people[subjectId] ?? viewer.me, nowMs,
    inSeason: detail?.players.find((p) => p.user_id === subjectId && p.status === 'active') ?? null,
    openWeek: gameweeks.find((g) => g.status === 'open') ?? null,
    waitingWeeks: gameweeks.filter((g) => g.status === 'closed'),
    lastWeek: gameweeks.findLast((g) => g.status === 'confirmed') ?? null,
    nextWeek: gameweeks.find((g) => g.status === 'scheduled') ?? null,
  };
});

export async function requireAdmin() {
  const ctx = await getLeague();
  if (!ctx.isAdmin) redirect('/home');
  return ctx;
}

export const getPeople = async (ids: string[]): Promise<People> => {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return {};
  const db = await createClient();
  const list = await rows<Profile>(db.from('profiles').select('*').in('id', unique));
  return Object.fromEntries(list.map((p) => [p.id, p]));
};

export const getStandings = cache(async (seasonId: string) => {
  const db = await createClient();
  return rows<Standing>(db.rpc('get_standings', { p_season: seasonId }));
});
export const getFixtures = cache(async (seasonId: string) => {
  const db = await createClient();
  const [fixtures, results] = await Promise.all([
    rows<Fixture>(db.from('fixtures').select('*').eq('season_id', seasonId)),
    rows<FixtureResult>(db.from('fixture_results').select('*').eq('season_id', seasonId)),
  ]);
  const byId = new Map(results.map((r) => [r.fixture_id, r]));
  return fixtures.map((f) => ({ ...f, result: byId.get(f.id) ?? null }));
});
export type FullFixture = Awaited<ReturnType<typeof getFixtures>>[number];
export const getScores = cache(async (seasonId: string) => {
  const db = await createClient();
  return rows<Score>(db.from('scores').select('*').eq('season_id', seasonId));
});
export const getScoring = cache(async (configId: string) => {
  const db = await createClient();
  return one<Scoring>(db.from('scoring_configs').select('*').eq('id', configId).maybeSingle());
});
export const getAchievements = cache(async () => {
  const db = await createClient();
  return rows<Achievement>(db.from('achievements').select('*').order('sort'));
});
export const getBadges = cache(async (userId: string) => {
  const db = await createClient();
  return rows<PlayerAchievement>(db.from('player_achievements').select('*').eq('user_id', userId).order('awarded_at', { ascending: false }));
});
export const getProgress = cache(async (userId: string, seasonId: string | null) => {
  const db = await createClient();
  return (await one<Progress>(db.rpc('player_progress', { p_user: userId, p_season: seasonId })))!;
});
export const getCheckins = cache(async (userId: string, seasonId: string) => {
  const db = await createClient();
  return rows<Checkin>(db.from('checkins').select('*').eq('user_id', userId).eq('season_id', seasonId));
});
