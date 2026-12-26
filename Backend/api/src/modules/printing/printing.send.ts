import type { FastifyReply } from 'fastify';

export async function sendPdf(reply: FastifyReply, pdf: Buffer, filename: string, download = false): Promise<void> {
  await reply
    .header('Content-Type', 'application/pdf')
    .header('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${filename}"`)
    .header('Cache-Control', 'no-store')
    .send(pdf);
}
