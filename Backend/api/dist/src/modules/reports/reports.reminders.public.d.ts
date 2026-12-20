/** The worker's check: send only a reminder that still exists and is `queued`. */
export declare function shouldDeliverReminder(companyId: string, reminderId: string): Promise<boolean>;
export declare const markReminderSent: (companyId: string, reminderId: string) => Promise<void>;
/** After the queue's final attempt: the error NAME only (never a message, which could carry an address). */
export declare const markReminderFailed: (companyId: string, reminderId: string, failureCode: string) => Promise<void>;
