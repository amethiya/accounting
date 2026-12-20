/**
 * Outgoing mail (T-0703 D7). Local only (HANDOFF §0, §9.11): the one transport
 * is `FileMailer`, which writes an RFC 5322 `.eml` file under
 * `${FILE_STORAGE_ROOT}/mail-outbox/` (the storage root is gitignored). A real
 * SMTP or provider transport is a later infrastructure decision behind the
 * same `Mailer` interface; no SMTP library is installed.
 *
 * Message bodies can carry secrets (an invitation link): this module never logs
 * a message, a recipient or a path beyond the file name.
 */
export interface MailMessage {
    to: string;
    subject: string;
    text: string;
    html?: string;
    /** T-1712: `Reply-To` address (one line; emitted through `headerValue`). */
    replyTo?: string;
    /** T-1712: display name for the From header (the sending company's name); the address stays the configured `MAIL_FROM`. */
    fromName?: string;
}
export interface Mailer {
    /** Returns an identifier of the stored/sent message (a file name for the file transport). */
    send(message: MailMessage): Promise<string>;
}
export declare const MAIL_OUTBOX_DIR = "mail-outbox";
export declare function buildEml(message: MailMessage, from: string, now?: Date): string;
export declare class FileMailer implements Mailer {
    private readonly root;
    private readonly from;
    constructor(root: string, from: string);
    send(message: MailMessage): Promise<string>;
}
/** The configured transport. `MAIL_TRANSPORT` accepts only `file` (validated in config/env.ts). */
export declare function getMailer(): Mailer;
