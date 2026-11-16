// @vitest-environment jsdom
/* eslint-disable import/no-extraneous-dependencies */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { WorkUploadDetails } from '../works.$workId.upload.$workVersionId/loadWorkUploadDetails.server';
import type { WorkDetailsValues } from '../works.$workId.upload.$workVersionId/WorkDetailsSections';
import { DetailsStep } from './DetailsStep';

const onScreen: WorkDetailsValues = {
  thumbnail: 'fig1.webp',
  authorMetadata: {
    authors: [{ id: 'wang', name: 'Wang', affiliationIds: ['aff1'] }],
    affiliations: [{ id: 'aff1', name: 'Harvard Medical School' }],
  },
};

vi.mock('../works.$workId.upload.$workVersionId/WorkDetailsSections', () => ({
  WorkDetailsSections: ({ onChange }: { onChange: (values: WorkDetailsValues) => void }) => {
    useEffect(() => onChange(onScreen), [onChange]);
    return <input aria-label="ORCID" />;
  },
}));

const details = {
  authorFieldMetadata: { authors: [], affiliations: [] },
} as unknown as WorkUploadDetails;

let root: Root | undefined;

function renderDetails() {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<DetailsStep details={details} />));
  return container;
}

describe('DetailsStep', () => {
  afterEach(() => {
    act(() => root?.unmount());
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  it("posts the details on screen with the step's form", () => {
    const container = renderDetails();
    const value = (name: string) =>
      container.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.value;
    expect(value('thumbnail')).toBe('fig1.webp');
    expect(JSON.parse(value('authorMetadata') ?? '')).toEqual(onScreen.authorMetadata);
  });

  it("keeps Enter in an author field from submitting the step's form", () => {
    const container = renderDetails();
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    container.querySelector('input[aria-label="ORCID"]')?.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
  });
});
