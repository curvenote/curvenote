import type * as React from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { cn } from '../../../../utils/cn.js';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@curvenote/design/input-group';

export type SearchFieldProps = Omit<React.ComponentProps<typeof InputGroupInput>, 'onChange'> & {
  value: string;
  onValueChange: (value: string) => void;
  onClear?: () => void;
  pending?: boolean;
  /** Shown before the clear button, such as an Enter hint. */
  end?: React.ReactNode;
  className?: string;
};

/** A listing's search bar: the library's input group with a search icon and a clear button. */
export function SearchField({
  value,
  onValueChange,
  onClear,
  pending,
  end,
  className,
  placeholder = 'Search...',
  ...props
}: SearchFieldProps) {
  const clear = onClear ?? (() => onValueChange(''));
  return (
    <InputGroup data-slot="search-field" className={cn('flex-1', className)}>
      <InputGroupAddon>
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Search aria-hidden />}
      </InputGroupAddon>
      <InputGroupInput
        type="text"
        role="searchbox"
        autoComplete="off"
        spellCheck={false}
        placeholder={placeholder}
        aria-label={props['aria-label'] ?? placeholder}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        {...props}
      />
      {end || value ? (
        <InputGroupAddon align="inline-end">
          {end}
          {value ? (
            <InputGroupButton
              size="icon-xs"
              aria-label="Clear search"
              onMouseDown={(event) => event.preventDefault()}
              onClick={clear}
            >
              <X />
            </InputGroupButton>
          ) : null}
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  );
}
