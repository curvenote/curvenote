import { useState } from 'react';
import type { ActionFunctionArgs, LoaderFunctionArgs, MetaFunction } from 'react-router';
import { data } from 'react-router';
import {
  PageFrame,
  getBrandingFromMetaMatches,
  joinPageTitle,
  scopes,
  ui,
} from '@curvenote/scms-core';
import { withAppSiteContext, sites } from '@curvenote/scms-server';
import { PlusCircle } from 'lucide-react';
import { TableCell, TableRow } from '@curvenote/design/table';
import { createTag, deleteTag, updateTag } from './actionHelpers.server.js';
import { CreateTagDialog } from './CreateTagDialog.js';
import { DeleteTagDialog } from './DeleteTagDialog.js';
import { EditTagDialog } from './EditTagDialog.js';
import { TagRow } from './TagRow.js';
import { TagsTable } from './TagsTable.js';
import type { TagCatalogRow } from './types.js';
import { useSitesCrumb } from '../../sitesCrumb.js';

interface LoaderData {
  siteName: string;
  siteTitle: string;
  tags: TagCatalogRow[];
}

type TagsDialog =
  | { kind: 'none' }
  | { kind: 'create' }
  | { kind: 'edit'; tag: TagCatalogRow }
  | { kind: 'delete'; tag: TagCatalogRow };

export async function loader(args: LoaderFunctionArgs): Promise<LoaderData> {
  const ctx = await withAppSiteContext(args, [scopes.site.tags.list]);
  const tags = await sites.tags.dbListSiteTagsForCatalog(ctx.site.id);
  return {
    siteName: ctx.site.name,
    siteTitle: ctx.site.title,
    tags,
  };
}

export async function action(args: ActionFunctionArgs) {
  const ctx = await withAppSiteContext(args, [
    scopes.site.tags.create,
    scopes.site.tags.update,
    scopes.site.tags.delete,
  ]);
  const formData = await args.request.formData();
  const intent = formData.get('intent');
  if (intent === 'create-tag') {
    return createTag(ctx, formData);
  }
  if (intent === 'update-tag') {
    return updateTag(ctx, formData);
  }
  if (intent === 'delete-tag') {
    return deleteTag(ctx, formData);
  }
  return data({ error: `Invalid intent ${intent}` }, { status: 400 });
}

export const meta: MetaFunction<typeof loader> = ({ matches, loaderData }) => {
  const branding = getBrandingFromMetaMatches(matches);
  return [{ title: joinPageTitle('Tags', loaderData?.siteTitle, branding.title) }];
};

export default function TagsPage({ loaderData }: { loaderData: LoaderData }) {
  const sitesCrumb = useSitesCrumb();
  const { siteName, siteTitle, tags } = loaderData;
  const [dialog, setDialog] = useState<TagsDialog>({ kind: 'none' });

  const breadcrumbs = [
    sitesCrumb,
    { label: siteTitle || siteName, href: `/app/sites/${siteName}` },
    { label: 'Tags', isCurrentPage: true },
  ];

  const openCreate = () => {
    setDialog({ kind: 'create' });
  };
  const handleDialogOpenChange = (open: boolean) => {
    if (!open) {
      setDialog({ kind: 'none' });
    }
  };
  const handleEdit = (tag: TagCatalogRow) => {
    setDialog({ kind: 'edit', tag });
  };
  const handleDelete = (tag: TagCatalogRow) => {
    setDialog({ kind: 'delete', tag });
  };

  return (
    <PageFrame
      title="Tags"
      subtitle={`Editorial tags for submissions on ${siteTitle}`}
      breadcrumbs={breadcrumbs}
    >
      <div className="flex flex-col gap-6">
        <div>
          <ui.Button variant="default" onClick={openCreate} className="gap-2">
            <PlusCircle className="w-4 h-4" />
            Add Tag
          </ui.Button>
        </div>
        <TagsTable>
          {tags.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell colSpan={5} className="py-4 text-center text-muted-foreground">
                No tags yet. Add a tag to use it on submissions.
              </TableCell>
            </TableRow>
          ) : (
            tags.map((tag) => (
              <TagRow key={tag.id} tag={tag} onEdit={handleEdit} onDelete={handleDelete} />
            ))
          )}
        </TagsTable>
      </div>
      {dialog.kind === 'create' ? (
        <CreateTagDialog
          open
          onOpenChange={handleDialogOpenChange}
          existingNames={tags.map((tag) => tag.name)}
        />
      ) : null}
      {dialog.kind === 'edit' ? (
        <EditTagDialog
          key={dialog.tag.id}
          open
          onOpenChange={handleDialogOpenChange}
          tag={dialog.tag}
        />
      ) : null}
      {dialog.kind === 'delete' ? (
        <DeleteTagDialog
          key={dialog.tag.id}
          open
          onOpenChange={handleDialogOpenChange}
          tag={dialog.tag}
        />
      ) : null}
    </PageFrame>
  );
}
