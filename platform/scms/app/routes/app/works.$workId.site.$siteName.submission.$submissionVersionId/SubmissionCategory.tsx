import { ui } from '@curvenote/scms-core';

type CategoryEntity = { name: string; content: unknown };

function readContent({ name, content }: CategoryEntity): { title: string; description?: string } {
  const { title, description } = (content ?? {}) as { title?: unknown; description?: unknown };
  return {
    title: typeof title === 'string' && title.trim() ? title : name,
    description: typeof description === 'string' && description.trim() ? description : undefined,
  };
}

function CategoryRow({ label, entity }: { label: string; entity: CategoryEntity }) {
  const { title, description } = readContent(entity);
  return (
    <div className="grid text-sm md:grid-cols-[7rem_1fr] md:gap-x-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="space-y-0.5">
        <div className="font-medium">{title}</div>
        {description && (
          <ui.ExpandableText
            className="text-muted-foreground"
            collapsedClassName="line-clamp-5 md:line-clamp-2"
          >
            {description}
          </ui.ExpandableText>
        )}
      </dd>
    </div>
  );
}

export function SubmissionCategory({
  collection,
  kind,
}: {
  collection: CategoryEntity;
  kind: CategoryEntity;
}) {
  return (
    <section className="space-y-3">
      <h3 className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
        Collection &amp; kind
      </h3>
      <dl className="space-y-3.5">
        <CategoryRow label="Collection" entity={collection} />
        <CategoryRow label="Kind" entity={kind} />
      </dl>
    </section>
  );
}
