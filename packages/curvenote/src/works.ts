import { Command, Option } from 'commander';
import { works } from '@curvenote/cli';
import { clirun } from './clirun.js';
import { makeYesOption } from 'myst-cli';
import {
  makeResumeOption,
  makeMaxSizeWebpOption,
  makeCollectionOption,
  makeDraftOption,
  makeKindOption,
  makeLookupKeyOption,
  makeTagsOption,
  makeSubmissionTagsOption,
} from './options.js';

function makeWorksCLI() {
  const command = new Command('work').description('Create and manage your Works').alias('works');
  return command;
}

function makeWorksListCLI(program: Command) {
  const command = new Command('list')
    .description('List your Works')
    .action(clirun(works.list, { program, requireSiteConfig: true }));
  return command;
}

function makeWorksPushCLI(program: Command) {
  const command = new Command('push')
    .description('Push a new Work or a new version of an existing Work')
    .option('--public', 'Push to the public CDN instead of the private CDN')
    .addOption(makeYesOption())
    .addOption(makeResumeOption())
    .addOption(makeMaxSizeWebpOption(3))
    .action(clirun(works.push, { program, requireSiteConfig: true }));
  return command;
}

function makeWorksRegisterCLI(program: Command) {
  const command = new Command('register')
    .description('Register a work/submission without build/upload')
    .option('--title <string>', 'Title for the work version')
    .option(
      '--content-yaml <path>',
      'Path to myst.yml or curvenote.yml (default: detect in current working directory)',
    )
    .option('--cdn <url>', 'CDN base URL for this work version content')
    .option('--cdn-key <uuid>', 'CDN key for this work version content')
    .requiredOption('--venue <string>', 'Venue to create the submission under')
    .addOption(makeLookupKeyOption())
    .addOption(makeKindOption())
    .addOption(makeCollectionOption())
    .addOption(makeDraftOption())
    .addOption(new Option('--new', 'Create a new work even if a DOI match exists'))
    .addOption(new Option('--source <string>', 'Source label that is written to work.contains'))
    .addOption(
      new Option(
        '--work-metadata <json-or-file>',
        'Inline JSON object or path to JSON metadata file (stored on work version; merged after frontmatter.myst from myst.yml)',
      ),
    )
    .addOption(
      new Option(
        '--submission-metadata <json-or-file>',
        'Inline JSON object or path to JSON metadata file (stored on submission version)',
      ),
    )
    .addOption(makeTagsOption())
    .addOption(makeSubmissionTagsOption())
    .addOption(makeYesOption())
    .action(clirun(works.register, { program, skipProjectLoading: true }));
  return command;
}

export function addWorksCLI(program: Command): void {
  const worksProgram = makeWorksCLI();
  worksProgram.addCommand(makeWorksListCLI(program));
  worksProgram.addCommand(makeWorksPushCLI(program));
  worksProgram.addCommand(makeWorksRegisterCLI(program));
  program.addCommand(worksProgram);
}
