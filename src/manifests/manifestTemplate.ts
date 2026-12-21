export const manifestTemplate = {
  $schema: '__SCHEMA__',
  manifest_version: 3,
  name: 'VSCode Icons Web',
  description: '__DESCRIPTION__',
  homepage_url: 'https://github.com/vscode-icons/vscode-icons-web',
  version: '__VERSION__',
  icons: {},
  content_scripts: [
    {
      matches: [],
      run_at: 'document_start',
    },
    {
      matches: [],
      run_at: 'document_idle',
    },
  ],
  web_accessible_resources: [
    {
      resources: [],
      matches: [],
    },
  ],
} as const;
