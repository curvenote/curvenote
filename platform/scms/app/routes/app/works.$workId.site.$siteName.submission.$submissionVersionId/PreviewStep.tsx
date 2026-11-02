import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useWorkVersion } from '../works.$workId/useWorkVersion';
import { SubmittedWorkCard } from './SubmittedWorkCard';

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
  const { workVersion, versionNumber } = useWorkVersion(workVersionId);
  return (
    <div className="flex flex-col gap-6">
      {workVersion && versionNumber !== undefined && (
        <SubmittedWorkCard
          workVersion={workVersion}
          versionNumber={versionNumber}
          label="Work"
          doi={null}
          publishedArticleUrl={null}
        />
      )}
      {sections.map((section) => (
        <section key={section.href} className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-medium tracking-wider uppercase text-muted-foreground">
              {section.title}
            </h3>
            <Link to={section.href} className="text-sm hover:underline">
              Edit
            </Link>
          </div>
          {section.content}
        </section>
      ))}
    </div>
  );
}
