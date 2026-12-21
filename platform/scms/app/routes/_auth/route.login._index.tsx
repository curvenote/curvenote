import type { Route } from './+types/route.login._index';
import {
  CLASSIC_SIGN_IN_DESIGN,
  CORE_SIGN_IN_DESIGN,
  findSignInDesign,
  getEnabledExtensionConfigs,
  resolveSignInDesign,
  useDeploymentConfig,
} from '@curvenote/scms-core';
import type { SignInDesignProps } from '@curvenote/scms-core';
import { withContext } from '@curvenote/scms-server';
import { extensions } from '../../extensions/client';
import type { AuthRouteHandle } from './AuthFrame';
import { ClassicSignIn } from './signIn/ClassicSignIn';
import { useSignInState } from './signIn/signInState';
import { CoreSignIn } from './signIn/CoreSignIn';

const BASE_DESIGNS: Record<string, React.ComponentType<SignInDesignProps>> = {
  [CLASSIC_SIGN_IN_DESIGN]: ClassicSignIn,
  [CORE_SIGN_IN_DESIGN]: CoreSignIn,
};

export const handle: AuthRouteHandle = { ownFrame: true };

export async function loader(args: Route.LoaderArgs) {
  const ctx = await withContext(args);
  const choice = resolveSignInDesign(
    extensions,
    Object.keys(getEnabledExtensionConfigs(ctx.$config)),
    ctx.$config.app?.branding?.signIn?.design,
  );
  if (choice.missing) {
    console.warn(
      `app.branding.signIn.design is "${choice.missing}", but no enabled extension supplies it; showing "${choice.id}"`,
    );
  }
  return { design: { id: choice.id, extensionId: choice.extensionId } };
}

export default function LoginArea({ loaderData }: Route.ComponentProps) {
  const { branding } = useDeploymentConfig();
  const { design } = loaderData;
  const signIn = useSignInState();
  const Design =
    findSignInDesign(extensions, design)?.component ?? BASE_DESIGNS[design.id] ?? CoreSignIn;

  return <Design branding={branding ?? {}} signIn={signIn} />;
}
