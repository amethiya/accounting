import type { PoolClient } from 'pg';
import type { ClientRequestDomainEvent, ClientRequestEventHandler } from './client-requests.types.js';
export declare function onClientRequestEvent(handler: ClientRequestEventHandler): () => void;
export declare function emitClientRequestEvent(client: PoolClient, event: ClientRequestDomainEvent): void;
