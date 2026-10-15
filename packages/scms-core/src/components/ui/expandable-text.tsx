import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../../utils/cn.js';
import { Button } from './button.js';

type ExpandableTextProps = {
  children: ReactNode;
  collapsedClassName: string;
  className?: string;
};

export function ExpandableText({ children, collapsedClassName, className }: ExpandableTextProps) {
  const textRef = useRef<HTMLParagraphElement>(null);
  const [isClamped, setIsClamped] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    const text = textRef.current;
    if (!text || isExpanded) return;
    const observer = new ResizeObserver(() => setIsClamped(text.scrollHeight > text.clientHeight));
    observer.observe(text);
    return () => observer.disconnect();
  }, [children, collapsedClassName, isExpanded]);

  return (
    <div>
      <p ref={textRef} className={cn(className, !isExpanded && collapsedClassName)}>
        {children}
      </p>
      {isClamped && (
        <Button
          type="button"
          variant="link"
          className="h-auto text-xs"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded(!isExpanded)}
        >
          {isExpanded ? 'Show less' : 'Show more'}
        </Button>
      )}
    </div>
  );
}
