import { Check } from 'lucide-react';
import type { Metadata } from 'next';
import { ActionForm, ConfirmButton, Submit } from '@/components/forms';
import { SeasonForm } from '@/components/season-form';
import { Card, CategoryTag, Empty, Notice } from '@/components/ui';
import { archiveSeason, cancelSeason, endSeason, generateFixtures, startSeason } from '@/lib/actions/season';
import { getFixtures, requireAdmin } from '@/lib/data';
import { dateTime, plural } from '@/lib/format';

export const metadata: Metadata = { title: 'Season' };

export default async function AdminSeason() {
  const ctx = await requireAdmin();
  const { league, seasons, people, nowMs } = ctx;
  const season = ctx.season && ['setup', 'active'].includes(ctx.season.status) ? ctx.season : null;
  const finished = seasons.filter((s) => ['completed', 'cancelled'].includes(s.status));
  const today = new Date(nowMs);
  const monday = new Date(nowMs + ((8 - today.getUTCDay()) % 7 || 7) * 86_400_000).toISOString().slice(0, 10);
  const defaults = { name: `Season ${(seasons[0]?.number ?? 0) + 1}`, start: monday };
  const fixtures = season?.status === 'setup' ? await getFixtures(season.id) : [];
  const ready = ctx.players.length >= 2;
  const unset = ctx.members.filter((m) => m.status === 'active' && !ctx.players.some((p) => p.user_id === m.user_id));
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1.3fr_1fr]">
      <div className="grid gap-5">
        {!season && <Card title="Create a season">{league.archived_at ? <Empty title="This league is archived">Restore it in Settings first.</Empty> : <SeasonForm league={league.id} season={null} defaults={defaults} />}</Card>}
        {season && <Card title={season.status === 'setup' ? `${season.name} setup` : season.name}><SeasonForm key={season.id} league={league.id} season={season} defaults={defaults} /></Card>}
      </div>
      <div className="grid gap-5">
        {season?.status === 'setup' && (
          <Card title="Ready to start?">
            <ol className="grid gap-4">
              {[[ready, `${plural(ctx.players.length, 'player')} with a goal`, ready ? '' : 'You need at least two.'], [fixtures.length > 0, fixtures.length ? 'Fixtures generated' : 'Fixtures not generated yet', fixtures.length ? '' : 'They are made automatically at the start if you skip this.']].map(([ok, text, hint], i) => (
                <li key={i} className="flex gap-3"><span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${ok ? 'bg-lime text-bg' : 'border border-edge'}`}>{ok && <Check className="size-3.5" aria-hidden />}</span><span>{text}{hint && <span className="block text-sm text-mute">{hint}</span>}</span></li>))}
            </ol>
            <ul className="mt-5 border-t border-line">{ctx.players.map((p) => <li key={p.user_id} className="flex justify-between gap-3 border-b border-line py-2.5"><span className="truncate">{people[p.user_id]?.display_name}</span><CategoryTag category={p.category} /></li>)}</ul>
            {unset.length > 0 && <p className="mt-3 text-sm text-mute">Without a goal yet: {unset.map((m) => people[m.user_id]?.display_name).join(', ')}. Only players with a goal take part.</p>}
            <div className="mt-5 flex flex-wrap gap-2">
              <ConfirmButton action={startSeason} hidden={{ id: season.id }} className="btn-primary" label="Start season" title={`Start ${season.name}?`} body={<>The line-up and start date are fixed from here. Gameweek 1 {Date.parse(ctx.gameweeks[0]?.starts_at ?? '') <= nowMs ? 'opens straight away' : `opens ${dateTime(ctx.gameweeks[0].starts_at, league.timezone)}`}.</>} confirm="Start season" />
              <ActionForm action={generateFixtures} hidden={{ id: season.id }}><Submit className="btn-plain" disabled={!ready}>{fixtures.length ? 'Regenerate fixtures' : 'Generate fixtures'}</Submit></ActionForm>
              <ConfirmButton action={cancelSeason} hidden={{ id: season.id }} className="btn-quiet" danger label="Delete" title={`Delete ${season.name}?`} body="Nothing has been played yet, so there are no results to lose. Players will need to set their goals again." confirm="Delete season" />
            </div>
          </Card>
        )}
        {season?.status === 'active' && (
          <Card title="End early">
            <p className="text-soft">The season finishes by itself after gameweek {season.weeks}. Ending it now crowns the champions from the confirmed results.</p>
            <div className="mt-4"><ConfirmButton action={endSeason} hidden={{ id: season.id }} className="btn-danger" danger label="End season now" title={`End ${season.name} now?`} body="Unconfirmed gameweeks are cancelled and the final tables are frozen. This cannot be undone." confirm="End season" /></div>
          </Card>
        )}
        <Card title="Finished seasons" flush>
          {finished.length ? <ul>{finished.map((s) => (
            <li key={s.id} className="flex items-center gap-3 border-t border-line px-4 py-3 sm:px-5"><span className="min-w-0 flex-1"><span className="block truncate font-medium">{s.name}</span><span className="text-sm text-mute">{s.status === 'cancelled' ? 'Ended with no results' : plural(s.weeks, 'gameweek')}{s.archived_at && ', archived'}</span></span>
              <ActionForm action={archiveSeason} hidden={{ id: s.id, archived: String(!s.archived_at) }}><Submit className="btn-plain btn-sm">{s.archived_at ? 'Restore' : 'Archive'}</Submit></ActionForm></li>))}</ul>
            : <div className="px-5"><Empty title="None yet">Results stay here for good once a season ends.</Empty></div>}
        </Card>
        {finished.length > 0 && <Notice>Archiving tidies a season into the archive. Its results are always kept.</Notice>}
      </div>
    </div>
  );
}
