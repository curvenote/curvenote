import { useEffect, useRef, useState } from 'react';
import { REGEXP_ONLY_DIGITS } from 'input-otp';
import { cn } from '../../utils/cn.js';
import { InputOTP, InputOTPGroup, InputOTPSlot } from './input-otp.js';

/**
 * A one-time code: one real input (`InputOTP`, so autofill, paste and screen readers see a single
 * field), drawn as a row of boxes, one per digit, centred. Digits only; a pasted "123-456" keeps all
 * six. It's posted as `name`, and the form submits itself once every digit is in. An `error`
 * clears it for another try; pass the response as `resetKey` so the same error twice clears it
 * twice. The `label` is for screen readers: the dialog's title says it.
 */
export function CodeField({
  label,
  name,
  length = 6,
  error,
  autoFocus,
  disabled,
  className,
  resetKey,
}: {
  label: string;
  name: string;
  length?: number;
  error?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  className?: string;
  resetKey?: unknown;
}) {
  const [code, setCode] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!error) return;
    setCode('');
    input.current?.focus();
  }, [error, resetKey]);

  return (
    <div className={cn('block text-sm', className)}>
      <InputOTP
        ref={input}
        name={name}
        maxLength={length}
        value={code}
        onChange={setCode}
        pattern={REGEXP_ONLY_DIGITS}
        pasteTransformer={(pasted) => pasted.replace(/\D/g, '')}
        inputMode="numeric"
        autoComplete="one-time-code"
        autoFocus={autoFocus}
        disabled={disabled}
        aria-label={label}
        aria-invalid={Boolean(error)}
        onComplete={() => {
          const form = input.current?.form;
          // After React has written the last digit into the field.
          setTimeout(() => form?.requestSubmit());
        }}
        // No extra width for password manager badges: it would scroll the dialog sideways.
        pushPasswordManagerStrategy="none"
        containerClassName="justify-center"
      >
        <InputOTPGroup className="gap-2">
          {Array.from({ length }, (_, i) => (
            <InputOTPSlot
              key={i}
              index={i}
              aria-invalid={Boolean(error) || undefined}
              className="w-11 h-12 font-mono text-xl bg-background rounded-md border text-foreground"
            />
          ))}
        </InputOTPGroup>
      </InputOTP>
      {error ? (
        <span role="alert" className="block mt-2 text-xs text-destructive">
          {error}
        </span>
      ) : null}
    </div>
  );
}
