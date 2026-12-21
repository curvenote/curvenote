/* eslint-disable import/no-extraneous-dependencies */
import { describe, expect, it } from 'vitest';
import { computeInitialNextRunAt } from '@curvenote/scms-server';
import { previewCronSchedule } from './previewCronSchedule.js';

function serverAccepts(schedule: string): boolean {
  try {
    computeInitialNextRunAt(schedule.trim(), 'UTC');
    return true;
  } catch {
    return false;
  }
}

describe('previewCronSchedule', () => {
  it('shows nothing while the schedule field is empty or blank', () => {
    expect(previewCronSchedule('')).toBeNull();
    expect(previewCronSchedule('   ')).toBeNull();
  });

  it('describes a valid schedule in words, with 24-hour times', () => {
    expect(previewCronSchedule('0 9 * * 1-5')).toEqual({
      valid: true,
      description: 'At 09:00, Monday through Friday',
    });
    expect(previewCronSchedule('*/15 * * * *')).toEqual({
      valid: true,
      description: 'Every 15 minutes',
    });
  });

  it('ignores whitespace around the schedule, as the action does', () => {
    expect(previewCronSchedule('  0 9 * * 1-5  ')).toEqual(previewCronSchedule('0 9 * * 1-5'));
  });

  it('describes a macro such as @daily', () => {
    expect(previewCronSchedule('@daily')).toEqual({ valid: true, description: 'At 00:00' });
  });

  it('marks an expression the parser rejects as invalid', () => {
    const invalid = { valid: false, error: 'Invalid cron schedule expression' };
    expect(previewCronSchedule('not a cron')).toEqual(invalid);
    expect(previewCronSchedule('60 * * * *')).toEqual(invalid);
  });

  it('marks a date that never occurs as invalid, even though it can be put in words', () => {
    expect(previewCronSchedule('0 0 31 2 *')).toEqual({
      valid: false,
      error: 'Invalid cron schedule expression',
    });
  });

  // Known limitation: the preview only parses the expression, but the server also computes the next
  // run, which fails when no listed month has the day. Passes while the preview is wrong; when the
  // preview is fixed, change `it.fails` to `it`.
  it.fails('marks a day no listed month has (31 April or June) as invalid', () => {
    expect(previewCronSchedule('0 0 31 4,6 *')).toEqual({
      valid: false,
      error: 'Invalid cron schedule expression',
    });
  });

  it('says a schedule the parser accepts but cannot describe is valid', () => {
    expect(previewCronSchedule('* * * *')).toEqual({ valid: true, description: 'Valid schedule' });
  });

  it.each([
    '0 9 * * 1-5',
    '*/15 * * * *',
    '@daily',
    '0 */5 * * * *',
    '* * * *',
    ' 0 0 * * MON ',
    'not a cron',
    '60 * * * *',
    '0 0 31 2 *',
  ])('agrees with the server on whether %j is a valid schedule', (schedule) => {
    expect(previewCronSchedule(schedule)?.valid).toBe(serverAccepts(schedule));
  });

  it.fails('agrees with the server that "0 0 31 4,6 *" is not a valid schedule', () => {
    expect(previewCronSchedule('0 0 31 4,6 *')?.valid).toBe(serverAccepts('0 0 31 4,6 *'));
  });
});
