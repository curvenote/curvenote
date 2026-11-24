import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Tailwind,
  Text,
} from '@react-email/components';
import { Logo } from './Logo.js';
import type { DefaultEmailProps } from './types.js';

export interface EmailSignInEmailProps {
  code: string;
  /** A sign-in link. Left out when the code confirms an address for someone signed in. */
  link?: string;
}

/** The email behind email sign-in: a code, and a link for when it's opened on the same device. */
export const EmailSignInEmail = ({
  asBaseUrl,
  branding,
  code,
  link,
}: EmailSignInEmailProps & DefaultEmailProps) => {
  const platformTitle = branding?.title ?? 'Curvenote Platform';
  const host = new URL(asBaseUrl('/')).host;

  return (
    <Html>
      <Preview>{`Your ${platformTitle} code is ${code}`}</Preview>
      <Tailwind>
        <Head />
        <Body className="px-2 mx-auto my-auto font-sans bg-white">
          <Container className="mx-auto my-[40px] max-w-[465px] rounded border border-[#eaeaea] border-solid p-[20px]">
            <Logo asBaseUrl={asBaseUrl} branding={branding} />
            <Heading className="mx-0 my-[30px] p-0 text-center font-normal text-[24px] text-black">
              {link ? `Sign in to ${platformTitle}` : `Your ${platformTitle} code`}
            </Heading>
            <Text className="text-[14px] text-black leading-[24px]">
              Enter this code on the page where you asked for it:
            </Text>
            <Section className="my-[24px] text-center">
              <Text className="m-0 font-mono text-[32px] font-semibold tracking-[8px] text-black">
                {code}
              </Text>
            </Section>
            {link && (
              <>
                <Text className="text-[14px] text-black leading-[24px]">
                  Or, on this device, sign in with the button:
                </Text>
                <Section className="mt-[16px] mb-[32px] text-center">
                  <Button
                    className="rounded bg-[#000000] px-5 py-3 text-center font-semibold text-[12px] text-white no-underline"
                    href={link}
                  >
                    Sign in
                  </Button>
                </Section>
              </>
            )}
            <Hr className="mx-0 my-[26px] w-full border border-[#eaeaea] border-solid" />
            <Text className="text-[12px] text-[#666666] leading-[20px]">
              Someone asked {host} for a code for this address. It works once, for 15 minutes. If it
              wasn’t you, you can ignore this email.
            </Text>
            <Text className="text-[12px] text-[#666666] leading-[20px]">
              Don’t share this code with anyone. We’ll never ask you for it.
            </Text>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
};
