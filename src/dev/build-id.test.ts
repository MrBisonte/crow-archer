import { describe, expect, it } from 'vitest';

import { buildId } from './build-id';

const noGit = (): string => { throw new Error('git: not found'); };

describe('buildId', () => {
  it('joins the package version and the short commit', () => {
    expect(buildId('0.1.0', undefined, () => '5945a17\n')).toBe('0.1.0+5945a17');
  });

  it('takes the commit from the environment first, which is how a Docker build gets it', () => {
    expect(buildId('0.1.0', 'aa8e7e5', noGit)).toBe('0.1.0+aa8e7e5');
  });

  it('shortens a full commit hash', () => {
    expect(buildId('0.1.0', '5945a17c0ffee5945a17c0ffee5945a17c0ffee0', noGit)).toBe('0.1.0+5945a17');
  });

  it('says unknown instead of failing when there is no git', () => {
    expect(buildId('0.1.0', undefined, noGit)).toBe('0.1.0+unknown');
  });

  it('asks git when the environment value is empty, as an unset Docker argument is', () => {
    expect(buildId('0.1.0', '', () => '5945a17')).toBe('0.1.0+5945a17');
  });

  it('does not publish a value that is not a commit', () => {
    expect(buildId('0.1.0', '$(git rev-parse HEAD)', noGit)).toBe('0.1.0+unknown');
  });
});
