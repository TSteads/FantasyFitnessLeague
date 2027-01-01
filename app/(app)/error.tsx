'use client';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card max-w-lg p-6">
      <h1 className="text-3xl">This page did not load</h1>
      <p className="mt-2 text-soft">The league data could not be reached. Your submissions are safe.</p>
      <button type="button" className="btn btn-primary mt-5" onClick={reset}>Try again</button>
    </div>
  );
}
