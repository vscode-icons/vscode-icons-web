import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { createManifest } from '../../src/manifests/createManifest.ts';
import { browserVendor } from '../../src/types.ts';

function getManifestProperty(
  manifestObject: Record<string, unknown>,
  propertyName: string,
): unknown {
  return Reflect.get(manifestObject, propertyName);
}

void describe('browser manifests', (): void => {
  void it('adds Firefox settings without affecting other browsers', async (): Promise<void> => {
    const outputDirectory = await mkdtemp(
      join(tmpdir(), 'vscode-icons-firefox-settings-'),
    );
    try {
      await createManifest([], outputDirectory, browserVendor.FIREFOX);
      let manifest = JSON.parse(
        await readFile(join(outputDirectory, 'manifest.json'), 'utf8'),
      ) as Record<string, unknown>;
      assert.deepEqual(manifest.browser_specific_settings, {
        gecko: {
          id: '{b377c508-b2a8-87ce-a3e3-8653501c67be}',
          data_collection_permissions: { required: ['none'] },
        },
        gecko_android: {},
      });

      for (const browser of [browserVendor.CHROME, browserVendor.EDGE]) {
        await createManifest([], outputDirectory, browser);
        manifest = JSON.parse(
          await readFile(join(outputDirectory, 'manifest.json'), 'utf8'),
        ) as Record<string, unknown>;
        assert.equal('browser_specific_settings' in manifest, false);
      }
    } finally {
      await rm(outputDirectory, { force: true, recursive: true });
    }
  });

  void it('uses browser-specific dynamic resource URLs', async (): Promise<void> => {
    const outputDirectory = await mkdtemp(
      join(tmpdir(), 'vscode-icons-firefox-'),
    );

    try {
      await createManifest(
        [join(outputDirectory, 'index.js')],
        outputDirectory,
        browserVendor.FIREFOX,
      );
      const firefoxManifest = JSON.parse(
        await readFile(join(outputDirectory, 'manifest.json'), 'utf8'),
      ) as Record<string, unknown>;
      assert.equal(
        getManifestProperty(firefoxManifest, '$schema'),
        'https://json.schemastore.org/webextension',
      );
      const contentScripts = getManifestProperty(
        firefoxManifest,
        'content_scripts',
      ) as Array<Record<string, unknown>>;
      const webAccessibleResources = getManifestProperty(
        firefoxManifest,
        'web_accessible_resources',
      ) as Array<Record<string, unknown>>;
      const [firefoxResource] = webAccessibleResources;
      const initialContentScript = contentScripts[0] as Record<string, unknown>;
      const idleContentScript = contentScripts[1] as Record<string, unknown>;

      assert.deepEqual(getManifestProperty(initialContentScript, 'css'), [
        'styles/bitbucket.css',
        'styles/github-gist.css',
        'styles/github.css',
        'styles/gitlab.css',
        'styles/index.css',
        'styles/sourceforge.css',
      ]);
      assert.equal(
        getManifestProperty(initialContentScript, 'run_at'),
        'document_start',
      );
      assert.equal('js' in initialContentScript, false);
      assert.deepEqual(getManifestProperty(idleContentScript, 'js'), [
        'index.js',
      ]);
      assert.equal('css' in idleContentScript, false);
      assert.equal(
        getManifestProperty(idleContentScript, 'run_at'),
        'document_idle',
      );
      assert.deepEqual(
        getManifestProperty(initialContentScript, 'matches'),
        getManifestProperty(idleContentScript, 'matches'),
      );
      assert.ok(firefoxResource);
      assert.deepEqual(getManifestProperty(firefoxResource, 'resources'), [
        'icons/*',
        'images/loader.svg',
      ]);
      assert.equal('use_dynamic_url' in firefoxResource, false);
      assert.ok(
        (getManifestProperty(firefoxResource, 'matches') as string[]).includes(
          'https://github.com/*',
        ),
      );

      await createManifest(
        [join(outputDirectory, 'index.js')],
        outputDirectory,
        browserVendor.CHROME,
      );
      const chromeManifest = JSON.parse(
        await readFile(join(outputDirectory, 'manifest.json'), 'utf8'),
      ) as Record<string, unknown>;
      assert.equal(
        getManifestProperty(chromeManifest, '$schema'),
        'https://json.schemastore.org/chrome-manifest',
      );
      const chromeResources = getManifestProperty(
        chromeManifest,
        'web_accessible_resources',
      ) as Array<Record<string, unknown>>;
      const chromeIcons = getManifestProperty(
        chromeManifest,
        'icons',
      ) as Record<string, string>;
      const [chromeResource] = chromeResources;

      assert.ok(chromeResource);
      assert.ok(Object.keys(chromeIcons).length > 0);
      for (const [size, path] of Object.entries(chromeIcons)) {
        const image = await readFile(path);
        assert.deepEqual(
          image.subarray(0, 8),
          Buffer.from('89504e470d0a1a0a', 'hex'),
        );
        assert.equal(image.readUInt32BE(16), Number(size));
        assert.equal(image.readUInt32BE(20), Number(size));
      }
      assert.equal(
        getManifestProperty(chromeResource, 'use_dynamic_url'),
        true,
      );

      await createManifest(
        [join(outputDirectory, 'index.js')],
        outputDirectory,
        browserVendor.EDGE,
      );
      const edgeManifest = JSON.parse(
        await readFile(join(outputDirectory, 'manifest.json'), 'utf8'),
      ) as Record<string, unknown>;
      const edgeResources = getManifestProperty(
        edgeManifest,
        'web_accessible_resources',
      ) as Array<Record<string, unknown>>;
      const [edgeResource] = edgeResources;

      assert.ok(edgeResource);
      assert.equal(getManifestProperty(edgeResource, 'use_dynamic_url'), true);

      for (const manifest of [firefoxManifest, chromeManifest, edgeManifest]) {
        const scripts = manifest.content_scripts as Array<
          Record<string, unknown>
        >;
        const [initial, idle] = scripts;
        assert.ok(initial);
        assert.ok(idle);
        assert.equal('js' in initial, false);
        assert.ok(Array.isArray(initial.css) && initial.css.length > 0);
        assert.equal('css' in idle, false);
        assert.deepEqual(idle.js, ['index.js']);
      }
    } finally {
      await rm(outputDirectory, { force: true, recursive: true });
    }
  });
});
