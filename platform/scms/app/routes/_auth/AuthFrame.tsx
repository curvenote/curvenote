import { useDeploymentConfig, Theme, useTheme } from '@curvenote/scms-core';
import { CurvenoteText } from '@curvenote/icons';
import { useEffect, useState } from 'react';
import { useMatches } from 'react-router';
import curvenoteSlate from './curvenote-slate.webp';
import { PoweredByCurvenoteText } from './PoweredByCurvenoteText';

const LIGHT_STENCIL =
  'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNTM5IiBoZWlnaHQ9IjExNjMiIHZpZXdCb3g9IjAgMCA1MzkgMTE2MyIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBmaWxsLXJ1bGU9ImV2ZW5vZGQiIGNsaXAtcnVsZT0iZXZlbm9kZCIgZD0iTTUzOSAwSDBWMTE2M0g1MzlWMFpNNDM4Ljk5OCAxMDAuMDAxQzMyNC4wMjcgOTkuNzQ3MiAyMTMuMzcgMTQ1LjY4NSAxMzIuMTU0IDIyNy4xNTVDNTAuNjg0IDMwOC4zNzEgNSA0MTguNzc0IDUgNTM0LjI1M0g0MzguOTk4VjEwMC4wMDFaTTQzOSA2MjkuNDNINS4wMDE4OUM1LjAwMTg5IDg2OS4wMTcgMTk5LjQxMyAxMDYzLjQzIDQzOSAxMDYzLjQzVjYyOS40M1oiIGZpbGw9IiNmYWZhZjkiLz48L3N2Zz4K';
const DARK_STENCIL =
  'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNTM5IiBoZWlnaHQ9IjExNjMiIHZpZXdCb3g9IjAgMCA1MzkgMTE2MyIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cGF0aCBmaWxsLXJ1bGU9ImV2ZW5vZGQiIGNsaXAtcnVsZT0iZXZlbm9kZCIgZD0iTTUzOSAwSDBWMTE2M0g1MzlWMFpNNDM4Ljk5OCAxMDAuMDAxQzMyNC4wMjcgOTkuNzQ3MiAyMTMuMzcgMTQ1LjY4NSAxMzIuMTU0IDIyNy4xNTVDNTAuNjg0IDMwOC4zNzEgNSA0MTguNzc0IDUgNTM0LjI1M0g0MzguOTk4VjEwMC4wMDFaTTQzOSA2MjkuNDNINS4wMDE4OUM1LjAwMTg5IDg2OS4wMTcgMTk5LjQxMyAxMDYzLjQzIDQzOSAxMDYzLjQzVjYyOS40M1oiIGZpbGw9IiMwZTBlMTEiLz48L3N2Zz4=';

function useParallaxEffect() {
  const [mousePosition, setMousePosition] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      const { innerWidth, innerHeight } = window;
      const x = (e.clientX / innerWidth - 0.5) * 20; // max 10px offset left/right
      const y = (e.clientY / innerHeight - 0.5) * 20; // max 10px offset up/down

      setMousePosition({ x, y });
    };

    document.addEventListener('mousemove', handleMouseMove);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
    };
  }, []);

  return mousePosition;
}

/** A route that draws its own frame sets this in its `handle`. */
export type AuthRouteHandle = { ownFrame?: boolean };

/** Whether the page being shown draws its own frame, as `/login` does through its design. */
export function useOwnFrame() {
  return useMatches().some((match) => (match.handle as AuthRouteHandle | undefined)?.ownFrame);
}

/**
 * The frame every auth page shares: the deployment's logo and title over the page, "Powered by
 * Curvenote" when set, and its splash beside it. `/login` draws its own frame (its design); the
 * classic design uses this one.
 */
export function AuthFrame({ children }: { children: React.ReactNode }) {
  const [theme] = useTheme();
  const { branding } = useDeploymentConfig();
  const { x, y } = useParallaxEffect();

  return (
    <div data-name="_auth-route" className="flex flex-col items-center w-full h-full">
      <div className="flex justify-center w-full h-full">
        <div
          data-name="_auth-layout"
          className="flex overflow-y-auto justify-center mx-4 h-full md:mx-0 grow"
        >
          <div className="flex flex-col justify-evenly items-center w-full max-h-screen">
            <div className="flex flex-col flex-shrink justify-center items-center py-4 w-full md:py-6 lg:py-8">
              <div className="flex flex-col items-center w-full max-w-2xl">
                {branding?.logo ? (
                  <img src={branding.logo} alt={branding.title ?? 'Platform Logo'} />
                ) : (
                  <CurvenoteText size={64} />
                )}
                {branding?.title && <h1 className="mt-4 text-4xl font-light">{branding.title}</h1>}
              </div>
            </div>
            <div className="flex flex-col justify-center">{children}</div>
            {branding?.poweredBy && (
              <div className="flex justify-center items-center py-4 w-full min-h-12 xl:min-h-20">
                <PoweredByCurvenoteText />
              </div>
            )}
          </div>
        </div>
        <div className="hidden overflow-hidden lg:flex">
          <div
            className="bg-no-repeat aspect-539/1163 shrink-0 bg-background"
            style={{
              height: 'calc(100vh + 10px)',
              marginTop: '-5px',
              backgroundImage: `url(${theme === Theme.DARK ? DARK_STENCIL : LIGHT_STENCIL}), url(${branding?.splash ?? curvenoteSlate})`,
              backgroundPosition: `right center, calc(50% + ${x}px) calc(50% + ${y}px)`,
              backgroundSize: 'contain, cover',
              transition: 'background-position 0.5s ease-out',
            }}
          ></div>
        </div>
      </div>
    </div>
  );
}
