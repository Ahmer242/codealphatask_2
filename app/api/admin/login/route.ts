import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isAdminAppMetadata } from '@/lib/admin-auth-check';
import { recordAdminAuditLog } from '@/lib/admin-auth';
import { SESSION_COOKIE } from '@/lib/admin-session';
import { createClient } from '@/lib/supabase/server';

const adminLoginSchema = z
  .object({
    email: z.string().trim().email('Please enter a valid admin email address.').max(254),
    password: z.string().min(1, 'Password is required.').max(500),
  })
  .strict();

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid request payload' },
      { status: 400 },
    );
  }

  const parsed = adminLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: 'A valid admin email and password are required.' },
      { status: 400 },
    );
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: parsed.data.email.trim().toLowerCase(),
      password: parsed.data.password,
    });

    if (error || !data.user) {
      return NextResponse.json(
        { success: false, error: 'Invalid email or password.' },
        { status: 401 },
      );
    }

    if (!isAdminAppMetadata(data.user)) {
      await supabase.auth.signOut();
      return NextResponse.json(
        {
          success: false,
          error: 'Access denied. This account does not have admin role in app_metadata.',
        },
        { status: 403 },
      );
    }

    await recordAdminAuditLog({
      actorUserId: data.user.id,
      actorEmail: data.user.email ?? null,
      action: 'admin.login',
      entityType: 'auth_session',
      entityId: data.user.id,
    });

    const response = NextResponse.json({
      success: true,
      user: { id: data.user.id, email: data.user.email ?? null },
    });
    // Clear any legacy admin cookie if present.
    response.cookies.set(SESSION_COOKIE, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
    return response;
  } catch (err) {
    console.error('[POST /api/admin/login]', err);
    return NextResponse.json(
      { success: false, error: 'Unable to sign in right now.' },
      { status: 500 },
    );
  }
}
