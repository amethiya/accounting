// Re-export point so app code imports primitives from `shared/ui`, never
// straight from `@books/ui`, keeping the FSD boundary rule enforceable.
export * from '@books/ui';

// Local primitives built for this app on top of `@books/ui` (no equivalent
// exists there yet). Candidates to promote up once a second app needs them —
// see each file's doc comment.
export * from './Can.js';
export * from './PoweredBy.js';
