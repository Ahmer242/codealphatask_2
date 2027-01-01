import { NextResponse } from 'next/server';
import { getVerifiedAdminUser, recordAdminAuditLog } from '@/lib/admin-auth';
import { SESSION_COOKIE } from '@/lib/admin-session';
import { createClient } from '@/lib/supabase/server';

export async function POST() {
  try {
    const admin = await getVerifiedAdminUser();
    if (admin) {
      await recordAdminAuditLog({
        actorUserId: admin.id,
        actorEmail: admin.email,
        action: 'admin.logout',
        entityType: 'auth_session',
        entityId: admin.id,
      });
    }

    const supabase = await createClient();
    await supabase.auth.signOut();
  } catch (err) {
    console.error('[POST /api/admin/logout]', err);
  }

  const response = NextResponse.json({ success: true });
  response.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
  return response;
}
