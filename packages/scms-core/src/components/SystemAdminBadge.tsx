import { Zap } from 'lucide-react';
import { Badge } from '@curvenote/design/badge';

/**
 * Used to decorate pages that are accessible because of the users System Admin role
 */
export function SystemAdminBadge() {
  return (
    <Badge variant="yellow" className="mr-2">
      <Zap data-icon="inline-start" aria-hidden />
      System admin
    </Badge>
  );
}
