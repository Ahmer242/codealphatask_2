import { NextResponse, type NextRequest } from 'next/server';
import { z } from '@/lib/zod-csp';
import { addressInputSchema } from '@/lib/auth-validation';
import { createClient } from '@/lib/supabase/server';

const addressIdSchema = z.string().uuid('Invalid address identifier');

const patchAddressSchema = z.object({
  id: addressIdSchema,
  is_default: z.boolean().optional(),
});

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
      .from('addresses')
      .select(
        'id, label, first_name, last_name, address_line1, address_line2, city, state, postal_code, country, phone, is_default, created_at',
      )
      .eq('user_id', user.id)
      .order('is_default', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[account/addresses] fetch failed:', error);
      return NextResponse.json(
        { success: false, error: 'Failed to load saved addresses' },
        { status: 500 },
      );
    }

    return NextResponse.json({ success: true, data: data ?? [] });
  } catch (err) {
    console.error('[account/addresses] GET unexpected error:', err);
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

  const parsed = addressInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        success: false,
        error: parsed.error.issues[0]?.message || 'Please check your address details.',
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

    const { count } = await supabase
      .from('addresses')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id);

    const makeDefault = parsed.data.is_default || (count ?? 0) === 0;

    if (makeDefault) {
      await supabase
        .from('addresses')
        .update({ is_default: false })
        .eq('user_id', user.id);
    }

    const { data, error } = await supabase
      .from('addresses')
      .insert({
        user_id: user.id,
        label: parsed.data.label || 'Home',
        first_name: parsed.data.first_name,
        last_name: parsed.data.last_name,
        address_line1: parsed.data.address_line1,
        address_line2: parsed.data.address_line2 || null,
        city: parsed.data.city,
        state: parsed.data.state,
        postal_code: parsed.data.postal_code,
        country: parsed.data.country || 'PK',
        phone: parsed.data.phone,
        is_default: makeDefault,
      })
      .select(
        'id, label, first_name, last_name, address_line1, address_line2, city, state, postal_code, country, phone, is_default, created_at',
      )
      .single();

    if (error || !data) {
      console.error('[account/addresses] insert failed:', error);
      return NextResponse.json(
        { success: false, error: 'Failed to save shipping address' },
        { status: 500 },
      );
    }

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err) {
    console.error('[account/addresses] POST unexpected error:', err);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid request body' }, { status: 400 });
  }

  const parsed = patchAddressSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || 'Invalid update request' },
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

    if (parsed.data.is_default) {
      await supabase
        .from('addresses')
        .update({ is_default: false })
        .eq('user_id', user.id);
    }

    const { data, error } = await supabase
      .from('addresses')
      .update({ is_default: parsed.data.is_default ?? true })
      .eq('id', parsed.data.id)
      .eq('user_id', user.id)
      .select(
        'id, label, first_name, last_name, address_line1, address_line2, city, state, postal_code, country, phone, is_default, created_at',
      )
      .maybeSingle();

    if (error) {
      console.error('[account/addresses] update failed:', error);
      return NextResponse.json(
        { success: false, error: 'Failed to update address' },
        { status: 500 },
      );
    }

    if (!data) {
      return NextResponse.json(
        { success: false, error: 'Address not found' },
        { status: 404 },
      );
    }

    return NextResponse.json({ success: true, data });
  } catch (err) {
    console.error('[account/addresses] PATCH unexpected error:', err);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('id');
  const parsedId = addressIdSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ success: false, error: 'Invalid address ID' }, { status: 400 });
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

    const { error } = await supabase
      .from('addresses')
      .delete()
      .eq('id', parsedId.data)
      .eq('user_id', user.id);

    if (error) {
      console.error('[account/addresses] delete failed:', error);
      return NextResponse.json(
        { success: false, error: 'Failed to delete address' },
        { status: 500 },
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('[account/addresses] DELETE unexpected error:', err);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 },
    );
  }
}
