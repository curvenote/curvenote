import { useFetcher } from 'react-router';
import { ui } from '@curvenote/scms-core';
import { useEffect, useState } from 'react';
import { Download, ShieldCheck } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@curvenote/design/table';
import type { FontFace, FontLicense, FontSlot, ThemeFontsConfig } from '../../themeConfig/types.js';
import { FONT_SLOTS, fontSlotSource } from '../../themeConfig/fonts.js';
import { SLOT_LABELS } from '../../themeConfig/validate.js';
import { Checkbox } from '@curvenote/design/checkbox';
import { Spinner } from '@curvenote/design/spinner';

/**
 * Platform-admin check of a site's font paperwork. Site admins upload the files on Website &
 * Design; only here — behind the Advanced page's system-admin scope — can they be marked as
 * read and accepted.
 */
function describeWeight(weight: FontFace['weight']) {
  if (weight === undefined) return '400';
  return typeof weight === 'string' ? `variable ${weight.replace(' ', '–')}` : String(weight);
}

/** Every font the site asks the theme to load, self-hosted or from Google, slot by slot. */
function RequestedFonts({ fonts }: { fonts: ThemeFontsConfig | undefined }) {
  const rows = FONT_SLOTS.map((name) => ({ name, slot: fonts?.[name] })).filter(
    (row): row is { name: (typeof FONT_SLOTS)[number]; slot: FontSlot } => !!row.slot,
  );
  if (!rows.length) {
    return <p className="text-sm text-muted-foreground">No custom fonts configured.</p>;
  }
  return (
    <Table>
      <TableHeader>
        <TableRow className="text-xs hover:bg-transparent">
          <TableHead className="pr-4 pl-0 h-8 text-muted-foreground">Slot</TableHead>
          <TableHead className="pr-4 pl-0 h-8 text-muted-foreground">Family</TableHead>
          <TableHead className="pr-4 pl-0 h-8 text-muted-foreground">Source</TableHead>
          <TableHead className="pl-0 h-8 text-muted-foreground">Variants</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody className="align-top">
        {rows.map(({ name, slot }) => {
          const source = fontSlotSource(slot);
          return (
            <TableRow key={name} className="hover:bg-transparent">
              <TableCell className="py-2 pr-4 pl-0 align-top">{SLOT_LABELS[name]}</TableCell>
              <TableCell className="py-2 pr-4 pl-0 align-top whitespace-normal">
                {slot.family}
                {slot.fallback && (
                  <span className="block text-xs text-muted-foreground">
                    fallback: {slot.fallback}
                  </span>
                )}
              </TableCell>
              <TableCell className="py-2 pr-4 pl-0 align-top">
                {source === 'custom' ? 'Uploaded' : source === 'google' ? 'Google Fonts' : 'Stack'}
              </TableCell>
              <TableCell className="py-2 pl-0 align-top whitespace-normal">
                {source === 'custom' && (
                  <ul className="space-y-1">
                    {(slot.faces ?? []).map((face) => (
                      <li key={face.src} className="flex items-center gap-2">
                        <span className="w-32 text-xs shrink-0 text-muted-foreground">
                          {describeWeight(face.weight)}
                          {face.style === 'italic' ? ' italic' : ''}
                        </span>
                        <a
                          href={face.src}
                          download
                          className="min-w-0 truncate underline underline-offset-2"
                          title={face.src}
                        >
                          {face.src.split('/').pop()}
                        </a>
                      </li>
                    ))}
                    {!slot.faces?.length && (
                      <li className="text-xs text-muted-foreground">No files</li>
                    )}
                  </ul>
                )}
                {source === 'google' && (
                  <span className="text-xs text-muted-foreground">
                    weights {(slot.weights ?? [400, 700]).join(', ')}
                    {slot.italic ? ' + italic' : ''}
                    {slot.display ? ` · ${slot.display}` : ''}
                  </span>
                )}
                {source === 'stack' && <span className="text-xs text-muted-foreground">—</span>}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

export function FontLicenseForm({
  license,
  fonts,
}: {
  license: FontLicense | undefined;
  fonts: ThemeFontsConfig | undefined;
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
  const savedVerified = !!license?.verified;
  const [verified, setVerified] = useState(savedVerified);
  const dirty = verified !== savedVerified;
  const files = license?.files ?? [];

  return (
    <ui.Card className="px-6 py-4 space-y-4">
      <h2>Fonts &amp; License</h2>
      <p className="text-sm font-light">
        What the site asks the theme to load, and the files it uploaded to show it may serve the
        self-hosted ones. Read them, then mark the license as verified; the site sees the result on
        Website &amp; Design.
      </p>
      <h3 className="text-sm font-medium">Requested fonts</h3>
      <RequestedFonts fonts={fonts} />
      <h3 className="pt-2 text-sm font-medium">License files</h3>
      {files.length === 0 ? (
        <p className="text-sm text-muted-foreground">No license files uploaded.</p>
      ) : (
        <ul className="space-y-1">
          {files.map((file) => (
            <li key={file.src} className="flex items-center gap-2 text-sm">
              <a
                href={file.src}
                download={file.name}
                className="flex-1 min-w-0 truncate underline underline-offset-2"
                title={file.name}
              >
                {file.name}
              </a>
              <ui.SimpleTooltip title="Download">
                <ui.Button
                  asChild
                  variant="ghost"
                  size="icon-xs"
                  className="shrink-0 text-muted-foreground hover:text-foreground"
                >
                  <a href={file.src} download={file.name} aria-label={`Download ${file.name}`}>
                    <Download className="w-3.5 h-3.5" />
                  </a>
                </ui.Button>
              </ui.SimpleTooltip>
            </li>
          ))}
        </ul>
      )}
      <fetcher.Form method="POST" className="m-0 space-y-4" onSubmit={() => undefined}>
        <input type="hidden" name="formAction" value="font-license" />
        <input type="hidden" name="verified" value={verified ? 'true' : 'false'} />
        <div className="flex items-center space-x-2">
          <Checkbox
            id="settings.fontLicenseVerified"
            checked={verified}
            disabled={files.length === 0}
            onCheckedChange={(checked: boolean) => setVerified(checked === true)}
          />
          <label
            htmlFor="settings.fontLicenseVerified"
            className="flex items-center gap-1.5 text-sm"
          >
            <ShieldCheck className="w-4 h-4 text-muted-foreground" />
            License verified
          </label>
        </div>
        <div className="flex justify-end space-x-3">
          <ui.Button
            type="button"
            variant="secondary"
            disabled={!dirty || fetcher.state !== 'idle'}
            onClick={() => setVerified(savedVerified)}
          >
            Reset
          </ui.Button>
          <ui.Button
            variant="default"
            disabled={fetcher.state === 'submitting' || !dirty || fetcher.state !== 'idle'}
            type="submit"
          >
            {fetcher.state === 'submitting' && <Spinner data-icon="inline-start" />}
            Save
          </ui.Button>
        </div>
      </fetcher.Form>
    </ui.Card>
  );
}
