import { NextResponse } from 'next/server';
import { getVerifiedAdminUser } from '@/lib/admin-auth';
import { getDashboardStats } from '@/lib/supabase/db';

// GET /api/admin/stats — fetch real-time dashboard statistics
export async function GET() {
  try {
    const admin = await getVerifiedAdminUser();
    if (!admin) {
      return NextResponse.json({ success: false, error: 'Unauthorized admin access' }, { status: 401 });
    }

    const stats = await getDashboardStats();
    return NextResponse.json({ success: true, data: stats });
  } catch (error) {
    console.error('[GET /api/admin/stats]', error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : 'Failed to fetch admin stats' },
      { status: 500 },
    );
  }
}
