import * as React from 'react';
import { Field, FieldDescription, FieldError, FieldLabel } from '@curvenote/design/field';
import { Input } from '@curvenote/design/input';

export interface TextFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  description?: string;
  ref?: React.Ref<HTMLInputElement>;
}

/**
 * A labeled text input with an optional description or error, built from the design library's
 * Field parts. `className` goes on the field; an error marks the input as invalid.
 */
function TextField({ className, label, error, description, id, ...props }: TextFieldProps) {
  return (
    <Field data-invalid={error ? true : undefined} className={className}>
      {label && <FieldLabel htmlFor={id}>{label}</FieldLabel>}
      <Input id={id} aria-invalid={error ? true : undefined} {...props} />
      {error && <FieldError>{error}</FieldError>}
      {description && !error && <FieldDescription>{description}</FieldDescription>}
    </Field>
  );
}

export { TextField };
