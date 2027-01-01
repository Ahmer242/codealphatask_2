import type { ReactNode } from 'react';

export default function LegalPageShell({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="min-h-[70vh] bg-ivory px-4 py-12 sm:px-6 sm:py-16">
      <article className="mx-auto max-w-4xl rounded-3xl border border-neutral-200 bg-white p-6 shadow-sm sm:p-10">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-neutral-500">
          MIVESSORA · Legal information
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-neutral-900 sm:text-4xl">
          {title}
        </h1>
        <aside className="mt-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
          <strong>Draft — owner and qualified legal counsel review required before publication.</strong>
          <p>Effective date: [OWNER TO VERIFY]. Registered business name and jurisdiction: [OWNER TO VERIFY].</p>
        </aside>
        <div className="mt-8 space-y-8 text-sm leading-7 text-neutral-700 sm:text-base">
          {children}
        </div>
      </article>
    </main>
  );
}
