import { NextResponse, type NextRequest } from 'next/server';
import { accountDeletionSchema } from '@/lib/auth-validation';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { data, error } = await supabase
      .from('account_deletion_requests')
      .select('id, status, reason, requested_at')
      .eq('user_id', user.id)
      .order('requested_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      // Gracefully report when migration 009 has not yet created the table.
      if (error.code === '42P01' || error.code === 'PGRST205') {
        return NextResponse.json({ success: true, data: null, migrationPending: true });
      }
      console.error('[account/delete-request] GET error:', error);
      return NextResponse.json(
        { success: false, error: 'Unable to check deletion request status' },
        { status: 500 },
      );
    }

    return NextResponse.json({ success: true, data });
  } catch (err) {
    console.error('[account/delete-request] GET unexpected error:', err);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid request body' }, { status: 400 });
  }

  const parsed = accountDeletionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message || 'Please type DELETE to confirm.',
      },
      { status: 400 },
    );
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const { data: existing, error: lookupError } = await supabase
      .from('account_deletion_requests')
      .select('id, status, reason, requested_at')
      .eq('user_id', user.id)
      .eq('status', 'pending')
      .maybeSingle();

    if (lookupError) {
      if (lookupError.code === '42P01' || lookupError.code === 'PGRST205') {
        return NextResponse.json(
          {
            success: false,
            error:
              'Account deletion requests require database migration 009_auth_rls_and_limits.sql to be applied first.',
          },
          { status: 503 },
        );
      }
      console.error('[account/delete-request] lookup error:', lookupError);
      return NextResponse.json(
        { success: false, error: 'Unable to submit request right now' },
        { status: 500 },
      );
    }

    if (existing) {
      return NextResponse.json({
        success: true,
        data: existing,
        alreadyRequested: true,
      });
    }

    const { data, error } = await supabase
      .from('account_deletion_requests')
      .insert({
        user_id: user.id,
        reason: parsed.data.reason || null,
        status: 'pending',
      })
      .select('id, status, reason, requested_at')
      .single();

    if (error || !data) {
      console.error('[account/delete-request] insert error:', error);
      return NextResponse.json(
        { success: false, error: 'Failed to submit deletion request' },
        { status: 500 },
      );
    }

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    console.error('[account/delete-request] POST unexpected error:', err);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 },
    );
  }
}
