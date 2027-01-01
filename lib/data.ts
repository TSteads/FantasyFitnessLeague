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

// For tables that grow all season. The API returns 1000 rows at most, so a big league needs several requests.
const PAGE = 1000;
async function every<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const part = await rows<T>(page(from, from + PAGE - 1));
    all.push(...part);
    if (part.length < PAGE) return all;
  }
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

// What is waiting for this administrator. Somebody else reviews their own check-in when there is another administrator.
export const getWaiting = cache(async () => {
  const ctx = await getLeague();
  const members = ctx.members.filter((m) => m.status === 'pending').length;
  if (ctx.season?.status !== 'active') return { checkins: 0, goals: 0, members };
  const others = ctx.members.some((m) => m.status === 'active' && m.role !== 'member' && m.user_id !== ctx.userId);
  const db = await createClient();
  const mine = () => db.from('checkins').select('id, user_id').eq('season_id', ctx.season!.id);
  const [submitted, asked, goals] = await Promise.all([
    rows<{ id: string; user_id: string }>(mine().eq('status', 'submitted')), rows<{ id: string; user_id: string }>(mine().not('reopen_requested_at', 'is', null)),
    rows<{ user_id: string }>(db.from('goals').select('user_id').eq('season_id', ctx.season.id).eq('status', 'pending')),
  ]);
  const theirs = (x: { user_id: string }) => !(others && x.user_id === ctx.userId);
  return { checkins: new Set([...submitted, ...asked].filter(theirs).map((c) => c.id)).size, goals: goals.filter(theirs).length, members };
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
  // Two people may pick the same display name. Showing the username as well keeps anyone from passing for somebody else.
  const key = (p: Profile) => p.display_name.trim().toLowerCase();
  const seen = Object.groupBy(list.filter((p) => !p.deleted_at), key);
  return Object.fromEntries(list.map((p) => [p.id, !p.deleted_at && seen[key(p)]!.length > 1 ? { ...p, display_name: `${p.display_name} (@${p.username})` } : p]));
};

export const getStandings = cache(async (seasonId: string) => {
  const db = await createClient();
  return rows<Standing>(db.rpc('get_standings', { p_season: seasonId }));
});
export const getFixtures = cache(async (seasonId: string) => {
  const db = await createClient();
  const [fixtures, results] = await Promise.all([
    every<Fixture>((a, b) => db.from('fixtures').select('*').eq('season_id', seasonId).order('id').range(a, b)),
    every<FixtureResult>((a, b) => db.from('fixture_results').select('*').eq('season_id', seasonId).order('fixture_id').range(a, b)),
  ]);
  const byId = new Map(results.map((r) => [r.fixture_id, r]));
  return fixtures.map((f) => ({ ...f, result: byId.get(f.id) ?? null }));
});
export type FullFixture = Awaited<ReturnType<typeof getFixtures>>[number];
export const getScores = cache(async (seasonId: string) => {
  const db = await createClient();
  return every<Score>((a, b) => db.from('scores').select('*').eq('season_id', seasonId).order('gameweek_id').order('user_id').range(a, b));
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
