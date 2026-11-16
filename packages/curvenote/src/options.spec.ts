import { Command } from 'commander';
import { describe, expect, test } from 'vitest';
import { makeSubmissionTagsOption, parseCommaList } from './options.js';

describe('--submission-tags', () => {
  function parse(args: string[]) {
    const program = new Command().exitOverride().addOption(makeSubmissionTagsOption());
    return program.parse(['node', 'curvenote', ...args]).opts();
  }

  test('parses a comma-separated list', () => {
    expect(parse(['--submission-tags', 'Blog Post, Tutorial']).submissionTags).toEqual([
      'Blog Post',
      'Tutorial',
    ]);
  });

  test('an empty value gives an empty list', () => {
    expect(parse(['--submission-tags', '']).submissionTags).toEqual([]);
  });

  test('is undefined when the flag is not passed', () => {
    expect(parse([]).submissionTags).toBeUndefined();
  });
});

describe('parseCommaList', () => {
  test('splits on commas and trims each value', () => {
    expect(parseCommaList('v1, preprint')).toEqual(['v1', 'preprint']);
  });

  test('drops empty values', () => {
    expect(parseCommaList('a,,b ')).toEqual(['a', 'b']);
  });

  test('appends to the values of an earlier flag', () => {
    expect(parseCommaList('c', ['a'])).toEqual(['a', 'c']);
  });

  test('returns an empty list for an empty value', () => {
    expect(parseCommaList('')).toEqual([]);
  });
});
