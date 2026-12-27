import { useMemo } from 'react';
import { useAuth } from '../context/useAuth.js';

/**
 * The signed-in user as the audit log sees them: uid + the role from their staff membership.
 * Null when signed out or without a role.
 */
export function useAuditActor() {
  const { user, member } = useAuth();
  const role = member?.role;
  return useMemo(
    () => (user && role ? { uid: user.uid, email: user.email, role } : null),
    [user, role]
  );
}
