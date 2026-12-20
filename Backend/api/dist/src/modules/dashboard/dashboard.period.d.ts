import type { DashboardPeriodKey, DashboardPeriodView } from '@books/shared';
/** `date` shifted by whole months; the day is clipped to the target month's end. */
export declare function addMonths(date: string, months: number): string;
export declare function addDays(date: string, days: number): string;
/** The server's current date in Asia/Kolkata. */
export declare function todayInKolkata(now?: Date): string;
/** First day of the financial year containing `date`. */
export declare function fyStartOf(date: string, startMonth: number): string;
export declare function resolvePeriod(key: DashboardPeriodKey, today: string, startMonth: number): DashboardPeriodView;
/** `YYYY-MM` months ending with the month of `today`, oldest first. */
export declare function monthsEndingAt(today: string, count: number): string[];
