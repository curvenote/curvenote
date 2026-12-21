export {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverDescription,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@curvenote/design/popover';

/**
 * @deprecated The library's popover has no arrow, so this draws nothing. It stays only until
 * extensions stop using it; then remove it.
 */
export function PopoverArrow(_props: { className?: string }) {
  return null;
}
