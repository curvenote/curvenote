import { useEffect, useState } from 'react';
import { useFetcher } from 'react-router';
import { ui } from '@curvenote/scms-core';
import { InfoIcon } from 'lucide-react';
import type { SiteDTO } from '@curvenote/common';
import type { SiteWithAppData } from '../../backend/db.server.js';
import { CurvenoteSupportLink } from '../../components/ContactCurvenote.js';
import { makePrivateWarning } from './SiteSettingsForm.utils.js';
import { Checkbox } from '@curvenote/design/checkbox';
import { Input } from '@curvenote/design/input';
import { Label } from '@curvenote/design/label';
import { Textarea } from '@curvenote/design/textarea';

export function SiteSettingsForm({
  site,
  siteWithAppData,
  liveDoiCount,
  canOverrideDoiLock,
  canManageCompute,
}: {
  site: SiteDTO;
  liveDoiCount: number;
  canOverrideDoiLock: boolean;
  canManageCompute: boolean;
  siteWithAppData: SiteWithAppData;
}) {
  const fetcher = useFetcher<{ error?: string | { message?: string }; info?: string }>();
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data) {
      const { error } = fetcher.data;
      if (error) {
        ui.toastError(
          typeof error === 'string' ? error : (error.message ?? 'Something went wrong'),
        );
      } else if (fetcher.data.info) {
        ui.toastSuccess(fetcher.data.info);
      }
    }
  }, [fetcher.state, fetcher.data]);
  const saved = {
    title: site.title ?? '',
    description: site.description ?? '',
    private: !!site.private,
    magicLinksEnabled: siteWithAppData.data?.magicLinksEnabled ?? false,
    computeEnabled: siteWithAppData.data?.computeEnabled ?? false,
  };
  const [title, setTitle] = useState(saved.title);
  const [description, setDescription] = useState(saved.description);
  const [isPrivate, setIsPrivate] = useState(saved.private);
  const [magicLinksEnabled, setMagicLinksEnabled] = useState(saved.magicLinksEnabled);
  const [computeEnabled, setComputeEnabled] = useState(saved.computeEnabled);
  const dirty =
    title !== saved.title ||
    description !== saved.description ||
    isPrivate !== saved.private ||
    magicLinksEnabled !== saved.magicLinksEnabled ||
    computeEnabled !== saved.computeEnabled;
  const busy = fetcher.state === 'submitting';
  const privateLocked = !saved.private && liveDoiCount > 0 && !canOverrideDoiLock;
  const confirmMakingPrivate = (event: React.FormEvent<HTMLFormElement>) => {
    const warning = makePrivateWarning({
      wasPrivate: saved.private,
      makePrivate: isPrivate,
      liveDoiCount,
    });
    if (warning && !window.confirm(warning)) event.preventDefault();
  };

  const handleReset = () => {
    setTitle(saved.title);
    setDescription(saved.description);
    setIsPrivate(saved.private);
    setMagicLinksEnabled(saved.magicLinksEnabled);
    setComputeEnabled(saved.computeEnabled);
  };

  return (
    <ui.Card className="px-6 py-4 space-y-4">
      <h2>Site Settings</h2>
      <p className="text-sm font-light">Configure core settings for your site.</p>

      <fetcher.Form method="POST" className="m-0 space-y-4" onSubmit={confirmMakingPrivate}>
        <input type="hidden" name="formAction" value="update-site-settings" />
        <input type="hidden" name="siteId" value={site.id} />

        <div className="space-y-2">
          <label htmlFor="title" className="block text-sm font-medium">
            Site Title
          </label>
          <Input
            id="title"
            name="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Enter site title"
            disabled={busy}
          />
        </div>

        <div className="space-y-2">
          <label htmlFor="description" className="block text-sm font-medium">
            Description
          </label>
          <Textarea
            id="description"
            name="description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Enter site description"
            disabled={busy}
          />
        </div>

        <div className="flex items-center space-x-2">
          <Checkbox
            id="private"
            name="private"
            value="private"
            checked={isPrivate}
            onCheckedChange={(checked) => setIsPrivate(checked === true)}
            disabled={busy || privateLocked}
          />
          <Label htmlFor="private">Private site</Label>
          <ui.TooltipProvider>
            <ui.Tooltip>
              <ui.TooltipTrigger asChild>
                <InfoIcon className="w-4 h-4 text-muted-foreground" />
              </ui.TooltipTrigger>
              <ui.TooltipContent sideOffset={5} className="max-w-sm">
                <p>
                  Private sites are only accessible to site members. The private site setting needs
                  to be set in conjunction with the correct theme_config.secure and
                  theme_config.default_workflow options in addition to each collection having the
                  appropriate workflow.
                </p>
              </ui.TooltipContent>
            </ui.Tooltip>
          </ui.TooltipProvider>
        </div>
        {privateLocked && (
          <p className="-mt-2 ml-7 text-sm text-muted-foreground">
            This Site has registered DOIs, so it can't be made private. Contact{' '}
            <CurvenoteSupportLink
              title="Make a Site with DOIs private"
              prompt="Why does this Site need to be private?"
            />{' '}
            if it needs to be.
          </p>
        )}

        <div className="flex items-center space-x-2">
          <Checkbox
            id="magicLinksEnabled"
            name="magicLinksEnabled"
            value="magicLinksEnabled"
            checked={magicLinksEnabled}
            onCheckedChange={(checked) => setMagicLinksEnabled(checked === true)}
            disabled={busy}
          />
          <label htmlFor="magicLinksEnabled" className="text-sm font-medium">
            Enable Access Links (Magic Links)
          </label>
          <ui.TooltipProvider>
            <ui.Tooltip>
              <ui.TooltipTrigger asChild>
                <InfoIcon className="w-4 h-4 text-muted-foreground" />
              </ui.TooltipTrigger>
              <ui.TooltipContent sideOffset={5} className="max-w-sm">
                <p>
                  Enable the creation of secure, time-limited magic links for sharing submissions
                  with reviewers or collaborators. When disabled, the Access Links UI will be hidden
                  from submission detail pages.
                </p>
              </ui.TooltipContent>
            </ui.Tooltip>
          </ui.TooltipProvider>
        </div>

        <div className="flex items-center space-x-2">
          <Checkbox
            id="computeEnabled"
            name="computeEnabled"
            value="computeEnabled"
            checked={computeEnabled}
            onCheckedChange={(checked) => setComputeEnabled(checked === true)}
            disabled={busy || !canManageCompute}
          />
          <label htmlFor="computeEnabled" className="text-sm font-medium">
            Enable Compute
          </label>
          <ui.TooltipProvider>
            <ui.Tooltip>
              <ui.TooltipTrigger asChild>
                <InfoIcon className="w-4 h-4 text-muted-foreground" />
              </ui.TooltipTrigger>
              <ui.TooltipContent sideOffset={5} className="max-w-sm">
                <p>
                  Compute is a usage-based add-on, available on any plan. When it is added here,
                  site admins use the Compute page to choose the site's compute hub and change its
                  compute settings. When it is not, the page asks them to contact sales. Only a
                  Curvenote system admin can change this.
                </p>
              </ui.TooltipContent>
            </ui.Tooltip>
          </ui.TooltipProvider>
        </div>

        <div className="flex justify-end space-x-3">
          <ui.Button
            type="button"
            variant="secondary"
            disabled={!dirty || busy}
            onClick={handleReset}
          >
            Reset
          </ui.Button>
          <ui.Button type="submit" disabled={!dirty || busy} variant="default">
            {busy ? 'Saving...' : 'Save'}
          </ui.Button>
        </div>
      </fetcher.Form>
    </ui.Card>
  );
}
