import { type ErrorEnvelope } from '@books/shared';
import type { FastifyPluginAsync } from 'fastify';
import { AppError } from '../common/errors.js';
export declare function envelopeFor(error: AppError): ErrorEnvelope;
export declare const errorHandlerPlugin: FastifyPluginAsync;
