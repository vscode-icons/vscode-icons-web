import type { Browser, Page } from 'puppeteer';

import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import { build } from 'esbuild';
import { launch } from 'puppeteer';

import { browserVendor } from '../../src/types.ts';
import { postBundle, preBundle } from '../../src/utils.ts';

const vendor = process.env.BROWSER ?? browserVendor.CHROME;
if (
  vendor !== browserVendor.CHROME &&
  vendor !== browserVendor.EDGE &&
  vendor !== browserVendor.FIREFOX
) {
  throw new Error(
    'BROWSER must be CHROME, EDGE, or FIREFOX for browser tests.',
  );
}

const fixtures: Record<string, string> = {
  'github.com': `<table><tbody><tr class="react-directory-row"><td class="react-directory-filename-column">
    <svg class="octicon-file" width="16" height="16"></svg>
    <span class="react-directory-filename-cell"><a>example.ts</a></span>
    </td></tr></tbody></table>`,
  'gist.github.com': `<div class="file-header"><div class="file-info">
    <svg class="octicon" width="16" height="16"></svg><a>example.ts</a>
    </div></div>`,
  'gitlab.com': `<div class="tree-item"><svg class="file-icon" width="16" height="16"></svg>
    <a class="tree-item-link">example.ts</a></div>`,
  'codeberg.org': `<table id="repo-files-table"><tbody><tr class="ready">
    <td class="name"><svg class="octicon-file" width="16" height="16"></svg><a>example.ts</a></td>
    </tr></tbody></table>`,
  'bitbucket.org': `<table data-qa="repository-directory"><tbody><tr><td>
    <svg width="16" height="16"></svg><a href="/owner/repo/src/main/example.ts">example.ts</a>
    </td></tr></tbody></table>`,
  'sourceforge.net': `<table id="files_list"><tbody><tr class="file"><th>
    <a><i class="icon"></i><span class="name">example.ts</span></a>
    </th></tr></tbody></table>`,
};

void describe('packaged extension', (): void => {
  let directory: string;
  let browser: Browser;
  let page: Page;

  before(async (): Promise<void> => {
    directory = await mkdtemp(join(tmpdir(), 'vscode-icons-e2e-'));
    await preBundle(directory, false);
    const bundle = await build({
      entryPoints: ['src/index.ts'],
      outfile: join(directory, 'index.js'),
      bundle: true,
      minify: true,
      format: 'iife',
      platform: 'browser',
      target: ['chrome130', 'edge130', 'firefox130'],
      metafile: true,
    });
    await postBundle(bundle.metafile.outputs, directory, vendor);
    browser = await launch({
      browser: vendor === browserVendor.FIREFOX ? 'firefox' : 'chrome',
      executablePath: join(
        process.cwd(),
        '.cache',
        vendor === browserVendor.CHROME
          ? 'chrome'
          : vendor === browserVendor.FIREFOX
            ? 'firefox'
            : 'chromium',
        'browser',
      ),
      enableExtensions: [directory],
    });
    page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on('request', (request): void => {
      const url = new URL(request.url());
      const fixture = fixtures[url.hostname];
      if (request.isNavigationRequest() && fixture) {
        void request.respond({
          status: 200,
          contentType: 'text/html',
          body: `<!doctype html><html><head><script>
            addEventListener('pageshow', event => {
              document.documentElement.dataset.restored = String(event.persisted);
            });
          </script></head><body>${fixture}</body></html>`,
        });
      } else if (
        url.protocol === 'chrome-extension:' ||
        url.protocol === 'moz-extension:'
      ) {
        void request.continue();
      } else {
        void request.abort();
      }
    });
  });

  after(async (): Promise<void> => {
    try {
      await browser?.close();
    } finally {
      if (directory) {
        await rm(directory, { recursive: true, force: true });
      }
    }
  });

  for (const host of Object.keys(fixtures)) {
    void it(`loads the file icon on ${host}`, async (): Promise<void> => {
      await page.goto(`https://${host}/owner/repo`, {
        waitUntil: 'load',
      });
      await page.waitForFunction((): boolean => {
        const image = document.querySelector<HTMLImageElement>(
          'img[data-vscode-icons]',
        );
        return !!image && image.complete && image.naturalWidth > 0;
      });
      const image = await page.$eval(
        'img[data-vscode-icons]',
        (element): { src: string; alt: string } => ({
          src: element.src,
          alt: element.alt,
        }),
      );
      assert.match(
        image.src,
        /^(?:chrome|moz)-extension:\/\/.*\/icons\/file_type_typescript\.svg$/,
      );
      assert.equal(image.alt, 'typescript');
    });
  }

  void it('replaces icons added after the initial page load', async (): Promise<void> => {
    await page.goto('https://github.com/owner/repo', { waitUntil: 'load' });
    await page.waitForSelector('img[data-vscode-icons]');
    await page.evaluate((): void => {
      document.querySelector('tbody')?.insertAdjacentHTML(
        'beforeend',
        `<tr class="react-directory-row"><td class="react-directory-filename-column">
          <svg width="16" height="16"></svg>
          <span class="react-directory-filename-cell"><a>example.js</a></span>
        </td></tr>`,
      );
    });
    await page.waitForFunction((): boolean => {
      const images = document.querySelectorAll<HTMLImageElement>(
        'img[data-vscode-icons]',
      );
      return (
        images.length === 2 &&
        Array.from(images).some(
          (image): boolean =>
            /\/file_type_(?:light_)?js\.svg$/.test(image.src) &&
            image.complete &&
            image.naturalWidth > 0,
        )
      );
    });
  });

  void it('restores a page with the extension from the back/forward cache', async (): Promise<void> => {
    await page.goto('https://github.com/owner/repo/first', {
      waitUntil: 'load',
    });
    await page.waitForSelector('img[data-vscode-icons]');
    await page.goto('https://github.com/owner/repo/second', {
      waitUntil: 'load',
    });
    await page.waitForSelector('img[data-vscode-icons]');
    await page.evaluate((): void => history.back());
    await page.waitForFunction(
      (): boolean => location.pathname === '/owner/repo/first',
    );
    assert.equal(
      await page.evaluate(
        (): string | undefined => document.documentElement.dataset.restored,
      ),
      'true',
      'The original page was not restored from the back/forward cache.',
    );
    assert.equal(
      await page
        .$$('img[data-vscode-icons]')
        .then((images): number => images.length),
      1,
    );
    await page.evaluate((): void => history.forward());
    await page.waitForFunction(
      (): boolean => location.pathname === '/owner/repo/second',
    );
    assert.equal(
      await page.evaluate(
        (): string | undefined => document.documentElement.dataset.restored,
      ),
      'true',
      'The second page was not restored from the back/forward cache.',
    );
    assert.equal(
      await page
        .$$('img[data-vscode-icons]')
        .then((images): number => images.length),
      1,
    );
  });
});
