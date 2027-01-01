'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import {
  SEARCH_MAX_QUERY_LENGTH,
  type SearchProductHit,
} from '@/lib/search-contract';
import { formatPrice, getProductSlug } from '@/lib/utils';

interface SearchComboboxProps {
  idPrefix: string;
  placeholder?: string;
  onNavigate?: () => void;
  className?: string;
  variant?: 'default' | 'capsule';
}

export default function SearchCombobox({
  idPrefix,
  placeholder = 'Search beauty products...',
  onNavigate,
  className = '',
  variant = 'default',
}: SearchComboboxProps) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchProductHit[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestSeqRef = useRef(0);

  const listboxId = `${idPrefix}-listbox`;
  const trimmedQuery = query.trim();
  const showDropdown = isOpen && trimmedQuery.length > 0;
  const activeOptionId =
    showDropdown && activeIndex >= 0 && results[activeIndex]
      ? `${idPrefix}-option-${activeIndex}`
      : undefined;

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      abortControllerRef.current?.abort();
    };
  }, []);

  const handleQueryChange = (nextValue: string) => {
    const capped = nextValue.slice(0, SEARCH_MAX_QUERY_LENGTH);
    setQuery(capped);
    setActiveIndex(-1);
    setSearchError(null);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    const trimmed = capped.trim();
    if (!trimmed) {
      setResults([]);
      setIsOpen(false);
      setIsLoading(false);
      return;
    }

    setIsOpen(true);
    setIsLoading(true);
    const reqSeq = ++requestSeqRef.current;

    debounceTimerRef.current = setTimeout(async () => {
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(trimmed)}&limit=5&source=combobox`,
          { signal: controller.signal },
        );
        const json: unknown = await res.json();

        if (reqSeq !== requestSeqRef.current) return;

        if (
          !res.ok ||
          typeof json !== 'object' ||
          json === null ||
          !('success' in json) ||
          (json as { success?: unknown }).success !== true
        ) {
          const message =
            typeof json === 'object' &&
            json !== null &&
            'error' in json &&
            typeof (json as { error?: unknown }).error === 'string'
              ? (json as { error: string }).error
              : 'Unable to load search suggestions.';
          setSearchError(message);
          setResults([]);
          setIsLoading(false);
          return;
        }

        const data = (json as { data?: { items?: SearchProductHit[] } }).data;
        setResults(Array.isArray(data?.items) ? data.items.slice(0, 5) : []);
        setIsLoading(false);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (reqSeq !== requestSeqRef.current) return;
        setSearchError('Unable to load search suggestions.');
        setResults([]);
        setIsLoading(false);
      }
    }, 250);
  };

  const closeAndNavigate = (href: string) => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    abortControllerRef.current?.abort();
    setIsOpen(false);
    setActiveIndex(-1);
    setQuery('');
    onNavigate?.();
    router.push(href);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (showDropdown && activeIndex >= 0 && results[activeIndex]) {
      const chosen = results[activeIndex];
      closeAndNavigate(`/products/${getProductSlug(chosen)}`);
      return;
    }
    if (trimmedQuery) {
      closeAndNavigate(`/search?q=${encodeURIComponent(trimmedQuery)}`);
    } else {
      closeAndNavigate('/search');
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      if (!trimmedQuery) return;
      event.preventDefault();
      if (!isOpen) setIsOpen(true);
      if (results.length > 0) {
        setActiveIndex((prev) => (prev < results.length - 1 ? prev + 1 : 0));
      }
      return;
    }

    if (event.key === 'ArrowUp') {
      if (!trimmedQuery) return;
      event.preventDefault();
      if (!isOpen) setIsOpen(true);
      if (results.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
      }
      return;
    }

    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      setActiveIndex(-1);
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <form onSubmit={handleSubmit} role="search" aria-label="Search store products">
        <div className="relative">
          <Search
            className={`absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${
              variant === 'capsule' ? 'text-deep-ocean/75' : 'text-neutral-600'
            }`}
            size={17}
            aria-hidden="true"
          />
          <input
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showDropdown}
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
            aria-label="Search beauty products"
            maxLength={SEARCH_MAX_QUERY_LENGTH}
            placeholder={placeholder}
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            onFocus={() => {
              if (trimmedQuery) setIsOpen(true);
            }}
            onKeyDown={handleKeyDown}
            className={
              variant === 'capsule'
                ? 'w-full min-h-[44px] pl-10 pr-4 py-1.5 border border-crystal-silver/80 rounded-full text-deep-ocean placeholder:text-mocha/85 bg-ice-blue focus:outline-none focus:ring-2 focus:ring-deep-ocean focus:border-deeper-blue transition-all text-sm'
                : 'w-full min-h-[44px] pl-10 pr-4 py-2 border border-neutral-300 rounded-lg text-deep-ocean placeholder:text-neutral-600 bg-white focus:outline-none focus:ring-2 focus:ring-deep-ocean transition-all text-sm'
            }
          />
        </div>
      </form>

      {showDropdown ? (
        <div className="absolute top-full left-0 right-0 mt-2 bg-white border border-neutral-200 rounded-lg shadow-lg overflow-hidden z-50">
          {results.length > 0 ? (
            <>
              <ul
                id={listboxId}
                role="listbox"
                aria-label="Search suggestions"
                className="max-h-96 overflow-y-auto divide-y divide-neutral-100"
              >
                {results.map((product, index) => {
                  const isActive = activeIndex === index;
                  const slug = getProductSlug(product);
                  return (
                    <li
                      key={product.id}
                      id={`${idPrefix}-option-${index}`}
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIndex(index)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        closeAndNavigate(`/products/${slug}`);
                      }}
                      className={`cursor-pointer px-3 py-2.5 transition-colors flex items-center gap-3 ${
                        isActive ? 'bg-ice-blue' : 'hover:bg-neutral-50'
                      }`}
                    >
                      <Image
                        src={product.image?.url || '/placeholder.png'}
                        alt={product.image?.alt || product.name}
                        width={44}
                        height={44}
                        className="h-11 w-11 rounded-md object-cover bg-neutral-100 flex-shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-sm text-neutral-900 truncate">
                          {product.name}
                        </div>
                        <div className="text-xs text-neutral-600 truncate">
                          {product.brand}
                          {product.category ? ` • ${product.category}` : ''}
                        </div>
                      </div>
                      <div className="text-right flex-shrink-0 font-semibold text-sm text-neutral-900">
                        {formatPrice(product.base_price)}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="border-t border-neutral-100 bg-neutral-50 px-3 py-2.5">
                <Link
                  href={`/search?q=${encodeURIComponent(trimmedQuery)}`}
                  onClick={() => {
                    setIsOpen(false);
                    setActiveIndex(-1);
                    setQuery('');
                    onNavigate?.();
                  }}
                  className="text-sm font-medium text-deep-ocean hover:underline flex items-center justify-between min-h-[36px]"
                >
                  <span>View all results for &quot;{trimmedQuery}&quot;</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </>
          ) : (
            <div id={listboxId} role="listbox" aria-label="Search suggestions" className="p-4 text-center">
              <p className="text-neutral-700 text-sm" role="status" aria-live="polite">
                {searchError
                  ? searchError
                  : isLoading
                    ? 'Searching products…'
                    : `No products found for "${trimmedQuery}"`}
              </p>
              <Link
                href={`/search?q=${encodeURIComponent(trimmedQuery)}`}
                onClick={() => {
                  setIsOpen(false);
                  setActiveIndex(-1);
                  setQuery('');
                  onNavigate?.();
                }}
                className="text-sm font-medium text-deep-ocean hover:underline mt-2 inline-block"
              >
                Open full search page
              </Link>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
