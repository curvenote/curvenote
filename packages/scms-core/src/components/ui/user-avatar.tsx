import { cn } from '../../utils/cn.js';
import { userAvatarColor, userInitials } from '../../utils/userAvatar.js';
import { Avatar, AvatarFallback, AvatarImage } from '@curvenote/design/avatar';

/**
 * A user's picture: their profile photo, or their initials on a color picked from their id
 * while there's no photo or it's still loading. Sized in pixels.
 */
export function UserAvatar({
  user,
  size,
  className,
}: {
  user: { id: string; name?: string | null; photo?: string | null };
  size: number;
  className?: string;
}) {
  return (
    <Avatar className={cn('shrink-0', className)} style={{ width: size, height: size }}>
      {user.photo && <AvatarImage src={user.photo} alt="" className="object-cover" />}
      <AvatarFallback
        className={cn('font-medium text-white', userAvatarColor(user.id))}
        style={{ fontSize: Math.max(8, Math.round(size * 0.38)) }}
      >
        {userInitials(user.name)}
      </AvatarFallback>
    </Avatar>
  );
}
