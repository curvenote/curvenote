import type { ReactNode } from 'react';
import { Body, Container, Head, Html, Preview } from '@react-email/components';

export type EmailProps = {
  /** The line an inbox shows after the subject. */
  preview?: string;
  children: ReactNode;
};

/**
 * A plain email around {@link EmailContent}: a white 560px column on a light grey page,
 * system fonts. Apps with their own layout (a logo, an unsubscribe footer) use theirs.
 */
export function Email({ preview, children }: EmailProps) {
  return (
    <Html lang="en">
      <Head />
      {preview ? <Preview>{preview}</Preview> : null}
      <Body
        style={{
          backgroundColor: '#f4f4f5',
          margin: 0,
          padding: '24px 0',
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
        }}
      >
        <Container
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e4e4e7',
            maxWidth: 560,
            padding: '32px 28px',
          }}
        >
          {children}
        </Container>
      </Body>
    </Html>
  );
}
