import type { FeatureEntry } from '@books/shared/feature-registry';

/** What the guide needs from the feature registry. Passed in by the shell, never imported sideways. */
export interface GuideRegistry {
  byId: ReadonlyMap<string, FeatureEntry>;
  /** Entry whose route best matches a pathname (list, create and detail pages all resolve). */
  findForPath: (pathname: string) => FeatureEntry | undefined;
}

export type GuideAccess = 'open' | 'turnedOff' | 'locked' | 'planned' | 'hidden';

export type ResolveGuideAccess = (entry: FeatureEntry) => GuideAccess;

export interface CurrentFeature {
  entry: FeatureEntry;
  access: GuideAccess;
}
