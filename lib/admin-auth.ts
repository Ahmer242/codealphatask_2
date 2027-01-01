import 'server-only';

import { isAdminAppMetadata } from '@/lib/admin-auth-check';
import { createClient, getServiceSupabase } from '@/lib/supabase/server';

export interface VerifiedAdminUser {
  id: string;
  email: string | null;
}

/**
 * Checks whether the current authenticated request belongs to an admin
 * whose server-controlled app_metadata grants admin role.
 */
export async function is_admin(): Promise<boolean> {
  return (await getVerifiedAdminUser()) !== null;
}

export async function getVerifiedAdminUser(): Promise<VerifiedAdminUser | null> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user || !isAdminAppMetadata(user)) {
      return null;
    }

    return {
      id: user.id,
      email: user.email ?? null,
    };
  } catch {
    return null;
  }
}

export async function requireAdminUser(): Promise<VerifiedAdminUser> {
  const admin = await getVerifiedAdminUser();
  if (!admin) {
    throw new Error('Unauthorized: admin privileges in app_metadata are required.');
  }
  return admin;
}

export interface AdminAuditEntryInput {
  actorUserId: string;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
}

export async function recordAdminAuditLog(entry: AdminAuditEntryInput): Promise<void> {
  try {
    const supabase = getServiceSupabase();
    const { error } = await supabase.from('admin_audit_logs').insert({
      actor_user_id: entry.actorUserId,
      actor_email: entry.actorEmail ?? null,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId ?? null,
      details: entry.details ?? {},
    });

    if (error && error.code !== '42P01' && error.code !== 'PGRST205') {
      console.error('[admin-audit] insert failed:', error.message);
    }
  } catch (err) {
    console.error('[admin-audit] unexpected error:', err);
  }
}
