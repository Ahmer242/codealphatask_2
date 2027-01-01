import { z } from '@/lib/zod-csp';

export const NEWSLETTER_CONSENT_TEXT =
  'I agree to receive MIVESSORA skincare updates and offers by email and understand I can unsubscribe at any time.';

export const contactFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Please enter your name (at least 2 characters).')
      .max(120, 'Name must be 120 characters or fewer.'),
    email: z
      .string()
      .trim()
      .email('Please enter a valid email address.')
      .max(254, 'Email must be 254 characters or fewer.'),
    phone: z
      .string()
      .trim()
      .max(40, 'Phone number must be 40 characters or fewer.')
      .optional()
      .default(''),
    subject: z
      .string()
      .trim()
      .max(200, 'Subject must be 200 characters or fewer.')
      .optional()
      .default(''),
    message: z
      .string()
      .trim()
      .min(5, 'Please enter at least 5 characters in your message.')
      .max(5000, 'Message must be 5000 characters or fewer.'),
    website: z.string().max(200).optional().default(''),
    turnstileToken: z.string().trim().max(4096).optional().default(''),
  })
  .strict();

export type ContactFormInput = z.infer<typeof contactFormSchema>;

export const newsletterFormSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email('Please enter a valid email address.')
      .max(254, 'Email must be 254 characters or fewer.'),
    consent: z
      .boolean()
      .refine((checked) => checked === true, 'Please confirm email consent to subscribe.'),
    website: z.string().max(200).optional().default(''),
    turnstileToken: z.string().trim().max(4096).optional().default(''),
  })
  .strict();

export type NewsletterFormInput = z.infer<typeof newsletterFormSchema>;

export const TOKEN_HEX_PATTERN = /^[a-f0-9]{32,128}$/i;
