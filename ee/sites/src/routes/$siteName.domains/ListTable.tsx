import { ui, cn } from '@curvenote/scms-core';
import { Table, TableBody, TableHead, TableHeader, TableRow } from '@curvenote/design/table';

interface ListTableProps {
  children: React.ReactNode;
  className?: string;
}

export function ListTable({ children, className }: ListTableProps) {
  return (
    <ui.Card className={cn('p-4 max-w-xl', className)}>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="px-4 text-muted-foreground">Domain</TableHead>
            <TableHead className="px-4 w-32 text-right text-muted-foreground">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>{children}</TableBody>
      </Table>
    </ui.Card>
  );
}
