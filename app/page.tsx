import Link from 'next/link';
import { Shirt } from '@/components/kit';
import { Pitch } from '@/components/match';
import { Logo } from '@/components/trophy';

// Signed-in visitors are sent to /home by the proxy.
export default async function Landing({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const { deleted } = await searchParams;
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <span className="flex items-center gap-3"><Logo /><span className="font-display text-xl font-semibold">Fantasy Fitness League</span></span>
        <Link href="/login" className="btn btn-quiet">Log in</Link>
      </header>
      <main className="mx-auto grid w-full max-w-6xl flex-1 content-center items-center gap-12 px-5 pb-16 pt-6 lg:grid-cols-[1.1fr_1fr]">
        <div>
          {deleted && <p role="status" className="mb-6 rounded-lg border border-line bg-card px-4 py-3">Your account and personal data have been deleted.</p>}
          <h1 className="text-[56px] leading-[0.95] sm:text-[84px]">Your mates.<br />Your goals.<br />One table.</h1>
          <p className="mt-6 max-w-lg text-lg text-soft">
            Start a private league, set your own target and check in once a week. Points come from progress against your goal, so cutting, bulking and maintaining all compete as equals.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/register" className="btn btn-primary">Create an account</Link>
            <Link href="/login" className="btn btn-plain">I have an account</Link>
          </div>
        </div>
        <figure className="card overflow-hidden shadow-lift lg:rotate-1" aria-label="How a fixture is scored">
          <div className="relative"><Pitch home="a7" away="k2" /><div className="relative grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-5 py-10 sm:px-8 sm:py-14">
            {[['a7', 'You'], null, ['k2', 'Them']].map((p, i) => p ? (
              <div key={i} className={`flex flex-col items-center gap-3 ${i ? 'order-3' : 'order-1'}`}><span className="size-20 overflow-hidden rounded-2xl sm:size-24"><Shirt seed={p[0]} label={p[1]} /></span><span className="font-semibold">{p[1]}</span></div>
            ) : <p key={i} className="num order-2 whitespace-nowrap text-5xl sm:text-7xl">17<span className="mx-1.5 sm:mx-2 text-mute">–</span>13</p>)}
          </div></div>
          <figcaption className="border-t border-line bg-panel px-5 py-5 text-soft sm:px-8">
            <span className="block font-semibold text-ink">Every gameweek is worth 20 points</span>
            10 for your personal goal, 4 for workouts, 4 for nutrition and 2 for checking in on time. Outscore your opponent and take 3 league points.
          </figcaption>
        </figure>
      </main>
    </div>
  );
}
