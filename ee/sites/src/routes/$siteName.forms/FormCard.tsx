import { useEffect } from 'react';
import { Link, useFetcher } from 'react-router';
import { ui } from '@curvenote/scms-core';
import { Badge } from '@curvenote/design/badge';
import { MoreVertical, FileText, ExternalLink } from 'lucide-react';

export function FormCard({ form, siteName }: { form: any; siteName: string }) {
  const title = form.data?.title ?? form.name;
  const description = form.data?.description ?? 'No description';
  const fetcher = useFetcher<{ error?: string | { message?: string } }>();
  useEffect(() => {
    if (fetcher.state === 'idle' && fetcher.data?.error) {
      const { error } = fetcher.data;
      ui.toastError(typeof error === 'string' ? error : (error.message ?? 'Something went wrong'));
    }
  }, [fetcher.state, fetcher.data]);
  return (
    <Link to={`${form.name}`} tabIndex={0} aria-label={title} className="block focus:outline-none">
      <ui.Card className="p-4 relative transition-colors border rounded-md cursor-pointer group">
        <div className="flex flex-col gap-2 p-5">
          <div className="flex items-start justify-between">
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
                <ui.MenuContent align="end">
                  <fetcher.Form method="post">
                    <input type="hidden" name="formId" value={form.id} />
                    <input type="hidden" name="intent" value="delete-form" />
                    <ui.MenuItem
                      onClick={(e) => {
                        if (window.confirm('Are you sure you want to delete this form?')) {
                          const formData = new FormData();
                          formData.append('intent', 'delete-form');
                          formData.append('formId', form.id);
                          fetcher.submit(formData, { method: 'post' });
                        } else {
                          e.preventDefault();
                        }
                      }}
                    >
                      Delete Form…
                    </ui.MenuItem>
                  </fetcher.Form>
                </ui.MenuContent>
              </ui.Menu>
            </div>
          </div>
          <div className="flex gap-2 items-center text-sm text-muted-foreground">
            <FileText className="w-4 h-4" />
            <span>Kind: {form.kind?.content?.title ?? form.kind?.name ?? 'Unknown'}</span>
          </div>
          {form.collections && form.collections.length > 0 && (
            <div className="text-sm text-muted-foreground">
              <span>
                Collections: {form.collections.map((cif: any) => cif.collection.name).join(', ')}
              </span>
            </div>
          )}
          <div className="flex flex-wrap gap-2 items-center justify-between mt-4">
            <a
              href={`/forms/${siteName}/${form.name}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="flex gap-1 items-center text-sm text-link hover:underline"
            >
              View Form
              <ExternalLink className="inline-block w-3 h-3 align-middle" />
            </a>
            <Badge variant="outline" className="max-w-full font-mono" title={form.name}>
              <span className="min-w-0 truncate">{form.name}</span>
            </Badge>
          </div>
        </div>
      </ui.Card>
    </Link>
  );
}
