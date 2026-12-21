import { useDeploymentConfig } from '../../providers/DeploymentProvider.js';
import { SimpleTooltip } from '../ui/tooltip.js';

export function AppVersion() {
  const config = useDeploymentConfig();
  const version = config.buildInfo?.version;

  if (!version) {
    return null;
  }

  return (
    <SimpleTooltip title="Curvenote SCMS Version">
      <div className="flex items-center px-2 text-xs border-l border-r sm:px-3 text-muted-foreground">
        v{version}
      </div>
    </SimpleTooltip>
  );
}
