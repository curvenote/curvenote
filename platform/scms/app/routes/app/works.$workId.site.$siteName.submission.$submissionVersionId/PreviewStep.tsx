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
    <div className="flex flex-col gap-8">
      {workVersion && (
        <div className="flex flex-col gap-1">
          <h3 className="text-2xl font-semibold">{workVersion.title}</h3>
          <p className="text-sm text-muted-foreground">
            {authorsSummary(workVersion.authors ?? [])}
          </p>
        </div>
      )}
      {sections.map((section) => (
        <section key={section.href} className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
              {section.title}
            </h3>
            <Link to={section.href} className="text-sm text-primary hover:underline">
              Edit
            </Link>
          </div>
          {section.content}
        </section>
      ))}
    </div>
  );
}
