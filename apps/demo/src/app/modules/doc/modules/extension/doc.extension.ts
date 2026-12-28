export const DOC_EXTENSION_ROUTES = [
  {
    icon: 'event',
    title: 'Calendar',
    detail: 'dbx-calendar',
    ref: 'doc.extension.calendar'
  },
  {
    icon: 'code',
    title: 'Widget',
    detail: 'dbx-widget-view',
    ref: 'doc.extension.widget'
  },
  {
    icon: 'pin_drop',
    title: 'Mapbox',
    detail: 'mapbox extension',
    ref: 'doc.extension.mapbox'
  },
  {
    icon: 'table_view',
    title: 'Table',
    detail: 'table extension',
    ref: 'doc.extension.table'
  },
  {
    icon: 'edit_document',
    title: 'Editor',
    detail: 'document editor',
    ref: 'doc.extension.editor'
  },
  {
    icon: 'code',
    title: 'Structure',
    detail: 'structure',
    ref: 'doc.extension.structure'
  },
  {
    icon: 'download',
    title: 'Download',
    detail: 'download',
    ref: 'doc.extension.download'
  },
  {
    icon: 'upload',
    title: 'StorageFile',
    detail: 'storagefile',
    ref: 'doc.extension.storagefile'
  },
  {
    icon: 'folder',
    title: 'Zip',
    detail: 'zip',
    ref: 'doc.extension.zip'
  },
  {
    icon: 'picture_as_pdf',
    title: 'PDF Merge',
    detail: 'dbx-pdf-merge-editor',
    ref: 'doc.extension.pdf'
  },
  {
    icon: 'preview',
    title: 'Web File Preview',
    detail: 'web file preview',
    ref: 'doc.extension.webfilepreview'
  },
  {
    icon: 'help',
    title: 'Help',
    detail: 'dbx-help',
    ref: 'doc.extension.help'
  },
  {
    icon: 'vpn_key',
    title: 'OIDC',
    detail: 'oidc oauth components',
    ref: 'doc.extension.oidc'
  },
  {
    icon: 'quiz',
    title: 'Quiz',
    detail: 'dbx-form/quiz',
    ref: 'doc.extension.quiz'
  },
  {
    icon: 'auto_awesome',
    title: 'LLM Flow',
    detail: 'dbx-form/llm',
    ref: 'doc.extension.llm'
  },
  {
    icon: 'devices',
    title: 'Browser Agent',
    detail: 'dbx-browser-agent-view',
    ref: 'doc.extension.browseragent'
  },
  {
    icon: 'smart_toy',
    title: 'MCP Connect',
    detail: 'dbx-mcp-connect-button',
    ref: 'doc.extension.mcp'
  },
  {
    icon: 'perm_media',
    title: 'Audio/Video',
    detail: 'dbxAudioVideoPlayback, dbxImageHoverPreview, dbx-gallery',
    ref: 'doc.extension.audiovideo'
  }
];

export const DOC_EXTENSION_ROOT_ROUTE = {
  icon: 'list_alt',
  title: 'Extensions',
  detail: 'dbx-web extensions',
  ref: 'doc.extension',
  children: DOC_EXTENSION_ROUTES
};
