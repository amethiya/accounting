import type { PoolClient } from 'pg';
import type { ReviewDomainEvent, ReviewEventHandler } from './review.types.js';
export declare function onReviewEvent(handler: ReviewEventHandler): () => void;
export declare function emitReviewEvent(client: PoolClient, event: ReviewDomainEvent): void;
