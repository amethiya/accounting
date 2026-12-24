import { buildApp } from './app.js';
import { env } from './config/env.js';
import { pool, sidePool } from './db/client.js';
import { redisConnection } from './jobs/queues.js';
import { startAiWorker } from './jobs/workers/ai.worker.js';
import { startBackupWorker } from './jobs/workers/backup.worker.js';
import { startBillingRenewalsWorker } from './jobs/workers/billing-renewals.worker.js';
import { startBookImportWorker } from './jobs/workers/book-import.worker.js';
import { startExpensesRecurringWorker } from './jobs/workers/expenses-recurring.worker.js';
import { startExtractReceiptWorker } from './jobs/workers/extract-receipt.worker.js';
import { startFileRetentionWorker } from './jobs/workers/file-retention.worker.js';
import { startFirmTasksWorker } from './jobs/workers/firm-tasks.worker.js';
import { startGst2bImportWorker } from './jobs/workers/gst-2b-import.worker.js';
import { startMailWorker } from './jobs/workers/mail.worker.js';
import { startNotificationsWorker } from './jobs/workers/notifications.worker.js';
import { startParseStatementWorker } from './jobs/workers/parse-statement.worker.js';
import { startPartnerDomainsWorker } from './jobs/workers/partner-domains.worker.js';
import { startSalesRecurringWorker } from './jobs/workers/sales-recurring.worker.js';
import { startWhatsAppWorker } from './jobs/workers/whatsapp.worker.js';

async function main(): Promise<void> {
  const app = buildApp();
  const worker = startParseStatementWorker();
  const mailWorker = startMailWorker();
  const salesRecurringWorker = startSalesRecurringWorker();
  const extractReceiptWorker = startExtractReceiptWorker();
  const expensesRecurringWorker = startExpensesRecurringWorker();
  const fileRetentionWorker = startFileRetentionWorker();
  const gst2bImportWorker = startGst2bImportWorker();
  const notificationsWorker = startNotificationsWorker();
  const firmTasksWorker = startFirmTasksWorker();
  const bookImportWorker = startBookImportWorker();
  const backupWorker = startBackupWorker();
  const billingRenewalsWorker = startBillingRenewalsWorker();
  const whatsappWorker = startWhatsAppWorker();
  const partnerDomainsWorker = startPartnerDomainsWorker();
  const aiWorker = startAiWorker();

  try {
    await app.listen({ port: env.PORT, host: '0.0.0.0' });
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info(`Received ${signal}, shutting down gracefully...`);
    await app.close();
    await worker.close();
    await mailWorker.close();
    await salesRecurringWorker.close();
    await extractReceiptWorker.close();
    await expensesRecurringWorker.close();
    await fileRetentionWorker.close();
    await gst2bImportWorker.close();
    await notificationsWorker.close();
    await firmTasksWorker.close();
    await bookImportWorker.close();
    await backupWorker?.close();
    await billingRenewalsWorker.close();
    await whatsappWorker?.close();
    await partnerDomainsWorker.close();
    await aiWorker.close();
    await redisConnection.quit().catch(() => redisConnection.disconnect());
    await pool.end();
    await sidePool.end();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

void main();
