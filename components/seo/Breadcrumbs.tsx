import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { BreadcrumbEntry } from '@/lib/structured-data';

interface BreadcrumbsProps {
  items: BreadcrumbEntry[];
  className?: string;
}

export default function Breadcrumbs({ items, className = '' }: BreadcrumbsProps) {
  if (items.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className={className}>
      <ol className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm text-neutral-600">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={`${item.href}-${index}`} className="inline-flex items-center gap-1.5">
              {index > 0 ? (
                <ChevronRight size={14} className="text-neutral-400 flex-shrink-0" aria-hidden="true" />
              ) : null}
              {isLast ? (
                <span aria-current="page" className="font-medium text-neutral-900">
                  {item.name}
                </span>
              ) : (
                <Link
                  href={item.href}
                  className="hover:text-neutral-900 hover:underline underline-offset-4 transition-colors"
                >
                  {item.name}
                </Link>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
