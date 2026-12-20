export function deriveChequeStatus(h, today, cleared) {
    if (h.status === 'voided' || h.status === 'discarded')
        return 'cancelled';
    if (h.status === 'bounced')
        return 'bounced';
    if (h.status === 'draft')
        return h.chequeDate !== null && h.chequeDate > today ? 'post_dated' : 'due';
    if (cleared)
        return 'cleared';
    return h.presentedOn ? 'presented' : 'pending';
}
//# sourceMappingURL=banking.cheques.status.js.map