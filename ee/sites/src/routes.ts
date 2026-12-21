import type { RouteConfigEntry } from '@react-router/dev/routes';
import type { RouteRegistration } from '@curvenote/scms-core';
import { route, index } from '@react-router/dev/routes';
import { registerExtensionRoutes, resolveRoutePath } from '@curvenote/scms-server';

export async function registerRoutes(appConfig: AppConfig): Promise<RouteRegistration[]> {
  // const allExtensionRegistrations = await registerExtensionRoutes(appConfig);

  // // Helper to get routes for a specific mount point
  // function getRoutesForMountPoint(mountPoint: string): RouteConfigEntry[] {
  //   return allExtensionRegistrations
  //     .filter((registration) => registration.attachTo === mountPoint)
  //     .map((reg) => reg.register())
  //     .flat(1);
  // }

  return [
    {
      attachTo: 'app',
      register: () =>
        [
          route('sites', resolveRoutePath(import.meta.url, 'routes/sites/route.tsx'), [
            // ...getRoutesForMountPoint('app/sites'),
            route(':siteName', resolveRoutePath(import.meta.url, 'routes/$siteName/route.tsx'), [
              // ...getRoutesForMountPoint('app/sites/:siteName'),
              index(resolveRoutePath(import.meta.url, 'routes/$siteName._index.tsx')),
              route('kinds', resolveRoutePath(import.meta.url, 'routes/$siteName.kinds/route.tsx')),
              route(
                'kinds/:kindName',
                resolveRoutePath(import.meta.url, 'routes/$siteName.kinds.$kindName/route.tsx'),
              ),
              route('users', resolveRoutePath(import.meta.url, 'routes/$siteName.users/route.tsx')),
              route(
                'users/service-account',
                resolveRoutePath(
                  import.meta.url,
                  'routes/$siteName.users.service-account/route.tsx',
                ),
              ),
              route(
                'collections',
                resolveRoutePath(import.meta.url, 'routes/$siteName.collections/route.tsx'),
              ),
              route(
                'collections/:collectionName',
                resolveRoutePath(
                  import.meta.url,
                  'routes/$siteName.collections.$collectionName/route.tsx',
                ),
              ),
              route('tags', resolveRoutePath(import.meta.url, 'routes/$siteName.tags/route.tsx')),
              route('forms', resolveRoutePath(import.meta.url, 'routes/$siteName.forms/route.tsx')),
              route(
                'forms/:formName',
                resolveRoutePath(import.meta.url, 'routes/$siteName.forms.$formName/route.tsx'),
              ),
              route('doi', resolveRoutePath(import.meta.url, 'routes/$siteName.doi/route.tsx')),
              route(
                'submissions',
                resolveRoutePath(import.meta.url, 'routes/$siteName.submissions/route.tsx'),
                [
                  // ...getRoutesForMountPoint('app/sites/:siteName/submissions'),
                  index(
                    resolveRoutePath(
                      import.meta.url,
                      'routes/$siteName.submissions._index/route.tsx',
                    ),
                  ),
                  route(
                    ':submissionId/timeline',
                    resolveRoutePath(
                      import.meta.url,
                      'routes/$siteName.submissions.$submissionId.timeline/route.ts',
                    ),
                  ),
                  route(
                    ':submissionId/doi-status',
                    resolveRoutePath(
                      import.meta.url,
                      'routes/$siteName.submissions.$submissionId.doi-status/route.ts',
                    ),
                  ),
                  route(
                    ':submissionId/seo-images',
                    resolveRoutePath(
                      import.meta.url,
                      'routes/$siteName.submissions.$submissionId.seo-images/route.ts',
                    ),
                  ),
                  // A submission's pages, under its own menu in the site menu's place.
                  route(
                    ':submissionId',
                    resolveRoutePath(
                      import.meta.url,
                      'routes/$siteName.submissions.$submissionId.layout/route.tsx',
                    ),
                    [
                      index(
                        resolveRoutePath(
                          import.meta.url,
                          'routes/$siteName.submissions.$submissionId/route.tsx',
                        ),
                      ),
                      route(
                        'versions',
                        resolveRoutePath(
                          import.meta.url,
                          'routes/$siteName.submissions.$submissionId.versions/route.tsx',
                        ),
                      ),
                      route(
                        'seo',
                        resolveRoutePath(
                          import.meta.url,
                          'routes/$siteName.submissions.$submissionId.seo/route.tsx',
                        ),
                      ),
                    ],
                  ),
                ],
              ),
              route(
                'advanced',
                resolveRoutePath(import.meta.url, 'routes/$siteName.advanced/route.tsx'),
              ),
              route(
                'analytics',
                resolveRoutePath(import.meta.url, 'routes/$siteName.analytics/route.tsx'),
              ),
              route(
                'domains',
                resolveRoutePath(import.meta.url, 'routes/$siteName.domains/route.tsx'),
              ),
              route(
                'website',
                resolveRoutePath(import.meta.url, 'routes/$siteName.website/route.tsx'),
              ),
              route(
                'compute',
                resolveRoutePath(import.meta.url, 'routes/$siteName.compute/route.tsx'),
              ),
            ]),
          ]),
        ] satisfies RouteConfigEntry[],
    },
    {
      attachTo: '',
      register: () =>
        [
          route(
            'forms/:siteName/:formName/:pageName?',
            resolveRoutePath(
              import.meta.url,
              'routes/forms.$siteName.$formName.$pageName/route.tsx',
            ),
          ),
          route(
            'crossref/callback',
            resolveRoutePath(import.meta.url, 'routes/crossref.callback/route.ts'),
          ),
          // Sites router: the splat also matches `/sites/:slug` and `/sites/:slug/`
          route('sites/:slug/*', resolveRoutePath(import.meta.url, 'routes/sites.$slug/route.ts')),
        ] satisfies RouteConfigEntry[],
    },
  ];
}
