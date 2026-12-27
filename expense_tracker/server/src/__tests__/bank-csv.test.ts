import { describe, it, expect } from 'vitest';
import { readBankCsv } from '../bankCsv';
import { looksLikeTransfer, merchantKey, readableName } from '../merchants';

const summary = (csv: string) => readBankCsv(csv).lines.map((l) => [l.date, l.amountCents, l.description]);

describe('Bank formats', () => {
  it('reads a Bank of America card file', () => {
    const csv = 'Posted Date,Reference Number,Payee,Address,Amount\r\n03/04/2026,111,"CORNER SHOP, INC","TOWN  CA",-12.34\r\n03/05/2026,112,PAYMENT,,100.00\r\n';
    expect(readBankCsv(csv).format).toBe('bofa-card');
    expect(summary(csv)).toEqual([
      ['2026-03-04', 1234, 'CORNER SHOP, INC'],
      ['2026-03-05', -10000, 'PAYMENT'],
    ]);
  });

  it('reads a Bank of America checking file, past its summary and opening balance', () => {
    const csv = `Description,,Summary Amt.
Beginning balance as of 03/01/2026,,"1,000.00"
Total debits,,"-1,234.50"

Date,Description,Amount,Running Bal.
03/01/2026,Beginning balance as of 03/01/2026,,"1,000.00"
03/02/2026,"RENT ""MARCH""","-1,234.50","-234.50"
`;
    expect(readBankCsv(csv).format).toBe('bofa-checking');
    expect(summary(csv)).toEqual([['2026-03-02', 123450, 'RENT "MARCH"']]);
  });

  it('reads a Chase checking file, leaving out pending lines', () => {
    const csv = `Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #
DEBIT,03/04/2026,"GROCER 0042",-20.00,DEBIT_CARD,980.00,,
DEBIT,03/05/2026,"CAFE",-4.00,DEBIT_CARD, ,,
`;
    const result = readBankCsv(csv);
    expect(result.format).toBe('chase-checking');
    expect(result.pending).toBe(1);
    expect(summary(csv)).toEqual([['2026-03-04', 2000, 'GROCER 0042']]);
  });

  it('reads a Chase card file', () => {
    const csv = 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n03/04/2026,03/05/2026,CAFE,Food & Drink,Sale,-4.50,\n';
    expect(readBankCsv(csv).format).toBe('chase-card');
    expect(summary(csv)).toEqual([['2026-03-04', 450, 'CAFE']]);
  });

  it('reads a Capital One card file', () => {
    const csv = '\uFEFFTransaction Date,Posted Date,Card No.,Description,Category,Debit,Credit\n2026-03-04,2026-03-05,1234,CAFE,Dining,4.50,\n2026-03-06,2026-03-06,1234,REFUND,Other,,2.00\n';
    expect(readBankCsv(csv).format).toBe('capital-one-card');
    expect(summary(csv)).toEqual([
      ['2026-03-04', 450, 'CAFE'],
      ['2026-03-06', -200, 'REFUND'],
    ]);
  });

  it('names the columns of a file it does not know', () => {
    expect(() => readBankCsv('When,What,How Much\n1,2,3')).toThrow(/When, What, How Much/);
  });

  const card = 'Transaction Date,Post Date,Description,Category,Type,Amount,Memo\n';
  it.each([
    ['a date that does not exist', '02/30/2026,03/01/2026,CAFE,,Sale,-1.00,', /Line 2 .*date/],
    ['a missing amount', '03/01/2026,03/01/2026,CAFE,,Sale,,', /Line 2 .*amount/],
    ['a garbled amount', '03/01/2026,03/01/2026,CAFE,,Sale,1.2.3,', /Line 2 .*amount/],
    ['no description', '03/01/2026,03/01/2026,,,Sale,-1.00,', /Line 2 .*description/],
    ['an unclosed quote', '03/01/2026,03/01/2026,"CAFE,,Sale,-1.00,', /incomplete/],
  ])('rejects the whole file for %s', (_name, row, message) => {
    expect(() => readBankCsv(card + row)).toThrow(message);
  });

  it('gives the same line the same identity in another export, and numbers repeats', () => {
    const coffee = '03/04/2026,03/05/2026,CAFE,,Sale,-4.50,\n';
    const later = '03/04/2026,03/06/2026,CAFE,,Sale,-4.50,\n';
    const [a, b, c] = readBankCsv(card + coffee + coffee + later).lines;
    const [again] = readBankCsv(card + coffee).lines;
    expect(again.fingerprint).toBe(a.fingerprint);
    expect([a.occurrence, b.occurrence]).toEqual([1, 2]);
    expect(b.fingerprint).toBe(a.fingerprint);
    expect(c.fingerprint).not.toBe(a.fingerprint);
  });
});

describe('Merchant names', () => {
  it.each([
    ['SQ *BLUE BTL 0423', 'BLUE BTL', 'Blue Btl'],
    ['AMAZON MKTPL*ZX9TT1', 'AMAZON MKTPL', 'Amazon Mktpl'],
    ["TRADER JOE'S #123", "TRADER JOE'S", "Trader Joe's"],
    ['Netflix.com', 'NETFLIX.COM', 'Netflix.com'],
    ['CHECK 1001', 'CHECK 1001', 'Check'],
    ['12345', '12345', '12345'],
  ])('%s', (raw, key, name) => {
    expect(merchantKey(raw)).toBe(key);
    expect(readableName(raw)).toBe(name);
  });

  it('recognises card payments and transfers', () => {
    expect(looksLikeTransfer('CHASE CREDIT CRD AUTOPAY')).toBe(true);
    expect(looksLikeTransfer('Online Transfer to SAV ...1')).toBe(true);
    expect(looksLikeTransfer('Payment Thank You-Mobile')).toBe(true);
    expect(looksLikeTransfer('CORNER CAFE')).toBe(false);
  });
});
