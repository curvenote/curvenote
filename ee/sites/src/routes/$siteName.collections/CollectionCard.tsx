import { useEffect } from 'react';
import { Link, useFetcher } from 'react-router';
import { cn, ui } from '@curvenote/scms-core';
import { Badge } from '@curvenote/design/badge';
import { MoreVertical, LockOpen, Lock, SquareCheckBig, Shapes, Files } from 'lucide-react';
import { plural } from 'myst-common';

export function CollectionCard({ collection, siteName }: { collection: any; siteName: string }) {
  const title = collection.content?.title ?? collection.name;
  const description = collection.content?.description ?? 'No description';
  const submissionsUrl = `/app/sites/${siteName}/submissions?page=1&perPage=30&collectionIds=${encodeURIComponent(collection.id)}`;
  const fetcher = useFetcher<{ error?: string | { message?: string } }>();
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data?.error) {
      const { error } = fetcher.data;
      ui.toastError(typeof error === 'string' ? error : (error.message ?? 'Something went wrong'));
    }
  }, [fetcher.state, fetcher.data]);
  const submissionsCount = collection._count.submissions;

  return (
    <ui.Card className="p-4 relative transition-colors border rounded-md group">
      <div className="flex flex-col gap-2 p-5">
        <Link
          to={`${collection.name}`}
          tabIndex={0}
          aria-label={title}
          className="block focus:outline-none"
        >
          <div className="flex items-start justify-between cursor-pointer">
            <div>
              <div className="mb-3 text-2xl font-semibold">{title}</div>
              <div className="mb-4 text-sm">{description}</div>
            </div>
            <div onClick={(e) => e.stopPropagation()}>
              <ui.Menu>
                <ui.MenuTrigger asChild>
                  <ui.Button variant="ghost" size="icon-sm" aria-label="Open menu">
                    <MoreVertical className="w-5 h-5 text-muted-foreground" />
                  </ui.Button>
                </ui.MenuTrigger>
                <ui.MenuContent align="end" className="min-w-[200px]">
                  <fetcher.Form method="post">
                    <input type="hidden" name="collectionId" value={collection.id} />
                    <input type="hidden" name="intent" value="delete-collection" />
                    <ui.MenuItem
                      disabled={!!submissionsCount}
                      onClick={(e) => {
                        if (
                          submissionsCount ||
                          !window.confirm('Are you sure you want to delete this collection?')
                        ) {
                          e.preventDefault();
                        } else {
                          const formData = new FormData();
                          formData.append('intent', 'delete-collection');
                          formData.append('collectionId', collection.id);
                          fetcher.submit(formData, { method: 'post' });
                        }
                      }}
                      className={cn(submissionsCount && 'opacity-50 cursor-not-allowed')}
                    >
                      Delete Collection…
                    </ui.MenuItem>
                  </fetcher.Form>
                </ui.MenuContent>
              </ui.Menu>
            </div>
          </div>
          <div className="mt-2 text-sm text-muted-foreground">
            {collection.kindsInCollection && collection.kindsInCollection.length > 0 ? (
              <span>
                <Shapes className="inline mr-1 w-4 h-4 text-primary" />
                {collection.kindsInCollection.map((kic: any, i: number) => (
                  <span key={i}>
                    {kic.kind.content?.title ?? kic.kind.name}
                    {i < collection.kindsInCollection.length - 1 ? ', ' : ''}
                  </span>
                ))}
              </span>
            ) : (
              <span className="text-muted-foreground">
                <Shapes className="inline mr-1 w-4 h-4 text-muted-foreground" />
                No kinds defined
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2 items-center justify-between mt-4">
            <div className="flex items-center gap-2">
              <div className="flex items-center text-sm">
                {collection.open ? (
                  <span className="flex items-center text-success">
                    <LockOpen className="inline w-4 h-4 mr-1" />
                    <span>Open</span>
                  </span>
                ) : (
                  <span className="flex items-center text-destructive">
                    <Lock className="inline w-4 h-4 mr-1" />
                    <span>Closed</span>
                  </span>
                )}
              </div>
              <div className="flex items-center text-sm text-success">
                {collection.default && (
                  <>
                    <SquareCheckBig className="inline w-4 h-4 mr-1" />
                    <span>Default</span>
                  </>
                )}
              </div>
            </div>
            <Badge variant="outline" className="max-w-full font-mono" title={collection.name}>
              <span className="min-w-0 truncate">{collection.name}</span>
            </Badge>
          </div>
        </Link>
        <div className="mt-4">
          {submissionsCount ? (
            <ui.Button asChild variant="outline" size="sm" className="w-full">
              <Link
                to={submissionsUrl}
                aria-label={`View submissions for ${title}`}
                onClick={(e) => e.stopPropagation()}
              >
                <Files className="w-4 h-4" />
                {`View ${plural('%s submission(s)', submissionsCount)}`}
              </Link>
            </ui.Button>
          ) : (
            <div className="inline-flex gap-2 justify-center items-center px-3 py-2 w-full text-xs font-medium rounded bg-muted text-muted-foreground">
              <Files className="w-4 h-4" />
              No submissions
            </div>
          )}
        </div>
      </div>
    </ui.Card>
  );
}
