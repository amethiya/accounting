import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ExportFamily } from './reports.export.service.js';
export declare function makeExportHandler(family: ExportFamily): (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
export declare function makePrintHandler(family: ExportFamily): (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
