import { redirect } from 'next/navigation';
import { ClipboardList } from 'lucide-react';
import AdminShell from '@/components/admin/AdminShell';
import Badge from '@/components/ui/Badge';
import { Card, CardContent } from '@/components/ui/Card';
import { getVerifiedAdminUser } from '@/lib/admin-auth';
import { getServiceSupabase } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

interface AuditLogRow {
  id: string;
  actor_email: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export default async function AdminAuditLogPage() {
  const admin = await getVerifiedAdminUser();
  if (!admin) {
    redirect('/admin/login?next=/admin/audit-log');
  }

  const supabase = getServiceSupabase();
  const { data, error } = await supabase
    .from('admin_audit_logs')
    .select('id, actor_email, action, entity_type, entity_id, details, created_at')
    .order('created_at', { ascending: false })
    .limit(100);

  const migrationPending =
    error && (error.code === '42P01' || error.code === 'PGRST205');
  const logs = (data ?? []) as AuditLogRow[];

  return (
    <AdminShell activeSection="audit-log" badgeLabel="Audit Log">
      <div className="max-w-6xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-neutral-900">Admin Audit Log</h1>
          <p className="text-sm text-neutral-600 mt-1">
            Chronological record of admin sign-ins, catalog mutations, inventory updates, order changes, and review moderation.
          </p>
        </div>

        {migrationPending ? (
          <Card>
            <CardContent className="p-6 text-sm text-amber-900 bg-amber-50 rounded-xl">
              Run <code>supabase/migrations/010_catalog_admin_and_audit.sql</code> in Supabase SQL Editor to enable persistent <code>admin_audit_logs</code> storage.
            </CardContent>
          </Card>
        ) : logs.length === 0 ? (
          <Card>
            <CardContent className="p-10 text-center">
              <ClipboardList className="mx-auto h-10 w-10 text-neutral-400 mb-3" aria-hidden="true" />
              <p className="font-semibold text-neutral-900">No audit entries recorded yet</p>
              <p className="text-sm text-neutral-600 mt-1">
                Admin actions will appear here automatically.
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardContent className="p-0 overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-semibold text-neutral-600 uppercase">
                    <th className="p-4">Time</th>
                    <th className="p-4">Admin</th>
                    <th className="p-4">Action</th>
                    <th className="p-4">Entity</th>
                    <th className="p-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {logs.map((entry) => (
                    <tr key={entry.id} className="hover:bg-neutral-50">
                      <td className="p-4 text-xs text-neutral-600 whitespace-nowrap">
                        {new Date(entry.created_at).toLocaleString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="p-4 text-neutral-800">{entry.actor_email || 'Admin'}</td>
                      <td className="p-4">
                        <Badge variant="info">{entry.action}</Badge>
                      </td>
                      <td className="p-4 font-mono text-xs text-neutral-700">
                        {entry.entity_type}
                        {entry.entity_id ? `:${entry.entity_id.slice(0, 8)}` : ''}
                      </td>
                      <td className="p-4 font-mono text-xs text-neutral-600 max-w-md truncate">
                        {JSON.stringify(entry.details)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        )}
      </div>
    </AdminShell>
  );
}
