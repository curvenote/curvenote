import { site, system } from '@curvenote/scms-core';

/**
 * The System submenu. Each item carries the read scope of the screen it opens; the
 * layout drops an item whose scope the user lacks (`visibleMenu`). The layout itself stays on
 * `system:admin`.
 */
export function buildMenu(baseUrl: string) {
  return [
    {
      sectionName: 'System Administration',
      menus: [
        {
          name: 'system.users',
          label: 'Users',
          url: `${baseUrl}/users`,
          requiredScope: system.users.read,
        },
        {
          name: 'admin.roles',
          label: 'Roles',
          icon: 'graduation-cap',
          url: `${baseUrl}/roles`,
          requiredScope: system.roles.read,
        },
        {
          name: 'admin.new-site',
          label: 'Add Site',
          url: `${baseUrl}/add-site`,
          requiredScope: site.create,
        },
        {
          name: 'admin.submissions',
          label: 'Submissions',
          url: `${baseUrl}/submissions`,
          requiredScope: system.submissions.manage,
        },
        {
          name: 'admin.storage',
          label: 'Storage',
          url: `${baseUrl}/storage`,
          requiredScope: system.storage.read,
        },
        {
          name: 'admin.migrate',
          label: 'Migrate',
          url: `${baseUrl}/migrate`,
          requiredScope: system.migrate.run,
        },
        {
          name: 'admin.email-test',
          label: 'Email Test',
          url: `${baseUrl}/email-test`,
          requiredScope: system.email.test,
        },
        {
          name: 'admin.services',
          label: 'Services',
          icon: 'network',
          url: `${baseUrl}/services`,
          requiredScope: system.services.test,
        },
        {
          name: 'admin.jobs',
          label: 'Jobs',
          icon: 'square-play',
          url: `${baseUrl}/jobs`,
          requiredScope: system.jobs.read,
        },
        {
          name: 'admin.cron',
          label: 'Cron',
          icon: 'clock',
          url: `${baseUrl}/cron`,
          requiredScope: system.cron.read,
        },
        {
          name: 'admin.database',
          label: 'Database',
          icon: 'database',
          url: `${baseUrl}/database`,
          requiredScope: system.database.read,
        },
        {
          name: 'admin.peers',
          label: 'Peers',
          icon: 'network',
          url: `${baseUrl}/peers`,
          requiredScope: system.peers.read,
        },
        {
          name: 'admin.compute-hubs',
          label: 'Compute Hubs',
          icon: 'cpu',
          url: `${baseUrl}/compute-hubs`,
          requiredScope: system.computeHubs.read,
        },
        {
          name: 'admin.design',
          label: 'Design',
          url: `${baseUrl}/design`,
          requiredScope: system.design.read,
        },
        {
          name: 'admin.analytics-dashboards',
          icon: 'layout-dashboard',
          label: 'Analytics Dashboards',
          url: `${baseUrl}/analytics-dashboards`,
          requiredScope: system.analytics.read,
        },
        {
          name: 'admin.csp-reports',
          icon: 'file-text',
          label: 'CSP Reports',
          url: `${baseUrl}/csp-reports`,
          requiredScope: system.cspReports.read,
        },
      ],
    },
  ];
}

type Menu = ReturnType<typeof buildMenu>;

/** The menu without the items whose `requiredScope` `allowed` refuses. */
export function visibleMenu(menu: Menu, allowed: (scope: string) => boolean): Menu {
  return menu.map((section) => ({
    ...section,
    menus: section.menus.filter((item) => !item.requiredScope || allowed(item.requiredScope)),
  }));
}
