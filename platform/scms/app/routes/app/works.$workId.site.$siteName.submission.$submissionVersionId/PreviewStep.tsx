import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useWorkVersion } from '../works.$workId/useWorkVersion';
import { authorsSummary } from './SubmittedWorkCard';

type PreviewSection = {
  title: string;
  href: string;
  content: ReactNode;
};

type PreviewStepProps = {
  workVersionId: string;
  sections: PreviewSection[];
};

export function PreviewStep({ workVersionId, sections }: PreviewStepProps) {
  const { workVersion } = useWorkVersion(workVersionId);
  return (
    <div className="flex flex-col gap-6">
      {workVersion && (
        <div className="flex flex-col gap-1">
          <h3 className="text-2xl font-semibold">{workVersion.title}</h3>
          <p className="text-sm text-muted-foreground">
            {authorsSummary(workVersion.authors ?? [])}
          </p>
        </div>
      )}
      <div className="overflow-hidden rounded-md border divide-y bg-background">
        {sections.map((section) => (
          <section key={section.href} className="flex flex-wrap gap-x-6 gap-y-2 items-start p-4">
            <h3 className="mt-1.5 text-xs font-medium tracking-wider uppercase basis-40 shrink-0 text-muted-foreground">
              {section.title}
            </h3>
            <div className="flex-1 min-w-0 basis-80">{section.content}</div>
            <Link to={section.href} className="mt-1 text-sm text-primary hover:underline">
              Edit
            </Link>
          </section>
        ))}
      </div>
    </div>
  );
}
