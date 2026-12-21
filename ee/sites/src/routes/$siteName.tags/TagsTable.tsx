import { ui, cn } from '@curvenote/scms-core';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@curvenote/design/table';

type TagsTableProps = {
  children: React.ReactNode;
  className?: string;
};

const STICKY_HEAD_START_CLASS = cn('xs:sticky xs:left-0 xs:z-10 xs:bg-card xs:border-r');
const STICKY_HEAD_END_CLASS = cn('xs:sticky xs:right-0 xs:z-10 xs:bg-card xs:border-l');
export const STICKY_START_CLASS = cn(STICKY_HEAD_START_CLASS, 'xs:group-hover:bg-muted');
export const STICKY_END_CLASS = cn(STICKY_HEAD_END_CLASS, 'xs:group-hover:bg-muted');
// The "Submissions" header and each row's count share this box, right-anchored in the column, so
// the numbers render centered under the header word rather than against the column edge.
export const SUBMISSION_COUNT_BOX_CLASS = cn('inline-block w-28 text-center');

export function TagsTable({ children, className }: TagsTableProps) {
  return (
    <ui.Card className={cn('p-4', className)}>
      <Table
        aria-label="Tags catalog"
        className="min-w-[36rem] border-separate border-spacing-0 [&_th]:border-b [&>tbody>tr:not(:last-child)>td]:border-b"
      >
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={cn('px-4 text-muted-foreground', STICKY_HEAD_START_CLASS)}>
              Label
            </TableHead>
            <TableHead className="px-4 text-muted-foreground">Name</TableHead>
            <TableHead className="px-4 text-muted-foreground">Created</TableHead>
            <TableHead className="px-4 text-right text-muted-foreground">
              <span className={SUBMISSION_COUNT_BOX_CLASS}>Submissions</span>
            </TableHead>
            <TableHead
              className={cn(
                'px-4 w-24 min-w-24 text-right text-muted-foreground',
                STICKY_HEAD_END_CLASS,
              )}
            >
              Actions
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
    </ui.Card>
  );
}
