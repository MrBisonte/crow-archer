/**
 * The page players download has to be a page a browser can run.
 *
 * Every other test runs the sources, so a build tool that writes a broken script
 * passes them all. PR #67 did: Vite 8.4 changed a marker that the single-file
 * plugin replaces, and the published page was a black screen.
 */
import { build, parseAst } from 'vite';
import { describe, expect, it } from 'vitest';

/** The inlined script of the page that `npm run build` writes. */
async function builtScript(): Promise<string> {
  const output = await build({ logLevel: 'silent', build: { write: false } });
  if (!('output' in output)) throw new Error('expected one build output');
  const page = output.output.find((file) => file.fileName === 'index.html');
  if (page?.type !== 'asset') throw new Error('the build wrote no index.html');
  const html = String(page.source);
  const open = /<script type="module"[^>]*>/.exec(html);
  if (!open) throw new Error('the page has no inlined script');
  const start = open.index + open[0].length;
  return html.slice(start, html.indexOf('</script', start));
}

describe('the built page', () => {
  it('holds the whole game in one script that parses', async () => {
    const script = await builtScript();
    expect(script.length).toBeGreaterThan(100_000);
    expect(() => parseAst(script)).not.toThrow();
  });
});
