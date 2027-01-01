'use client';

import { ButtonHTMLAttributes, forwardRef } from 'react';
import { cn } from '@/lib/utils';
import { Loader2 } from 'lucide-react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  icon?: React.ReactNode;
  fullWidth?: boolean;
}

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant = 'primary',
      size = 'md',
      isLoading = false,
      icon,
      fullWidth = false,
      disabled,
      children,
      ...props
    },
    ref
  ) => {
    const baseStyles =
      'inline-flex items-center justify-center gap-2 font-medium transition-all duration-200 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 motion-reduce:transition-none motion-reduce:active:scale-100';

    const variants = {
      primary:
        'bg-primary-blue border border-deeper-blue text-deep-ocean hover:bg-deeper-blue focus:ring-deep-ocean',
      secondary:
        'bg-soft-blue text-deep-ocean hover:bg-deeper-blue focus:ring-deep-ocean',
      outline:
        'border-2 border-crystal-silver text-deep-ocean hover:border-deeper-blue hover:bg-soft-blue/40 focus:ring-deep-ocean',
      ghost:
        'text-neutral-900 hover:bg-neutral-100 focus:ring-neutral-500',
      danger:
        'bg-red-600 text-white hover:bg-red-700 focus:ring-red-600',
    };

    const sizes = {
      sm: 'text-sm px-4 py-2 min-h-[44px]',
      md: 'text-base px-6 py-2.5 min-h-[44px]',
      lg: 'text-lg px-8 py-3 min-h-[48px]',
    };

    return (
      <button
        ref={ref}
        className={cn(
          baseStyles,
          variants[variant],
          sizes[size],
          fullWidth && 'w-full',
          className
        )}
        disabled={disabled || isLoading}
        {...props}
      >
        {isLoading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
        {!isLoading && icon && icon}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';

export default Button;
