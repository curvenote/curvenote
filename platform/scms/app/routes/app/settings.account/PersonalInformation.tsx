import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useFetcher, useRevalidator } from 'react-router';
import { AtSign, Pencil, Trash2 } from 'lucide-react';
import {
  ImageEditor,
  PHOTO,
  RemoveImageDialog,
  type ImageEditorProps,
  type ImageSource,
} from '@curvenote/image-editor';
import {
  AuthComponentMap,
  formatAuthProviderDisplayName,
  ui,
  useDeploymentConfig,
} from '@curvenote/scms-core';
import { loadLinkedPhoto, postPhoto, uploadProfilePhoto } from './photo-upload';
import { NAME_MAX, displayNameProblem, usernameProblem } from './profile';
import { Input } from '@curvenote/design/input';

type Result = { ok?: boolean; intent?: string; error?: { message?: string } };
type UsernameCheck = { username?: string; problem?: string | null; error?: { message?: string } };

/** How long typing pauses before a new username is checked. */
const CHECK_AFTER_MS = 350;

/**
 * Photo, display name and username. The photo saves as soon as it's framed; the names save
 * together, on the server. A new username is checked as it's typed: Save stays off until the
 * server says it's free, and the save checks again. The photo is stored on the server too
 * (`photo.server.ts`): the editor uploads it on save, and removing it deletes it.
 */
const PHOTO_WORDS = { ...PHOTO, sources: 'Or use the photo from your account' };

export function PersonalInformation({
  user,
  photo,
  photoOriginal,
  canEdit,
  linkedPhotos,
  photoSource,
}: {
  user: { id: string; display_name: string | null; username: string | null };
  /** The photo's signed address, if there is one. */
  photo: string | null;
  /** The image the photo was framed from, and how: the editor reframes from it. */
  photoOriginal: ImageEditorProps['original'];
  canEdit: boolean;
  /** The linked accounts that have a picture to offer. */
  linkedPhotos: { id: string; provider: string }[];
  /** The provider the saved photo came from, if it came from a linked account. */
  photoSource: string | null;
}) {
  const { authProviders } = useDeploymentConfig();
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState(false);
  const providerBadge = (provider: string, size: number) => {
    const Badge = (AuthComponentMap[provider] as (typeof AuthComponentMap)[string] | undefined)
      ?.Badge;
    return Badge ? <Badge size={size} /> : null;
  };
  const sources: ImageSource[] = linkedPhotos.map(({ id, provider }) => ({
    id,
    label: formatAuthProviderDisplayName(provider, authProviders),
    icon: providerBadge(provider, 16),
    load: (signal) => loadLinkedPhoto(id, signal),
  }));
  const revalidator = useRevalidator();
  const fetcher = useFetcher<Result>();
  const check = useFetcher<UsernameCheck>();
  const savedName = user.display_name ?? '';
  const savedUsername = user.username ?? '';
  const [name, setName] = useState(savedName);
  const [username, setUsername] = useState(savedUsername);

  // Pick up what was saved once the page's data has it.
  useEffect(() => setName(savedName), [savedName]);
  useEffect(() => setUsername(savedUsername), [savedUsername]);

  const nameError = displayNameProblem(name);
  const usernameChanged = username !== savedUsername;
  const formatError = usernameProblem(username, savedUsername);

  // Ask the server whether a new, well-formed username is free, once typing pauses.
  const loadCheck = check.load;
  useEffect(() => {
    if (!usernameChanged || formatError) return;
    const timer = setTimeout(
      () => loadCheck(`/app/settings/account-username?username=${encodeURIComponent(username)}`),
      CHECK_AFTER_MS,
    );
    return () => clearTimeout(timer);
  }, [username, usernameChanged, formatError, loadCheck]);

  const checked = check.state === 'idle' && check.data?.username === username;
  const usernameError =
    formatError ?? (checked ? (check.data?.problem ?? check.data?.error?.message ?? null) : null);
  const usernameFree = !usernameChanged || (checked && !usernameError);
  const usernameHint = !usernameChanged
    ? 'Lowercase letters, numbers and hyphens.'
    : formatError
      ? undefined
      : checked
        ? 'Available.'
        : 'Checking whether it’s free.';

  const changed = name !== savedName || usernameChanged;
  const invalid = !!nameError || !!usernameError || !usernameFree;
  const saving = fetcher.state !== 'idle';

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!changed || invalid || saving) return;
    fetcher.submit(
      {
        intent: 'profile',
        displayName: name.trim(),
        ...(usernameChanged && { username }),
      },
      { method: 'post' },
    );
  };

  const changePhoto = async (src: string | null) => {
    if (src) {
      ui.toastSuccess('Photo saved');
    } else {
      try {
        await postPhoto({ intent: 'photo.remove' });
        ui.toastSuccess('Photo removed');
      } catch (error) {
        ui.toastError('Couldn’t remove your photo', {
          description: (error as Error).message,
        });
      }
    }
    revalidator.revalidate();
  };

  const handled = useRef<Result | undefined>(undefined);
  useEffect(() => {
    const result = fetcher.state === 'idle' ? fetcher.data : undefined;
    if (!result || handled.current === result) return;
    handled.current = result;
    if (result.ok) ui.toastSuccess('Profile saved');
    else ui.toastError('Couldn’t save your profile', { description: result.error?.message });
  }, [fetcher.state, fetcher.data]);

  return (
    <ui.Section>
      <form onSubmit={submit} noValidate>
        <ui.SectionHead title="Personal information">Anyone can see these.</ui.SectionHead>
        <div className="p-5 space-y-6">
          <div className="flex gap-4 items-center">
            {canEdit ? (
              <ImageEditor
                src={photo}
                original={photoOriginal}
                upload={uploadProfilePhoto}
                sources={sources}
                words={PHOTO_WORDS}
                open={editing}
                onOpenChange={setEditing}
                onChange={changePhoto}
                fallback={<ui.UserAvatar user={{ id: user.id, name: savedName }} size={80} />}
                width={80}
              />
            ) : (
              <ui.UserAvatar user={{ id: user.id, name: savedName, photo }} size={80} />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium">Profile photo</p>
                {photoSource && (
                  <ui.Badge variant="outline-muted" size="xs" className="gap-1">
                    <span aria-hidden="true" className="inline-flex empty:hidden">
                      {providerBadge(photoSource, 12)}
                    </span>
                    From {formatAuthProviderDisplayName(photoSource, authProviders)}
                  </ui.Badge>
                )}
              </div>
              {canEdit && (
                <>
                  <p className="text-sm text-muted-foreground">
                    Click your picture, or drop a photo on it, to change it.
                  </p>
                  <div className="mt-1 flex gap-1 -ml-2">
                    <ui.Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditing(true)}
                    >
                      <Pencil className="size-4" />
                      Edit
                    </ui.Button>
                    {photo && (
                      <ui.Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="group/remove"
                        onClick={() => setRemoving(true)}
                      >
                        <Trash2 className="size-4 transition-colors group-hover/remove:text-destructive group-focus-visible/remove:text-destructive" />
                        Remove
                      </ui.Button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
          <div className="grid gap-5 sm:grid-cols-2">
            <ui.Field
              label="Display name"
              count={[name.length, NAME_MAX]}
              error={nameError}
              hint="Your full name, or the one you publish under."
            >
              {(id, describedBy) => (
                <Input
                  id={id}
                  value={name}
                  maxLength={NAME_MAX}
                  disabled={!canEdit}
                  aria-invalid={!!nameError || undefined}
                  aria-describedby={describedBy}
                  onChange={(e) => setName(e.target.value)}
                />
              )}
            </ui.Field>
            <ui.Field label="Username" error={usernameError} hint={usernameHint}>
              {(id, describedBy) => (
                <div className="relative">
                  <AtSign className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none size-4 text-muted-foreground" />
                  <Input
                    id={id}
                    value={username}
                    maxLength={40}
                    disabled={!canEdit}
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-invalid={!!usernameError || undefined}
                    aria-describedby={describedBy}
                    onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, '-'))}
                    className="pl-8"
                  />
                </div>
              )}
            </ui.Field>
          </div>
        </div>
        {canEdit && (
          <div className="flex gap-2 justify-end items-center px-5 py-3 border-t bg-muted/40">
            {changed && (
              <span className="mr-auto text-xs text-muted-foreground">Unsaved changes</span>
            )}
            <ui.Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!changed || saving}
              onClick={() => {
                setName(savedName);
                setUsername(savedUsername);
              }}
            >
              Discard
            </ui.Button>
            <ui.Button type="submit" size="sm" disabled={!changed || invalid || saving}>
              {saving ? 'Saving' : 'Save changes'}
            </ui.Button>
          </div>
        )}
      </form>
      <RemoveImageDialog
        open={removing}
        noun="photo"
        removed="Your initials show in its place."
        onCancel={() => setRemoving(false)}
        onRemove={async () => {
          setRemoving(false);
          await changePhoto(null);
        }}
      />
    </ui.Section>
  );
}
