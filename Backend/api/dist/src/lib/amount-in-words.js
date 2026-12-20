/**
 * T-1307 D10 (Q-SAL-17 A): English Indian-system words for a rupee amount, in every document language.
 * "5102.00" -> "Rupees Five Thousand One Hundred Two Only"; "5102.49" -> "Rupees Five Thousand One Hundred Two
 * and Forty Nine Paise Only". Works on the decimal STRING with BigInt, never a JS number (HANDOFF section 9.7).
 */
const ONES = [
    'Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
    'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
/** 0 to 99. */
function underHundred(n) {
    if (n < 20)
        return ONES[n] ?? '';
    const unit = n % 10;
    return unit === 0 ? (TENS[Math.floor(n / 10)] ?? '') : `${TENS[Math.floor(n / 10)] ?? ''} ${ONES[unit] ?? ''}`;
}
/** 0 to 999. */
function underThousand(n) {
    const hundreds = Math.floor(n / 100);
    const rest = n % 100;
    const parts = [];
    if (hundreds > 0)
        parts.push(`${ONES[hundreds] ?? ''} Hundred`);
    if (rest > 0)
        parts.push(underHundred(rest));
    return parts.join(' ');
}
/** A non-negative integer (as BigInt) in the Indian system: crore, lakh, thousand, hundred. */
function integerWords(n) {
    if (n === 0n)
        return 'Zero';
    const crore = n / 10000000n;
    let rest = Number(n % 10000000n);
    const parts = [];
    if (crore > 0n)
        parts.push(`${integerWords(crore)} Crore`);
    const lakh = Math.floor(rest / 100_000);
    rest %= 100_000;
    if (lakh > 0)
        parts.push(`${underHundred(lakh)} Lakh`);
    const thousand = Math.floor(rest / 1000);
    rest %= 1000;
    if (thousand > 0)
        parts.push(`${underHundred(thousand)} Thousand`);
    if (rest > 0)
        parts.push(underThousand(rest));
    return parts.join(' ');
}
export function amountInWords(amount) {
    const match = /^-?(\d+)(?:\.(\d+))?$/.exec(amount.trim());
    if (!match)
        throw new Error(`"${amount}" is not a valid decimal amount string.`);
    const rupees = BigInt(match[1] ?? '0');
    // Round half up on the third decimal digit, in integer arithmetic.
    const fraction = (match[2] ?? '').padEnd(3, '0');
    let paise = Number(fraction.slice(0, 2));
    let carry = rupees;
    if (Number(fraction[2] ?? '0') >= 5)
        paise += 1;
    if (paise === 100) {
        paise = 0;
        carry += 1n;
    }
    const rupeeWords = `Rupees ${integerWords(carry)}`;
    return paise > 0 ? `${rupeeWords} and ${underHundred(paise)} Paise Only` : `${rupeeWords} Only`;
}
//# sourceMappingURL=amount-in-words.js.map