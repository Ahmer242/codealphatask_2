import { z } from '@/lib/zod-csp';

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Password must be at most ${PASSWORD_MAX_LENGTH} characters`);

export const registerSchema = z.object({
  fullName: z.string().trim().min(1, 'Full name is required').max(120, 'Full name is too long'),
  email: z.string().trim().email('Please enter a valid email address').max(254),
  password: passwordSchema,
});

export const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').max(254),
  password: z.string().min(1, 'Password is required').max(PASSWORD_MAX_LENGTH),
  turnstileToken: z.string().trim().max(4096).optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address').max(254),
});

export const updatePasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const addressInputSchema = z.object({
  label: z.string().trim().max(60).optional().default('Home'),
  first_name: z.string().trim().min(1, 'First name is required').max(80),
  last_name: z.string().trim().min(1, 'Last name is required').max(80),
  address_line1: z.string().trim().min(3, 'Street address is required').max(250),
  address_line2: z.string().trim().max(250).optional().default(''),
  city: z.string().trim().min(2, 'City is required').max(100),
  state: z.string().trim().min(2, 'Province or state is required').max(100),
  postal_code: z.string().trim().min(3, 'Postal code is required').max(32),
  country: z.string().trim().min(2, 'Country is required').max(40).optional().default('PK'),
  phone: z.string().trim().min(7, 'Phone number is required').max(40),
  is_default: z.boolean().optional().default(false),
});

export const accountDeletionSchema = z.object({
  reason: z.string().trim().max(500).optional().default(''),
  confirmText: z.literal('DELETE', {
    message: 'Please type DELETE to confirm.',
  }),
});
