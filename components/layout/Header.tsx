'use client';

import { useState, useEffect, useRef, useCallback, useSyncExternalStore } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { Search, ShoppingCart, User, Menu, X, Heart } from 'lucide-react';
import SearchCombobox from '@/components/layout/SearchCombobox';
import { useScrolledPast } from '@/hooks/useScrolledPast';
import { useCartStore } from '@/store/cartStore';
import { FREE_SHIPPING_THRESHOLD } from '@/lib/constants/config';
import { createClient } from '@/lib/supabase/client';

interface HeaderProps {
  mobileMenuOpen?: boolean;
  onMobileMenuOpenChange?: (open: boolean) => void;
}

const emptySubscribe = () => () => {};

export default function Header({ mobileMenuOpen, onMobileMenuOpenChange }: HeaderProps = {}) {
  const [internalMenuOpen, setInternalMenuOpen] = useState(false);
  const isMenuOpen = mobileMenuOpen ?? internalMenuOpen;
  const setIsMenuOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved = typeof next === 'function' ? next(isMenuOpen) : next;
      setInternalMenuOpen(resolved);
      onMobileMenuOpenChange?.(resolved);
    },
    [isMenuOpen, onMobileMenuOpenChange],
  );
  const pathname = usePathname();
  const isScrolled = useScrolledPast();
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const mounted = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const mobileDrawerRef = useRef<HTMLDivElement>(null);
  const closeDrawerButtonRef = useRef<HTMLButtonElement>(null);
  const wasMenuOpenRef = useRef(false);
  const itemCount = useCartStore((state) => state.getItemCount());
  const wishlistCount = useCartStore((state) => state.getWishlistCount?.() || 0);

  // Listen for authentication changes.
  useEffect(() => {
    const supabase = createClient();

    supabase.auth.getUser().then(({ data: { user } }) => {
      setIsLoggedIn(!!user);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setIsLoggedIn(!!session);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Mobile drawer focus trap, Escape key handling, and return focus on close.
  useEffect(() => {
    if (isMenuOpen) {
      wasMenuOpenRef.current = true;
      requestAnimationFrame(() => {
        closeDrawerButtonRef.current?.focus();
      });

      const handleKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          setIsMenuOpen(false);
          return;
        }
        if (event.key !== 'Tab' || !mobileDrawerRef.current) return;

        const focusable = Array.from(
          mobileDrawerRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      };

      document.addEventListener('keydown', handleKeyDown);
      return () => document.removeEventListener('keydown', handleKeyDown);
    }

    if (wasMenuOpenRef.current) {
      wasMenuOpenRef.current = false;
      mobileMenuButtonRef.current?.focus();
    }
    return undefined;
  }, [isMenuOpen, setIsMenuOpen]);

  const wishlistLabel = mounted
    ? `Wishlist, ${wishlistCount} ${wishlistCount === 1 ? 'item' : 'items'}`
    : 'Wishlist';
  const cartLabel = mounted
    ? `Shopping cart, ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`
    : 'Shopping cart';

  const isNavActive = (href: string): boolean => {
    if (!pathname) return false;
    if (href === '/') return pathname === '/';
    if (href === '/#bundles') return false;
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const isHomepage = pathname === '/';

  return (
    <>
      <header
        data-overlay-hero={isHomepage ? 'true' : 'false'}
        className={`${
          isHomepage ? 'fixed top-0 left-0 right-0' : 'sticky top-0'
        } z-50 w-full pointer-events-none`}
      >
        {/* Promotional Announcement Bar (collapses smoothly as capsule floats) */}
        <div
          inert={isMenuOpen}
          className={`pointer-events-auto w-full bg-soft-blue text-deep-ocean border-b border-deeper-blue/60 text-center px-3 text-xs sm:text-sm font-medium tracking-wide overflow-hidden transition-[max-height,opacity,padding] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            isScrolled ? 'max-h-0 py-0 opacity-0 pointer-events-none' : 'max-h-12 py-2 opacity-100'
          }`}
        >
          <span
            className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-deep-ocean align-middle"
            aria-hidden="true"
          />
          {`Free shipping on orders over Rs. ${FREE_SHIPPING_THRESHOLD.toLocaleString()}`}
        </div>

        <div
          inert={isMenuOpen}
          className={`w-full transition-[padding] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            isScrolled ? 'pt-3' : 'pt-0'
          }`}
        >
          {/* Symmetric Scroll-Shrinking Capsule */}
          <div
            data-header-capsule
            data-scrolled={isScrolled ? 'true' : 'false'}
            className={`pointer-events-auto relative mx-auto overflow-visible bg-ivory transition-[width,max-width,padding,border-radius,border-color,box-shadow] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
              isScrolled
                ? 'w-[94%] lg:w-[95%] max-w-[1480px] rounded-[44px] border border-crystal-silver/80 px-3 sm:px-6 lg:px-8 py-2 shadow-[0_12px_32px_-10px_rgba(185,204,219,0.55),0_2px_8px_rgba(198,216,230,0.35)]'
                : 'w-full max-w-[2400px] rounded-none border border-transparent border-b-crystal-silver/75 px-4 sm:px-7 lg:px-10 py-3.5 shadow-none'
            }`}
          >
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 sm:gap-3 lg:gap-4">
              {/* Left Section — Brand Logo */}
              <Link
                href="/"
                className="flex-shrink-0 group min-h-[44px] inline-flex items-center"
                aria-label="MIVESSORA home"
              >
                <Image
                  src="/images/logo.png"
                  alt="MIVESSORA"
                  width={171}
                  height={32}
                  priority
                  className="h-[21px] xs:h-[26px] sm:h-8 w-auto object-contain"
                />
              </Link>

              {/* Center Section — Navigation Links */}
              <nav
                aria-label="Main navigation"
                className="hidden lg:flex flex-shrink-0 items-center justify-center gap-1 xl:gap-2 pl-2 xl:pl-6"
              >
                <NavLink href="/" label="Home" active={isNavActive('/')} />
                <NavLink href="/products" label="All Products" active={isNavActive('/products')} />
                <NavLink href="/contact" label="Contact" active={isNavActive('/contact')} />
                <NavLink href="/#bundles" label="Bundles" active={isNavActive('/#bundles')} />
              </nav>

              {/* Flexible Spacer preserving balanced alignment across scroll squeeze */}
              <div className="hidden lg:block flex-1 min-w-[8px]" aria-hidden="true" />

              {/* Right Section — Search + Action Icons */}
              <div className="flex flex-shrink-0 items-center justify-end gap-0.5 sm:gap-1.5 md:gap-2">
                {/* Desktop & Tablet Ice-Blue Pill Search */}
                <div className="hidden md:block w-[180px] lg:w-[184px] xl:w-[216px] flex-shrink min-w-[168px] mr-1 lg:mr-2">
                  <SearchCombobox
                    idPrefix="desktop-search"
                    placeholder="Search products..."
                    variant="capsule"
                  />
                </div>

                {/* Mobile Search Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    setIsMobileSearchOpen(!isMobileSearchOpen);
                    if (isMenuOpen) setIsMenuOpen(false);
                  }}
                  className="md:hidden min-w-[40px] xs:min-w-[44px] min-h-[44px] text-deep-ocean hover:text-deep-ocean hover:bg-soft-blue/70 p-2 rounded-full transition-colors inline-flex items-center justify-center"
                  aria-label={isMobileSearchOpen ? 'Close search' : 'Open search'}
                  aria-expanded={isMobileSearchOpen}
                  aria-controls="mobile-search-panel"
                >
                  {isMobileSearchOpen ? <X size={20} aria-hidden="true" /> : <Search size={20} aria-hidden="true" />}
                </button>

                {/* Wishlist */}
                <Link
                  href="/wishlist"
                  aria-label={wishlistLabel}
                  title="Wishlist"
                  className="relative min-w-[44px] min-h-[44px] text-deep-ocean hover:text-deep-ocean hover:bg-soft-blue/70 p-2 rounded-full transition-colors inline-flex items-center justify-center"
                >
                  <Heart size={20} aria-hidden="true" />
                  {mounted && wishlistCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 right-0.5 bg-primary-blue text-deep-ocean border border-deeper-blue text-[11px] font-bold min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center leading-none"
                    >
                      {wishlistCount}
                    </span>
                  )}
                </Link>

                {/* User Account */}
                <Link
                  href={isLoggedIn ? '/account' : '/login'}
                  aria-label={isLoggedIn ? 'My account' : 'Log in'}
                  title={isLoggedIn ? 'My account' : 'Log in'}
                  className="hidden sm:inline-flex min-w-[44px] min-h-[44px] p-2 text-deep-ocean hover:text-deep-ocean hover:bg-soft-blue/70 rounded-full transition-colors items-center justify-center"
                >
                  <User size={20} aria-hidden="true" />
                </Link>

                {/* Shopping Cart */}
                <Link
                  href="/cart"
                  aria-label={cartLabel}
                  title="Shopping cart"
                  className="relative min-w-[44px] min-h-[44px] text-deep-ocean hover:text-deep-ocean hover:bg-soft-blue/70 p-2 rounded-full transition-colors inline-flex items-center justify-center"
                >
                  <ShoppingCart size={20} aria-hidden="true" />
                  {mounted && itemCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute top-0.5 right-0.5 bg-deeper-blue text-deep-ocean text-[11px] font-bold min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center leading-none"
                    >
                      {itemCount}
                    </span>
                  )}
                </Link>

                {/* Tablet & Mobile Menu Toggle */}
                <button
                  ref={mobileMenuButtonRef}
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(!isMenuOpen);
                    if (isMobileSearchOpen) setIsMobileSearchOpen(false);
                  }}
                  className="lg:hidden min-w-[40px] xs:min-w-[44px] min-h-[44px] p-2 text-deep-ocean hover:text-deep-ocean hover:bg-soft-blue/70 rounded-full transition-colors inline-flex items-center justify-center"
                  aria-label={isMenuOpen ? 'Close menu' : 'Open menu'}
                  aria-expanded={isMenuOpen}
                  aria-controls="mobile-navigation-drawer"
                >
                  {isMenuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
                </button>
              </div>
            </div>
          </div>

          {/* Mobile Search Dropdown */}
          {isMobileSearchOpen && (
            <div
              id="mobile-search-panel"
              className={`pointer-events-auto md:hidden bg-ivory border-crystal-silver/80 p-3 sm:p-4 animate-fade-in shadow-lg ${
                isScrolled
                  ? 'mx-auto mt-2 w-[94%] rounded-2xl border'
                  : 'w-full border-b'
              }`}
            >
              <SearchCombobox
                idPrefix="mobile-search"
                placeholder="Search products..."
                variant="capsule"
                onNavigate={() => setIsMobileSearchOpen(false)}
              />
            </div>
          )}
        </div>

        {/* Tablet & Mobile Menu Drawer */}
        {isMenuOpen && (
          <div
            id="mobile-navigation-drawer"
            ref={mobileDrawerRef}
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation menu"
            className={`pointer-events-auto lg:hidden bg-ivory border-crystal-silver/85 animate-fade-in shadow-xl ${
              isScrolled
                ? 'mx-auto mt-2 w-[94%] rounded-2xl border'
                : 'w-full border-b'
            }`}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-crystal-silver/60">
              <span className="text-sm font-semibold text-deep-ocean">Menu</span>
              <button
                ref={closeDrawerButtonRef}
                type="button"
                onClick={() => setIsMenuOpen(false)}
                aria-label="Close mobile menu"
                className="min-w-[44px] min-h-[44px] p-2 rounded-full text-deep-ocean hover:text-deep-ocean hover:bg-soft-blue/70 inline-flex items-center justify-center transition-colors"
              >
                <X size={22} aria-hidden="true" />
              </button>
            </div>
            {/* Drawer Search */}
            <div className="border-b border-crystal-silver/60 p-4">
              <SearchCombobox
                idPrefix="drawer-search"
                placeholder="Search products..."
                variant="capsule"
                onNavigate={() => setIsMenuOpen(false)}
              />
            </div>

            {/* Mobile Navigation Links in exact required order */}
            <nav aria-label="Mobile navigation" className="px-4 py-3 space-y-1">
              <MobileNavLink href="/" label="Home" active={isNavActive('/')} onClick={() => setIsMenuOpen(false)} />
              <MobileNavLink href="/products" label="All Products" active={isNavActive('/products')} onClick={() => setIsMenuOpen(false)} />
              <MobileNavLink href="/contact" label="Contact" active={isNavActive('/contact')} onClick={() => setIsMenuOpen(false)} />
              <MobileNavLink href="/#bundles" label="Bundles" active={isNavActive('/#bundles')} onClick={() => setIsMenuOpen(false)} />

              {/* Account Links */}
              <div className="border-t border-crystal-silver/60 mt-4 pt-4 space-y-1">
                <MobileNavLink
                  href={isLoggedIn ? '/account' : '/login'}
                  label={isLoggedIn ? 'My Account' : 'Sign In / Register'}
                  active={isNavActive('/account') || isNavActive('/login')}
                  onClick={() => setIsMenuOpen(false)}
                />
                <MobileNavLink
                  href="/wishlist"
                  label={`My Wishlist${mounted && wishlistCount > 0 ? ` (${wishlistCount})` : ''}`}
                  active={isNavActive('/wishlist')}
                  onClick={() => setIsMenuOpen(false)}
                />
                <MobileNavLink
                  href="/cart"
                  label={`Shopping Cart${mounted && itemCount > 0 ? ` (${itemCount})` : ''}`}
                  active={isNavActive('/cart')}
                  onClick={() => setIsMenuOpen(false)}
                />
              </div>
            </nav>
          </div>
        )}
      </header>
    </>
  );
}

interface NavLinkProps {
  href: string;
  label: string;
  active?: boolean;
  badge?: string;
  badgeColor?: 'blue' | 'red';
}

function NavLink({ href, label, active = false, badge, badgeColor = 'blue' }: NavLinkProps) {
  const badgeColors = {
    blue: 'bg-soft-blue text-deep-ocean',
    red: 'bg-ice-blue text-deep-ocean',
  };

  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={`px-2.5 xl:px-3.5 py-2 text-sm font-medium whitespace-nowrap transition-colors relative group inline-flex items-center min-h-[44px] rounded-lg ${
        active ? 'text-deep-ocean font-semibold' : 'text-deep-ocean hover:bg-soft-blue/50'
      }`}
    >
      <span className="flex items-center gap-1.5">
        {label}
        {badge && (
          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${badgeColors[badgeColor]}`}>
            {badge}
          </span>
        )}
      </span>
      <span
        aria-hidden="true"
        className={`absolute bottom-1.5 left-2.5 xl:left-3.5 right-2.5 xl:right-3.5 h-0.5 rounded-full bg-electric-aqua transition-transform duration-300 origin-left motion-reduce:transition-none ${
          active ? 'scale-x-100' : 'scale-x-0 group-hover:scale-x-100'
        }`}
      />
    </Link>
  );
}

interface MobileNavLinkProps {
  href: string;
  label: string;
  active?: boolean;
  badge?: string;
  badgeColor?: 'blue' | 'red';
  onClick?: () => void;
}

function MobileNavLink({
  href,
  label,
  active = false,
  badge,
  badgeColor = 'blue',
  onClick,
}: MobileNavLinkProps) {
  const badgeColors = {
    blue: 'bg-soft-blue text-deep-ocean',
    red: 'bg-ice-blue text-deep-ocean',
  };

  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`flex min-h-[44px] items-center px-4 py-2.5 text-sm font-medium rounded-xl transition-colors ${
        active
          ? 'bg-soft-blue text-deep-ocean font-semibold'
          : 'text-deep-ocean hover:bg-soft-blue/60'
      }`}
    >
      <span className="flex items-center gap-2">
        {label}
        {badge && (
          <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${badgeColors[badgeColor]}`}>
            {badge}
          </span>
        )}
      </span>
    </Link>
  );
}