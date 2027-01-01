import { deletePhoto } from '@/lib/actions/player';
import { longDate } from '@/lib/format';
import { ConfirmButton } from './forms';

export const PhotoGrid = ({ photos, own, timezone }: { photos: { id: string; date: string }[]; own: boolean; timezone: string }) => (
  <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{photos.map((p) => (
    <li key={p.id} className="card overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`/api/photo/${p.id}`} alt={`Progress photo from ${longDate(p.date, timezone)}`} loading="lazy" className="aspect-[3/4] w-full bg-raised object-cover" />
      <div className="flex min-h-12 items-center justify-between gap-2 px-3"><span className="text-sm text-mute">{longDate(p.date, timezone)}</span>{own && <ConfirmButton action={deletePhoto} hidden={{ id: p.id }} className="btn-quiet btn-sm -mr-2 px-2" label="Delete" danger title="Delete this photo?" body="It is removed from storage for good." confirm="Delete photo" />}</div>
    </li>))}</ul>
);
