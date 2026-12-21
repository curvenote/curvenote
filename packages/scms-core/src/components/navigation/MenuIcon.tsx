import {
  Cpu,
  Database,
  LandPlot,
  Sparkles,
  Package,
  FileBadge,
  Library,
  Truck,
  LineChart,
  Pickaxe,
  KeyRound,
  Settings,
  Send,
  Files,
  Zap,
  LockKeyhole,
  House,
  Inbox,
  Users,
  Settings2,
  Store,
  Search,
  User,
  Link2,
  Upload,
  FileText,
  Book,
  Palette,
  PlugZap,
  GitBranch,
  ShieldCheck,
  RefreshCw,
  Mail,
  Ship,
  UserPlus,
  UserCheck,
  LayoutDashboard,
  SquareLibrary,
  SquarePlay,
  Share2,
  GraduationCap,
  HelpCircle,
  ClipboardList,
  Network,
  UserKey,
  Clock,
  Tags,
  FileStack,
  SearchCheck,
  type LucideIcon,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { cn } from '../../utils/index.js';
import type { ClientExtension } from '../../modules/extensions/types.js';
import { getExtensionIcon } from '../../modules/extensions/icons.js';

/** A menu icon: a Lucide icon, or an extension's. */
export type MenuIconComponent = ComponentType<{ className?: string }>;

/**
 * The icon for a menu item's name (`site`, `work.details`, `inbox`, …): an extension's icon
 * when one of `extensions` has that id, else one of ours, else a book.
 */
export function menuIconComponent(name: string, extensions?: ClientExtension[]): MenuIconComponent {
  // Extension icons must be passed as props since loading is async
  if (extensions) {
    const ExtensionIcon = getExtensionIcon(extensions, name);
    if (ExtensionIcon) return ExtensionIcon;
  }
  return builtInIcon(name);
}

function builtInIcon(name: string): LucideIcon {
  switch (name) {
    case 'site':
    case 'venues':
      return LandPlot;
    case 'settings':
      return Settings;
    case 'work.details':
    case 'file-text':
      return FileText;
    case 'work.checks':
    case 'shield-check':
      return ShieldCheck;
    case 'work.submissions':
      return Send;
    case 'work.files':
    case 'files':
      return Files;
    case 'zap':
      return Zap;
    case 'lock-keyhole':
      return LockKeyhole;
    case 'house':
      return House;
    case 'platform.messages':
    case 'inbox':
      return Inbox;
    case 'submissions':
    case 'store':
      return Store;
    case 'admin.users':
      return UserKey;
    case 'system.users':
    case 'work.users':
    case 'platform.users':
    case 'users':
      return Users;
    case 'user':
    case 'settings.account':
      return User;
    case 'admin.settings':
    case 'settings-2':
      return Settings2;
    case 'admin.advanced':
    case 'pickaxe':
      return Pickaxe;
    case 'admin.storage':
    case 'package':
      return Package;
    case 'admin.domains':
    case 'landplot':
      return LandPlot;
    case 'admin.new-site':
    case 'sparkles':
      return Sparkles;
    case 'admin.kinds':
    case 'file-badge':
      return FileBadge;
    case 'admin.collections':
    case 'library':
      return Library;
    case 'admin.tags':
      return Tags;
    case 'admin.forms':
    case 'clipboard-list':
      return ClipboardList;
    case 'admin.migrate':
    case 'truck':
      return Truck;
    case 'admin.submissions':
      return Send;
    case 'platform.workflows':
    case 'admin.workflows':
      return GitBranch;
    case 'line-chart':
    case 'admin.analytics':
    case 'platform.analytics':
    case 'admin.analytics-events':
    case 'platform.analytics-events':
      return LineChart;
    case 'key-round':
    case 'settings.tokens':
      return KeyRound;
    case 'admin.doi':
    case 'settings.linked-accounts':
      return Link2;
    case 'upload':
      return Upload;
    case 'admin.website':
    case 'admin.design':
    case 'palette':
      return Palette;
    case 'admin.extensions':
    case 'platform.extensions':
    case 'plug-zap':
      return PlugZap;
    case 'compliance':
      return ShieldCheck;
    case 'status':
    case 'workflow-sync':
    case 'grants-sync':
    case 'sync':
      return RefreshCw;
    case 'search':
      return Search;
    case 'admin.email-test':
    case 'settings.emails':
      return Mail;
    case 'admin.services':
    case 'network':
      return Network;
    case 'platform':
    case 'ship':
      return Ship;
    case 'user-plus':
    case 'platform.onboarding':
      return UserPlus;
    case 'platform.pending-approval':
      return UserCheck;
    case 'submission.overview':
    case 'layout-dashboard':
      return LayoutDashboard;
    case 'submission.versions':
    case 'file-stack':
      return FileStack;
    case 'submission.seo':
    case 'search-check':
      return SearchCheck;
    case 'square-library':
      return SquareLibrary;
    case 'admin.jobs':
    case 'square-play':
      return SquarePlay;
    case 'admin.cron':
    case 'clock':
      return Clock;
    case 'admin.compute':
    case 'admin.compute-hubs':
    case 'cpu':
      return Cpu;
    case 'admin.database':
    case 'database':
      return Database;
    case 'share':
      return Share2;
    case 'graduation-cap':
      return GraduationCap;
    case 'help-circle':
    case 'help':
      return HelpCircle;
    default:
      return Book;
  }
}

export function MenuIcon({
  className,
  name,
  extensions,
}: {
  className?: string;
  name: string;
  extensions?: ClientExtension[];
}) {
  const Icon = menuIconComponent(name, extensions);
  return <Icon className={cn('w-5 h-5 stroke-[1.5px]', className)} />;
}
