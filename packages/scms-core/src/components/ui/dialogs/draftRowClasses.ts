import { cn } from '../../../utils/cn.js';

/**
 * The resume dialog's columns: the draft, when it last changed (from `sm`) and its menu. Rows
 * align to the top, so a title that wraps onto several lines keeps the other columns beside its
 * first line.
 */
export const DRAFT_ROW_COLUMNS = cn(
  'grid grid-cols-[minmax(0,1fr)_2.5rem] sm:grid-cols-[minmax(0,1fr)_8rem_2.5rem] gap-4 items-start px-4',
);

/**
 * The draft's title, a link Button. The design library's Button doesn't shrink or wrap
 * (`shrink-0 whitespace-nowrap`), so a long title would run past its column: these let it shrink to
 * the column and wrap, breaking a word only when one is longer than the column. `px-0` drops the
 * Button's padding, so the title lines up with the column header and the details below it.
 */
export const DRAFT_TITLE_CLASSES = cn(
  'justify-start h-auto min-w-0 shrink px-0 text-left whitespace-normal wrap-anywhere',
);
