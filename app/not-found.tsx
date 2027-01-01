import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-5 py-24">
      <h1 className="text-4xl">Offside</h1>
      <p className="mt-3 text-soft">This page does not exist, or you are not in the league it belongs to.</p>
      <Link href="/home" className="btn btn-primary mt-6">Back to home</Link>
    </main>
  );
}
