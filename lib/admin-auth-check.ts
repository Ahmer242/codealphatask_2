export interface AuthUserMetadataCarrier {
  app_metadata?: Record<string, unknown> | null;
}

/**
 * Verifies admin privilege strictly from server-controlled app_metadata
 * (never from user-editable user_metadata).
 */
export function isAdminAppMetadata(user: AuthUserMetadataCarrier | null | undefined): boolean {
  if (!user || !user.app_metadata || typeof user.app_metadata !== 'object') {
    return false;
  }
  return user.app_metadata.role === 'admin' || user.app_metadata.is_admin === true;
}
