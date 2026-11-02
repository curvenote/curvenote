import classNames from 'classnames';
import {
  AcademicCapIcon,
  ArrowRightCircleIcon,
  CheckCircleIcon,
  MinusCircleIcon,
  ShieldCheckIcon,
  XCircleIcon,
} from '@heroicons/react/24/solid';
import { PlusCircleIcon } from '@heroicons/react/24/outline';
import * as Collapsible from '@radix-ui/react-collapsible';
import { MyST } from '@curvenote/render-base';
import { Tooltip } from './myst-to-react/hover-popover.js';
import React, { useState } from 'react';
import useSwr from 'swr';
import { CheckStatus } from '@curvenote/check-definitions';
import type { CheckDefinition, CheckResult } from '@curvenote/check-definitions';
import type { Processed, Results } from './types.js';
import { processChecks } from './utils.js';

const fetcher = (...args: Parameters<typeof fetch>) =>
  fetch(...args).then((res) => {
    if (res.status === 200) return res.json();
    throw new Error(`Content returned with status ${res.status}.`);
  });

export function LoadingBar({ isLoading }: { isLoading?: boolean }) {
  if (!isLoading) return null;
  return (
    <div
      className={classNames(
        'min-w-[50px] absolute h-[2px] z-50 bg-blue-500 left-0 -top-4 transition-transform',
        {
          'animate-load scale-x-40': isLoading,
          'scale-x-100': !isLoading,
        },
      )}
    />
  );
}

function MoreInformation({ checkId }: { checkId: string }) {
  const { data, isLoading } = useSwr(`/v1/checks/${checkId}/docs`, fetcher);
  if (!data && !isLoading) return null;
  return (
    <>
      <LoadingBar isLoading={isLoading} />
      <div className="article">{data && <MyST ast={data.mdast} />}</div>
    </>
  );
}

function Dropdown({
  icon,
  title,
  tooltip = (open) => (open ? 'Hide Dropdown' : 'Show Dropdown'),
  children,
}: {
  icon?: React.ReactNode;
  title?: React.ReactNode;
  tooltip?: (open: boolean) => React.ReactNode;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible.Root
      className="m-2 overflow-hidden border rounded-md border-slate-200"
      open={open}
      onOpenChange={setOpen}
    >
      <Collapsible.Trigger asChild>
        <button className="flex flex-row w-full gap-2 px-4 py-2 border-b outline-none group border-slate-200 bg-slate-50 dark:bg-slate-800 dark:hover:bg-slate-700 hover:bg-slate-100">
          {icon && <div className="self-center flex-none">{icon}</div>}
          {title && <div className="self-center text-sm text-left grow">{title}</div>}
          {!title && !icon && <div className="grow" />}
          <div className="self-center flex-none rounded-full group-focus:text-blue-500 group-focus:outline outline-blue-200 outline-2">
            <Tooltip title={tooltip(open)}>
              {open ? (
                <MinusCircleIcon height="1.5rem" width="1.5rem" />
              ) : (
                <PlusCircleIcon height="1.5rem" width="1.5rem" />
              )}
            </Tooltip>
          </div>
        </button>
      </Collapsible.Trigger>
      <Collapsible.Content className="relative">
        <div className="m-4">{children}</div>
      </Collapsible.Content>
    </Collapsible.Root>
  );
}

function CheckHelp({ check }: { check: Processed }) {
  return (
    <Dropdown
      icon={
        <Tooltip title="Show help for this check!">
          <AcademicCapIcon className="text-slate-400" height="1.5rem" width="1.5rem" />
        </Tooltip>
      }
      title={<strong className="m-2">More Information</strong>}
      tooltip={(open) => (open ? 'Hide Help' : 'Show Help')}
    >
      <div className="m-4">
        <div className="text-sm">
          <strong>Purpose</strong>: {check.purpose}
        </div>
        <MoreInformation checkId={check.id} />
      </div>
    </Dropdown>
  );
}

function CheckChildren({ checks }: { checks?: Processed[] }) {
  if (!checks || checks.length === 0) return null;
  return (
    <Dropdown
      icon={
        <Tooltip title={`${checks.length} dependent checks could not be run`}>
          <MinusCircleIcon className="text-slate-400" height="1.5rem" width="1.5rem" />
        </Tooltip>
      }
      title={<strong className="m-2">Additional Errors</strong>}
      tooltip={(open) => (open ? 'Hide Help' : 'Show Help')}
    >
      <div className="my-2">
        {checks.map((child, i) => (
          <Check key={i} check={child} />
        ))}
      </div>
    </Dropdown>
  );
}

function Check({ check }: { check: Processed }) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible.Root
      className={classNames('my-3 border rounded-md hover:shadow dark:bg-gray-800', {
        'border-orange-200': check.status === 'fail' && check.optional,
        'border-red-500': check.status === 'fail' && !check.optional,
        'border-green-500': check.status === 'pass',
      })}
      open={open}
      onOpenChange={setOpen}
    >
      <div className="flex flex-row gap-2 p-2">
        <div className="self-start flex-none h-8">
          {check.status === 'fail' && (
            <Tooltip title="Check Failed. :(">
              <XCircleIcon
                className={classNames({
                  'text-red-700': !check.optional,
                  'text-orange-400': check.optional,
                })}
                height="2rem"
                width="2rem"
              />
            </Tooltip>
          )}
          {check.status === 'pass' && (
            <Tooltip title="Check Passed!! 🚀">
              <ShieldCheckIcon className="text-green-600" height="2rem" width="2rem" />
            </Tooltip>
          )}
          {check.status === 'error' && (
            <Tooltip title="Check Did Not Run">
              <MinusCircleIcon className="text-slate-400" height="2rem" width="2rem" />
            </Tooltip>
          )}
        </div>
        <div className="self-center text-lg grow">
          <strong>{check.title}</strong>
          {check.optional && ' (optional)'}
        </div>
        <Collapsible.Trigger asChild>
          <button className="px-2 text-sm border rounded-sm outline-none group border-slate-200 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-700 focus:outline focus:outline-blue-200">
            {open ? 'Hide' : 'Show'} Checks
          </button>
        </Collapsible.Trigger>
      </div>
      <div className="mx-[13px]">
        {check.processedHelp?.map(({ help, optional, status }, i) => {
          return (
            <div key={i} className="flex flex-row gap-3 group">
              {status === CheckStatus.fail && (
                <XCircleIcon
                  className={classNames(
                    'self-center transition-transform group-hover:translate-x-0.5',
                    {
                      'group-hover:text-red-800': !optional,
                      'group-hover:text-orange-500': optional,
                    },
                  )}
                  width="1.5rem"
                />
              )}
              {status === CheckStatus.error && (
                <MinusCircleIcon
                  className="self-center transition-transform group-hover:text-slate-800 group-hover:translate-x-0.5"
                  width="1.5rem"
                />
              )}
              {status === CheckStatus.pass && (
                <ArrowRightCircleIcon
                  className="self-center transition-transform group-hover:text-green-800 group-hover:translate-x-0.5"
                  width="1.5rem"
                />
              )}
              <div className="self-center">{help}</div>
            </div>
          );
        })}
        {check.nice?.map((nice, i) => {
          return (
            <div key={i} className="flex flex-row gap-3 group">
              <CheckCircleIcon className="self-center text-green-800" width="1.5rem" />
              <div className="self-center">{nice}</div>
            </div>
          );
        })}
      </div>

      <Collapsible.Content>
        <div className="mx-4 my-2">
          <strong>Checks</strong>
          {check.checks?.map((related, i) => {
            return (
              <div key={i} className="mx-2">
                {related.status === 'pass' && (
                  <span className="mr-3 font-mono text-green-600 select-none">✓</span>
                )}
                {related.status === 'fail' && (
                  <span className="mr-3 font-mono text-red-700 select-none">×</span>
                )}
                {related.status === 'error' && (
                  <span className="mr-3 font-mono text-yellow-600 select-none">×</span>
                )}
                <span>{related.message}</span>
              </div>
            );
          })}
        </div>
      </Collapsible.Content>

      <CheckHelp check={check} />
      <CheckChildren checks={check.errors} />
    </Collapsible.Root>
  );
}

function PassingChecks({ checks }: { checks: Results }) {
  const passing = checks.results.filter(({ status }) => status === 'pass');
  const onlyPassing = passing.length === checks.results.length;
  const [open, setOpen] = useState(onlyPassing);
  if (passing.length === 0) return null;
  return (
    <div className="mb-4 rounded-lg dark:p-2 dark:bg-gray-800">
      <div className="flex flex-row gap-2 pl-1">
        <div className="self-start flex-none">
          <Tooltip title="🥳 Nice work!">
            <ShieldCheckIcon className="text-green-600" height="2.5rem" width="2.5rem" />
          </Tooltip>
        </div>
        <h2 className="self-center p-0 m-0 grow">
          {checks.checksPassed} checks passed{onlyPassing && ' - Nice Work! 🥳'}
        </h2>
        {!onlyPassing && (
          <button
            className="self-center px-2 py-1 text-sm border rounded-sm outline-none h-fit group border-slate-200 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-700 focus:outline focus:outline-blue-200"
            onClick={() => setOpen(!open)}
          >
            {open ? 'Hide' : 'Show'} Passing Checks
          </button>
        )}
      </div>
      {open &&
        passing.map((check, i: number) => {
          if (check.hide) return null;
          return <Check key={i} check={check} />;
        })}
    </div>
  );
}

function FailingChecks({ checks }: { checks: Results }) {
  const failing = checks.results.filter(({ status }) => status !== 'pass');
  const [open, setOpen] = useState(true);
  if (failing.length === 0) return null;
  let message: string;
  if (checks.optionalChecksFailed === checks.checksFailed) {
    message = `${checks.checksFailed} optional checks failed`;
  } else if (checks.optionalChecksFailed > 0) {
    message = `${checks.checksFailed} checks failed (${checks.checksFailed - checks.optionalChecksFailed} required)`;
  } else {
    message = `${checks.checksFailed} checks failed`;
  }
  return (
    <div className="mt-6 rounded-lg dark:p-2 dark:bg-gray-800">
      <div className="flex flex-row gap-2 pl-1">
        <div className="self-start flex-none">
          <XCircleIcon
            className={classNames({
              'text-red-700': checks.optionalChecksFailed !== checks.checksFailed,
              'text-orange-400': checks.optionalChecksFailed === checks.checksFailed,
            })}
            height="2.5rem"
            width="2.5rem"
          />
        </div>
        <h2 className="self-center p-0 m-0 grow">{message}</h2>
        <button
          className="self-center px-2 py-1 text-sm border rounded-sm outline-none h-fit group border-slate-200 bg-slate-50 hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-700 focus:outline focus:outline-blue-200"
          onClick={() => setOpen(!open)}
        >
          {open ? 'Hide' : 'Show'} Failing Checks
        </button>
      </div>
      {open &&
        failing.map((check, i: number) => {
          if (check.hide) return null;
          return <Check key={i} check={check} />;
        })}
    </div>
  );
}

export function Checks({
  className,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  date_created,
  results,
}: {
  className?: string;
  date_created?: string;
  results?: (CheckResult & CheckDefinition)[];
}) {
  const checks = processChecks(results ?? []);
  return (
    <div className={className}>
      <PassingChecks checks={checks} />
      <FailingChecks checks={checks} />
    </div>
  );
}
