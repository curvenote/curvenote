import { createContext, useContext, useState, type ReactNode } from 'react';
import * as ui from '../ui/index.js';

type TimelineActivitiesVisibilityValue = {
  showActivities: boolean;
  setShowActivities: (value: boolean) => void;
};

const TimelineActivitiesVisibilityContext = createContext<TimelineActivitiesVisibilityValue | null>(
  null,
);

/**
 * Holds whether activity rows are visible on a timeline.
 * Activities are hidden unless `defaultShowActivities`; use {@link TimelineActivitiesToggle} in
 * the timeline header.
 */
export function TimelineActivitiesVisibilityProvider({
  defaultShowActivities = false,
  children,
}: {
  defaultShowActivities?: boolean;
  children: ReactNode;
}) {
  const [showActivities, setShowActivities] = useState(defaultShowActivities);
  return (
    <TimelineActivitiesVisibilityContext.Provider value={{ showActivities, setShowActivities }}>
      {children}
    </TimelineActivitiesVisibilityContext.Provider>
  );
}

export function useTimelineActivitiesVisibility() {
  const ctx = useContext(TimelineActivitiesVisibilityContext);
  if (!ctx) {
    throw new Error(
      'useTimelineActivitiesVisibility must be used within TimelineActivitiesVisibilityProvider',
    );
  }
  return ctx;
}

export function TimelineActivitiesToggle() {
  const { showActivities, setShowActivities } = useTimelineActivitiesVisibility();
  return (
    <ui.Button
      type="button"
      variant="link"
      className="h-auto px-0 text-sm font-normal"
      onClick={() => setShowActivities(!showActivities)}
    >
      {showActivities ? 'Hide Activities' : 'Show Activities'}
    </ui.Button>
  );
}
