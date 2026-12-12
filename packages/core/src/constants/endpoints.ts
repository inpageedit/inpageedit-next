export enum Endpoints {
  ANALYTICS_API_BASE = 'https://analytics.ipe.wiki/api/v6',
  ANALYTICS_DASH_URL = 'https://analytics.ipe.wiki',
  GITHUB_URL = 'https://github.com/inpageedit/inpageedit-next',
  GITHUB_OWNER = 'inpageedit',
  GITHUB_REPO = 'inpageedit-next',
  HOME_URL = 'https://www.ipe.wiki/',
  UPDATE_LOGS_URL = 'https://www.ipe.wiki/changelogs/',
  SDK_GUIDE_URL = 'https://www.ipe.wiki/development/sdk',
  PLUGIN_SUBMIT_GUIDE_URL = 'https://www.ipe.wiki/plugins/thirdparty/contributing',
  PLUGIN_STORE_WEBSITE_URL = 'https://registry.ipe.wiki/',
  PLUGIN_REGISTRY_URL = 'https://registry.ipe.wiki/registry.v2.json',
  /** Frozen for 0.19; 1.0 only maps it to PLUGIN_REGISTRY_URL when migrating preferences */
  PLUGIN_REGISTRY_V1_URL = 'https://registry.ipe.wiki/registry.v1.json',
  /** The official v1 index on jsDelivr, used by sites that cannot reach ipe.wiki */
  PLUGIN_REGISTRY_V1_JSDELIVR_URL = 'https://cdn.jsdelivr.net/gh/inpageedit/plugin-registry@dist/registry.v1.json',
  QQ_GROUP_ID = '1026023666',
}
