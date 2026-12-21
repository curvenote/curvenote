import { Tag, TagOverflow } from '../../components/Chips.js';
import type { SubmissionsIndexItem } from './types.js';
import { listingTagOverflowTitle, splitListingTags } from './SubmissionListingTags.utils.js';

export function SubmissionListingTags({ tags }: { tags: SubmissionsIndexItem['tags'] }) {
  if (tags.length === 0) {
    return null;
  }

  const { visible, overflow } = splitListingTags(tags);
  const overflowTitle = listingTagOverflowTitle(overflow);

  return (
    <>
      {visible.map((tag) => (
        <Tag key={tag.id} label={tag.label} name={tag.name} />
      ))}
      {overflowTitle ? <TagOverflow count={overflow.length} title={overflowTitle} /> : null}
    </>
  );
}
