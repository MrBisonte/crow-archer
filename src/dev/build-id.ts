/**
 * Which build a recording came from: the package version, `+`, and the short
 * commit, for example `0.1.0+5945a17`.
 *
 * vite.config.ts calls this once and injects the result as `__BUILD_ID__`, in
 * the build and in the dev server. The dev server therefore names the commit
 * it started on, and a change that is not committed does not show.
 */

import { execFileSync } from 'node:child_process';

const SHORT = 7;

/** The commit of the working directory. Throws where there is no git. */
export function gitCommit(): string {
  return execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  });
}

/** The first 7 characters of a commit hash, or null for any other text. */
function shortCommit(text: string | undefined): string | null {
  const hash = (text ?? '').trim();
  return /^[0-9a-f]{7,40}$/.test(hash) ? hash.slice(0, SHORT) : null;
}

/**
 * The build id. `fromEnv` is GIT_COMMIT, which wins because a Docker build has
 * neither git nor `.git`. With no commit from either source the id says
 * `unknown`, so the gap shows in the recording and the build still passes.
 */
export function buildId(version: string, fromEnv: string | undefined, git: () => string): string {
  const commit = shortCommit(fromEnv) ?? shortCommit(attempt(git));
  return `${version}+${commit ?? 'unknown'}`;
}

function attempt(git: () => string): string | undefined {
  try {
    return git();
  } catch {
    return undefined;
  }
}
