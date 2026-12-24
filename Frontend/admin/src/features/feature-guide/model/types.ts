import type { FeatureEntry } from '@books/shared/feature-registry';

/** What the guide needs from the feature registry. Passed in by the shell, never imported sideways. */
export interface GuideRegistry {
  byId: ReadonlyMap<string, FeatureEntry>;
  /** Entry whose route best matches a pathname (detail pages resolve too). */
  findForPath: (pathname: string) => FeatureEntry | undefined;
}

export type GuideAccess = 'open' | 'planned' | 'hidden';

export type ResolveGuideAccess = (entry: FeatureEntry) => GuideAccess;

export interface CurrentFeature {
  entry: FeatureEntry;
  access: GuideAccess;
}
