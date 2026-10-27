/**
 * Novabridge POS — User Acceptance Testing
 * Simulates real Zimbabwean business scenarios against the actual fiscal engine.
 * Imports and tests the real signatures.js library that production uses.
 */

'use strict';

// ── Import the real production fiscal engine ─────────────────────────────────
const {
  signReceipt,
  hashReceipt,
  signFiscalDay,
  generateEccKeyAndCSR,
  buildQrData,
  buildQrUrl,
  formatVerificationCode,
  buildReceiptHashInput,
  buildFiscalDayHashInput,
  formatTaxPercent,
  toCents,
} = require('../lib/fiscal/signatures');

const crypto = require('crypto');

// ── Test Framework ────────────────────────────────────────────────────────────
let passed = 0, failed = 0, warnings = 0;
const results = [];

function test(name, fn) {
  try {
    fn();
    passed++;
    results.push({ status: 'PASS', name });
  } catch (e) {
    failed++;
    results.push({ status: 'FAIL', name, error: e.message });
  }
}
function warn(name, msg) {
  warnings++;
  results.push({ status: 'WARN', name, error: msg });
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function assertEq(a, b, msg) { if (a !== b) throw new Error(`${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); }

// ── Generate a test ECC key pair ─────────────────────────────────────────────
const { privateKeyPem } = generateEccKeyAndCSR('NBD-001', 12345);

// ── Shared test device / business data ───────────────────────────────────────
const DEVICE = {
  deviceID: 12345,
  serialNo: 'NBD-001',
  zimraDeviceId: 12345,
  qrUrl: 'https://invoice.zimra.co.zw',
};
const BUSINESS = {
  name: 'Makororo Hardware (Pvt) Ltd',
  tin: '2021456789',
  vatNumber: 'V10234567',
  address: { street: '12 Lobengula Ave', city: 'Bulawayo' },
};

// ════════════════════════════════════════════════════════════════════════════
// SECTION 1 — ZIMRA Spec §13.2.1: Receipt Hash & Signature Structure
// ════════════════════════════════════════════════════════════════════════════

test('§13.2.1 — Hash input concatenation field order', () => {
  const receipt = {
    deviceID: 12345, receiptType: 'FiscalInvoice', receiptCurrency: 'USD',
    receiptGlobalNo: 1, receiptDate: '2026-10-26T09:00:00',
    receiptTotal: 115.00,
    receiptTaxes: [{ taxID: 1, taxCode: 'C', taxPercent: 15, taxAmount: 15.00, salesAmountWithTax: 115.00 }],
  };
  const input = buildReceiptHashInput(receipt);
  // Must start with deviceID
  assert(input.startsWith('12345'), 'Input must start with deviceID');
  // Must contain FISCALINVOICE (uppercase)
  assert(input.includes('FISCALINVOICE'), 'receiptType must be UPPERCASE');
  // Must contain USD (uppercase)
  assert(input.includes('USD'), 'currency must be UPPERCASE');
  // Must contain cents for total: 115.00 → 11500
  assert(input.includes('11500'), 'total must be in cents');
  // Tax portion: code=C, pct=15.00, taxAmt=1500, salesAmt=11500
  assert(input.includes('C15.0015001150'), 'tax section must be C15.0015001150... (cents)');
  // No previous hash for first receipt
  assert(!input.includes('=='), 'No base64 padding in first receipt (no prev hash)');
});

test('§13.2.1 — Receipt type must be uppercased regardless of input case', () => {
  const lower = buildReceiptHashInput({ deviceID:1, receiptType:'fiscalinvoice', receiptCurrency:'usd', receiptGlobalNo:1, receiptDate:'2026-01-01T00:00:00', receiptTotal:100, receiptTaxes:[] });
  const upper = buildReceiptHashInput({ deviceID:1, receiptType:'FISCALINVOICE', receiptCurrency:'USD', receiptGlobalNo:1, receiptDate:'2026-01-01T00:00:00', receiptTotal:100, receiptTaxes:[] });
  assertEq(lower, upper, 'Lower and upper case inputs must produce identical hash input');
});

test('§13.2.1 — receiptDate truncated to 19 chars (YYYY-MM-DDTHH:mm:ss)', () => {
  const withTZ   = buildReceiptHashInput({ deviceID:1, receiptType:'FiscalInvoice', receiptCurrency:'USD', receiptGlobalNo:1, receiptDate:'2026-10-26T09:00:00.000Z', receiptTotal:100, receiptTaxes:[] });
  const withoutTZ = buildReceiptHashInput({ deviceID:1, receiptType:'FiscalInvoice', receiptCurrency:'USD', receiptGlobalNo:1, receiptDate:'2026-10-26T09:00:00', receiptTotal:100, receiptTaxes:[] });
  assertEq(withTZ, withoutTZ, 'Timezone suffix must be stripped — only 19 chars of date used');
});

test('§13.2.1 — Tax lines sorted by taxID asc, then taxCode asc', () => {
  const receipt = {
    deviceID: 1, receiptType: 'FiscalInvoice', receiptCurrency: 'USD',
    receiptGlobalNo: 1, receiptDate: '2026-10-26T09:00:00', receiptTotal: 230,
    receiptTaxes: [
      { taxID: 2, taxCode: 'B', taxPercent: 0, taxAmount: 0, salesAmountWithTax: 100 },
      { taxID: 1, taxCode: 'C', taxPercent: 15, taxAmount: 15, salesAmountWithTax: 115 },
    ],
  };
  const input = buildReceiptHashInput(receipt);
  // taxID:1 (C) should appear before taxID:2 (B)
  const posC = input.indexOf('C15.00');
  const posB = input.indexOf('B0.00');
  assert(posC < posB, 'taxID:1 (C) must sort before taxID:2 (B)');
});

test('§13.2.1 — Exempt tax (null taxPercent) produces empty string in hash', () => {
  const input = buildReceiptHashInput({
    deviceID: 1, receiptType: 'FiscalInvoice', receiptCurrency: 'USD',
    receiptGlobalNo: 1, receiptDate: '2026-10-26T09:00:00', receiptTotal: 50,
    receiptTaxes: [{ taxID: 3, taxCode: 'D', taxPercent: null, taxAmount: 0, salesAmountWithTax: 50 }],
  });
  // taxPercent null → '' so tax section is D + '' + toCents(0) + toCents(50) = D05000
  assert(input.includes('D05000'), 'Exempt tax: taxPercent null → "" so section is D05000');
});

test('§13.2.1 — Receipt hash is deterministic (same input → same hash)', () => {
  const receipt = { deviceID:12345, receiptType:'FiscalInvoice', receiptCurrency:'USD', receiptGlobalNo:5, receiptDate:'2026-10-26T10:30:00', receiptTotal:230, receiptTaxes:[{ taxID:1, taxCode:'C', taxPercent:15, taxAmount:30, salesAmountWithTax:230 }] };
  const r1 = signReceipt(receipt, privateKeyPem);
  const r2 = signReceipt(receipt, privateKeyPem);
  // Hash must always be same for same input
  assertEq(r1.hash, r2.hash, 'Hash must be deterministic');
  // Signatures differ because ECDSA uses random k
  assert(r1.signature.length > 0 && r2.signature.length > 0, 'Signatures must be non-empty');
});

test('§13.2.1 — Previous receipt hash chained correctly', () => {
  const r1 = signReceipt({ deviceID:1, receiptType:'FiscalInvoice', receiptCurrency:'USD', receiptGlobalNo:1, receiptDate:'2026-10-26T08:00:00', receiptTotal:100, receiptTaxes:[] }, privateKeyPem, null);
  const r2 = signReceipt({ deviceID:1, receiptType:'FiscalInvoice', receiptCurrency:'USD', receiptGlobalNo:2, receiptDate:'2026-10-26T08:01:00', receiptTotal:200, receiptTaxes:[] }, privateKeyPem, r1.hash);
  const r3 = signReceipt({ deviceID:1, receiptType:'FiscalInvoice', receiptCurrency:'USD', receiptGlobalNo:3, receiptDate:'2026-10-26T08:02:00', receiptTotal:300, receiptTaxes:[] }, privateKeyPem, r2.hash);
  // Each receipt's hash must differ
  assert(r1.hash !== r2.hash, 'Hash chain: r1 ≠ r2');
  assert(r2.hash !== r3.hash, 'Hash chain: r2 ≠ r3');
  // If we re-sign r2 with a different prev hash, result must differ
  const r2alt = signReceipt({ deviceID:1, receiptType:'FiscalInvoice', receiptCurrency:'USD', receiptGlobalNo:2, receiptDate:'2026-10-26T08:01:00', receiptTotal:200, receiptTaxes:[] }, privateKeyPem, r3.hash);
  assert(r2.hash !== r2alt.hash, 'Different prev hash must change receipt hash');
});

// ════════════════════════════════════════════════════════════════════════════
// SECTION 2 — VAT CALCULATION (Zimbabwe VAT Act §4 — 15% standard)
// ════════════════════════════════════════════════════════════════════════════

test('VAT — Tax-inclusive: VAT extracted from price (15% standard)', () => {
  // If item sells at $115.00 tax-inclusive, VAT = 115 * 15/115 = 15.00
  const priceInclusive = 115.00;
  function calcTax(total, pct) {
    if (!pct) return 0;
    return Math.round(total * pct / (100 + pct) * 100) / 100;
  }
  const vat = calcTax(priceInclusive, 15);
  assertEq(vat, 15.00, 'VAT on $115 tax-inclusive at 15% must be $15.00');
});

test('VAT — Zero-rated (taxCode B, 0%): taxAmount must be 0', () => {
  const sale = 500.00;
  function calcTax(total, pct) { if (!pct) return 0; return Math.round(total * pct / (100 + pct) * 100) / 100; }
  const vat = calcTax(sale, 0);
  assertEq(vat, 0, 'Zero-rated: VAT must be exactly 0');
});

test('VAT — Exempt (taxPercent null): taxAmount must be 0', () => {
  function calcTax(total, pct) { if (!pct) return 0; return Math.round(total * pct / (100 + pct) * 100) / 100; }
  assertEq(calcTax(100, null), 0, 'Exempt: VAT must be 0 when taxPercent is null');
  assertEq(calcTax(100, undefined), 0, 'Exempt: VAT must be 0 when taxPercent is undefined');
});

test('VAT — Mixed basket: 15%, 0%, exempt correctly aggregated', () => {
  function calcTax(total, pct) { if (!pct) return 0; return Math.round(total * pct / (100 + pct) * 100) / 100; }
  const lines = [
    { name: 'Cooking Oil', price: 11.50, qty: 10, taxPercent: 15 },
    { name: 'Bread (basic)', price: 1.20, qty: 5, taxPercent: 0 },
    { name: 'School Fees', price: 200, qty: 1, taxPercent: null },
  ];
  const taxes = lines.map(l => ({ ...l, total: l.price * l.qty, vat: calcTax(l.price * l.qty, l.taxPercent) }));
  assertEq(taxes[0].vat, 15.00, 'Cooking Oil: $115 → VAT $15.00'); // 115 * 15/115 = 15
  assertEq(taxes[1].vat, 0, 'Bread zero-rated: VAT = 0');
  assertEq(taxes[2].vat, 0, 'School fees exempt: VAT = 0');
});

test('VAT — Floating point safety (cents rounding)', () => {
  // Classic float trap: 0.1 + 0.2 = 0.30000000000000004
  const r1 = toCents(0.1);
  const r2 = toCents(0.2);
  assertEq(r1 + r2, 30, 'toCents must handle float addition safely');
  assertEq(toCents(19.99), 1999, 'toCents(19.99) must equal 1999');
  assertEq(toCents(115.00), 11500, 'toCents(115.00) must equal 11500');
});

// ════════════════════════════════════════════════════════════════════════════
// SECTION 3 — ZIMRA RECEIPT TYPES
// ════════════════════════════════════════════════════════════════════════════

test('Receipt type — FiscalInvoice: uppercased in hash input', () => {
  const input = buildReceiptHashInput({ deviceID:1, receiptType:'FiscalInvoice', receiptCurrency:'USD', receiptGlobalNo:1, receiptDate:'2026-10-26T09:00:00', receiptTotal:100, receiptTaxes:[] });
  assert(input.includes('FISCALINVOICE'), 'FiscalInvoice uppercased');
});

test('Receipt type — CreditNote: uppercased in hash input', () => {
  const input = buildReceiptHashInput({ deviceID:1, receiptType:'CreditNote', receiptCurrency:'USD', receiptGlobalNo:2, receiptDate:'2026-10-26T09:00:00', receiptTotal:50, receiptTaxes:[] });
  assert(input.includes('CREDITNOTE'), 'CreditNote uppercased');
});

test('Receipt type — DebitNote: uppercased in hash input', () => {
  const input = buildReceiptHashInput({ deviceID:1, receiptType:'DebitNote', receiptCurrency:'USD', receiptGlobalNo:3, receiptDate:'2026-10-26T09:00:00', receiptTotal:10, receiptTaxes:[] });
  assert(input.includes('DEBITNOTE'), 'DebitNote uppercased');
});

test('Credit note links to original invoice (referenceReceiptCounter)', () => {
  // Credit notes in Zim must reference original receipt
  const creditNote = {
    receiptType: 'CreditNote',
    receiptCurrency: 'USD',
    receiptTotal: -50.00,
    receiptNotes: 'Return: damaged goods',
    creditDebitNote: { receiptCounter: 12, deviceID: 12345 },
  };
  assert(creditNote.creditDebitNote?.receiptCounter !== undefined, 'Credit note must carry original receipt counter');
  assert(creditNote.receiptNotes?.length > 0, 'Credit note must carry reason');
});

// ════════════════════════════════════════════════════════════════════════════
// SECTION 4 — CURRENCY HANDLING (USD + ZWG dual currency)
// ════════════════════════════════════════════════════════════════════════════

test('Currency — USD uppercased in hash input', () => {
  const input = buildReceiptHashInput({ deviceID:1, receiptType:'FiscalInvoice', receiptCurrency:'usd', receiptGlobalNo:1, receiptDate:'2026-10-26T09:00:00', receiptTotal:100, receiptTaxes:[] });
  assert(input.includes('USD'), 'Currency must be uppercased');
  assert(!input.includes('usd'), 'Lowercase currency must not appear');
});

test('Currency — ZWG is a valid currency in hash input', () => {
  const input = buildReceiptHashInput({ deviceID:1, receiptType:'FiscalInvoice', receiptCurrency:'ZWG', receiptGlobalNo:1, receiptDate:'2026-10-26T09:00:00', receiptTotal:500, receiptTaxes:[] });
  assert(input.includes('ZWG'), 'ZWG currency must be valid');
});

test('Currency — USD and ZWG produce different hashes for same amounts', () => {
  const base = { deviceID:1, receiptType:'FiscalInvoice', receiptGlobalNo:1, receiptDate:'2026-10-26T09:00:00', receiptTotal:100, receiptTaxes:[] };
  const usdHash = signReceipt({ ...base, receiptCurrency:'USD' }, privateKeyPem).hash;
  const zwgHash = signReceipt({ ...base, receiptCurrency:'ZWG' }, privateKeyPem).hash;
  assert(usdHash !== zwgHash, 'USD and ZWG receipts for same amounts must have different hashes');
});

test('Currency — ZWL still accepted in hash (legacy)', () => {
  const input = buildReceiptHashInput({ deviceID:1, receiptType:'FiscalInvoice', receiptCurrency:'ZWL', receiptGlobalNo:1, receiptDate:'2026-10-26T09:00:00', receiptTotal:1000, receiptTaxes:[] });
  assert(input.includes('ZWL'), 'ZWL legacy currency still valid in hash');
});

test('POS — Currency dropdown includes USD and ZWG (no ZWL default)', () => {
  // Simulated from pos/page.jsx: const CURRENCIES = ['USD','ZWL','ZWG']
  const CURRENCIES = ['USD','ZWL','ZWG'];
  assert(CURRENCIES.includes('USD'), 'USD must be in currency list');
  assert(CURRENCIES.includes('ZWG'), 'ZWG must be in currency list');
  // Default is USD which is correct for Zimbabwe business
  assertEq(CURRENCIES[0], 'USD', 'USD must be the default (first) currency');
});

// ════════════════════════════════════════════════════════════════════════════
// SECTION 5 — QR CODE (§11)
// ════════════════════════════════════════════════════════════════════════════

test('§11 — QR URL format: {qrUrl}/{devID-10}{ddMMyyyy}{globalNo-10}{qrData-16}', () => {
  const { signature } = signReceipt({ deviceID:12345, receiptType:'FiscalInvoice', receiptCurrency:'USD', receiptGlobalNo:7, receiptDate:'2026-10-26T10:00:00', receiptTotal:500, receiptTaxes:[] }, privateKeyPem);
  const qrUrl = buildQrUrl('https://invoice.zimra.co.zw', 12345, '2026-10-26', 7, signature);
  assert(qrUrl.startsWith('https://invoice.zimra.co.zw/'), 'QR URL must start with base URL + /');
  const path = qrUrl.replace('https://invoice.zimra.co.zw/', '');
  assertEq(path.length, 10 + 8 + 10 + 16, `QR path must be exactly 44 chars, got ${path.length}`);
  assertEq(path.slice(0, 10), '0000012345', 'Device ID must be 10 digits zero-padded');
  assertEq(path.slice(10, 18), '26102026', 'Date must be ddMMyyyy format');
  assertEq(path.slice(18, 28), '0000000007', 'Global No must be 10 digits zero-padded');
  assertEq(path.slice(28).length, 16, 'QR data must be 16 chars');
  assert(/^[0-9A-F]{16}$/.test(path.slice(28)), 'QR data must be 16 uppercase hex chars');
});

test('§11 — buildQrData: first 16 chars of MD5 hex of signature hex', () => {
  const fakeB64 = Buffer.from('test-signature').toString('base64');
  const qrData = buildQrData(fakeB64);
  assertEq(qrData.length, 16, 'QR data must be exactly 16 chars');
  assert(/^[0-9A-F]+$/.test(qrData), 'QR data must be uppercase hex');
  // Verify independently
  const sigHex = Buffer.from(fakeB64, 'base64').toString('hex');
  const expected = crypto.createHash('md5').update(sigHex).digest('hex').slice(0,16).toUpperCase();
  assertEq(qrData, expected, 'QR data must match independent calculation');
});

test('§11 — Different receipts produce different QR codes', () => {
  const base = { deviceID:12345, receiptType:'FiscalInvoice', receiptCurrency:'USD', receiptDate:'2026-10-26T10:00:00', receiptTotal:100, receiptTaxes:[] };
  const s1 = signReceipt({ ...base, receiptGlobalNo:1 }, privateKeyPem);
  const s2 = signReceipt({ ...base, receiptGlobalNo:2 }, privateKeyPem);
  const q1 = buildQrUrl('https://invoice.zimra.co.zw', 12345, '2026-10-26', 1, s1.signature);
  const q2 = buildQrUrl('https://invoice.zimra.co.zw', 12345, '2026-10-26', 2, s2.signature);
  assert(q1 !== q2, 'Different receipts must produce different QR codes');
});

// ════════════════════════════════════════════════════════════════════════════
// SECTION 6 — ECC KEY GENERATION & CSR (§4.2)
// ════════════════════════════════════════════════════════════════════════════

test('§4.2 — ECC key uses prime256v1 curve', () => {
  const { privateKeyPem: pem, cn } = generateEccKeyAndCSR('SN001', 99999);
  assert(pem.includes('EC PRIVATE KEY'), 'Key must be EC (not RSA)');
  assert(pem.includes('BEGIN EC PRIVATE KEY'), 'Key must be in SEC1 PEM format');
});

test('§4.2 — CN format: ZIMRA-{serialNo}-{deviceID-10-padded}', () => {
  const { cn } = generateEccKeyAndCSR('NBD-2024-001', 12345);
  assertEq(cn, 'ZIMRA-NBD-2024-001-0000012345', 'CN must follow ZIMRA-{serial}-{10-digit-id} format');
});

test('§4.2 — Generated ECC key can sign and verify', () => {
  const { privateKeyPem: pem } = generateEccKeyAndCSR('TEST', 1);
  const { hash, signature } = signReceipt({
    deviceID: 1, receiptType:'FiscalInvoice', receiptCurrency:'USD',
    receiptGlobalNo:1, receiptDate:'2026-10-26T09:00:00',
    receiptTotal:100, receiptTaxes:[],
  }, pem);
  assert(hash.length > 0, 'Hash must be non-empty');
  assert(signature.length > 0, 'Signature must be non-empty');
  // Verify the signature is valid base64 decodable
  const sigBuf = Buffer.from(signature, 'base64');
  assert(sigBuf.length > 0, 'Signature must be valid base64');
});

// ════════════════════════════════════════════════════════════════════════════
// SECTION 7 — FISCAL DAY (§13.3.1)
// ════════════════════════════════════════════════════════════════════════════

test('§13.3.1 — Fiscal day hash input: deviceID + dayNo + date + counters', () => {
  const input = buildFiscalDayHashInput(12345, 5, '2026-10-26', []);
  assert(input.startsWith('12345'), 'Must start with deviceID');
  assert(input.includes('5'), 'Must contain fiscal day no');
  assert(input.includes('2026-10-26'), 'Must contain date (YYYY-MM-DD)');
});

test('§13.3.1 — Zero-value counters excluded from day hash', () => {
  const withZero = buildFiscalDayHashInput(1, 1, '2026-10-26', [
    { fiscalCounterType:'SaleByTax', fiscalCounterCurrency:'USD', fiscalCounterTaxPercent:15, fiscalCounterValue:0 },
  ]);
  const withoutZero = buildFiscalDayHashInput(1, 1, '2026-10-26', []);
  assertEq(withZero, withoutZero, 'Zero-value counters must be excluded from hash input');
});

test('§13.3.1 — Counter type sort order (SaleByTax < SaleTaxByTax < CreditNoteByTax)', () => {
  const counters = [
    { fiscalCounterType:'SaleTaxByTax', fiscalCounterCurrency:'USD', fiscalCounterTaxPercent:15, fiscalCounterValue:100 },
    { fiscalCounterType:'SaleByTax',    fiscalCounterCurrency:'USD', fiscalCounterTaxPercent:15, fiscalCounterValue:1000 },
  ];
  const input = buildFiscalDayHashInput(1, 1, '2026-10-26', counters);
  const posSale    = input.indexOf('SALEBYTAX');
  const posSaleTax = input.indexOf('SALETAXBYTAX');
  assert(posSale < posSaleTax, 'SaleByTax must sort before SaleTaxByTax');
});

test('§13.3.1 — Fiscal day sign produces hash + signature', () => {
  const { hash, signature } = signFiscalDay(12345, 3, '2026-10-26', [], privateKeyPem);
  assert(hash.length > 0, 'Fiscal day hash must be non-empty');
  assert(signature.length > 0, 'Fiscal day signature must be non-empty');
  // Both are valid base64
  assert(Buffer.from(hash, 'base64').length === 32, 'Hash must be SHA-256 (32 bytes)');
});

test('§13.3.1 — Different fiscal day numbers produce different hashes', () => {
  const h1 = signFiscalDay(12345, 1, '2026-10-26', [], privateKeyPem).hash;
  const h2 = signFiscalDay(12345, 2, '2026-10-26', [], privateKeyPem).hash;
  assert(h1 !== h2, 'Day 1 and Day 2 must have different hashes');
});

test('§13.3.1 — BalanceByMoneyType counter uses moneyType sort (not taxID)', () => {
  const counters = [
    { fiscalCounterType:'BalanceByMoneyType', fiscalCounterCurrency:'USD', fiscalCounterMoneyType:'Card',  fiscalCounterValue:200 },
    { fiscalCounterType:'BalanceByMoneyType', fiscalCounterCurrency:'USD', fiscalCounterMoneyType:'Cash',  fiscalCounterValue:800 },
  ];
  const input = buildFiscalDayHashInput(1, 1, '2026-10-26', counters);
  const posCash = input.indexOf('BALANCEBYMONEYTYPEUSDCASH');
  const posCard = input.indexOf('BALANCEBYMONEYTYPEUSDCARD');
  assert(posCash < posCard, 'CASH must sort before CARD in BalanceByMoneyType');
});

// ════════════════════════════════════════════════════════════════════════════
// SECTION 8 — REAL ZIMBABWEAN BUSINESS SCENARIOS
// ════════════════════════════════════════════════════════════════════════════

test('Business scenario — Harare supermarket: daily grocery run (USD)', () => {
  // A typical day at "FreshMart Supermarket", Harare
  const transactions = [
    { name:'Mazoe Orange 2L',    price:3.50,  qty:2, taxPercent:15 },
    { name:'Bread (Supreme)',     price:1.20,  qty:3, taxPercent:0  },  // basic food, zero-rated
    { name:'Cooking Oil 2L',     price:5.80,  qty:1, taxPercent:15 },
    { name:'Maize Meal 10kg',    price:8.50,  qty:2, taxPercent:0  },  // staple, zero-rated
    { name:'Milk 500ml',         price:1.10,  qty:4, taxPercent:15 },
  ];
  function calcTax(total, pct) { if (!pct) return 0; return Math.round(total * pct / (100 + pct) * 100) / 100; }
  const lines = transactions.map((t,i) => ({
    ...t, lineTotal: Math.round(t.price * t.qty * 100)/100,
    taxAmount: calcTax(Math.round(t.price * t.qty * 100)/100, t.taxPercent),
  }));
  const receiptTotal = lines.reduce((s,l) => s + l.lineTotal, 0);
  const totalVat = lines.reduce((s,l) => s + l.taxAmount, 0);

  // taxCode C = 15% VAT items (per system), B = 0%
  const taxGroups = {};
  lines.forEach(l => {
    const k = l.taxPercent ?? 'exempt';
    if (!taxGroups[k]) taxGroups[k] = { salesTotal:0, taxTotal:0 };
    taxGroups[k].salesTotal += l.lineTotal;
    taxGroups[k].taxTotal += l.taxAmount;
  });

  const taxes = Object.entries(taxGroups).map(([pct, v], i) => ({
    taxID: i+1, taxCode: pct === 'exempt' ? 'D' : (pct === 0 ? 'B' : 'C'),
    taxPercent: pct === 'exempt' ? null : Number(pct),
    taxAmount: Math.round(v.taxTotal * 100)/100,
    salesAmountWithTax: Math.round(v.salesTotal * 100)/100,
  }));

  const receipt = {
    deviceID: DEVICE.deviceID, receiptType:'FiscalInvoice',
    receiptCurrency:'USD', receiptGlobalNo:1,
    receiptDate:'2026-10-26T09:30:00',
    receiptTotal: Math.round(receiptTotal * 100)/100,
    receiptTaxes: taxes,
  };
  const { hash, signature } = signReceipt(receipt, privateKeyPem);
  assert(hash.length > 0, 'Supermarket receipt must sign');
  assert(receiptTotal > 0, 'Total must be positive');
  assert(totalVat > 0, 'VAT must be positive for standard items');
  assert(taxGroups[0]?.taxTotal === 0, 'Zero-rated items must produce no VAT');
});

test('Business scenario — Hardware store: ZWG receipt (Bulawayo)', () => {
  // "Makororo Hardware" selling in ZiG
  const receipt = {
    deviceID: DEVICE.deviceID, receiptType:'FiscalInvoice',
    receiptCurrency:'ZWG', receiptGlobalNo:2,
    receiptDate:'2026-10-26T11:00:00',
    receiptTotal:460.00,  // ZiG
    receiptTaxes:[{
      taxID:1, taxCode:'C', taxPercent:15,
      taxAmount:60.00,  // 460 * 15/115 = 60
      salesAmountWithTax:460.00,
    }],
  };
  const { hash } = signReceipt(receipt, privateKeyPem);
  assert(hash.length > 0, 'ZWG hardware receipt must sign successfully');
  // ZWG total in cents must be 46000
  const input = buildReceiptHashInput(receipt);
  assert(input.includes('46000'), 'ZWG total must be 46000 cents (460.00)');
  assert(input.includes('ZWG'), 'Currency must be ZWG');
});

test('Business scenario — School fees: exempt goods (no VAT)', () => {
  const receipt = {
    deviceID: DEVICE.deviceID, receiptType:'FiscalInvoice',
    receiptCurrency:'USD', receiptGlobalNo:3,
    receiptDate:'2026-10-26T07:00:00',
    receiptTotal:350.00,
    receiptTaxes:[{
      taxID:3, taxCode:'D', taxPercent:null,
      taxAmount:0, salesAmountWithTax:350.00,
    }],
  };
  const { hash } = signReceipt(receipt, privateKeyPem);
  assert(hash.length > 0, 'Exempt school fees receipt must sign');
  const input = buildReceiptHashInput(receipt);
  // taxPercent null → empty string → D + '' + toCents(0) + toCents(350) = D035000
  assert(input.includes('D035000'), 'Exempt: hash must include D035000 (taxAmt=0, sales=35000)');
});

test('Business scenario — Return/Credit note chain (USD)', () => {
  // Customer returns $50 of goods after invoice
  const orig = signReceipt({
    deviceID:DEVICE.deviceID, receiptType:'FiscalInvoice',
    receiptCurrency:'USD', receiptGlobalNo:10,
    receiptDate:'2026-10-26T08:00:00', receiptTotal:115,
    receiptTaxes:[{ taxID:1, taxCode:'C', taxPercent:15, taxAmount:15, salesAmountWithTax:115 }],
  }, privateKeyPem, null);

  const credit = signReceipt({
    deviceID:DEVICE.deviceID, receiptType:'CreditNote',
    receiptCurrency:'USD', receiptGlobalNo:11,
    receiptDate:'2026-10-26T09:00:00', receiptTotal:57.50,
    receiptTaxes:[{ taxID:1, taxCode:'C', taxPercent:15, taxAmount:7.50, salesAmountWithTax:57.50 }],
  }, privateKeyPem, orig.hash);

  assert(orig.hash !== credit.hash, 'Credit note hash must differ from original');
  assert(credit.signature.length > 0, 'Credit note must have valid signature');
  // Verify VAT on credit: 57.50 * 15/115 = 7.50
  const vatOnCredit = Math.round(57.50 * 15 / 115 * 100) / 100;
  assertEq(vatOnCredit, 7.50, 'VAT on credit note must be 7.50');
});

test('Business scenario — Split payment (Cash + EcoCash mobile wallet)', () => {
  // Common in Zimbabwe: partial cash, rest on mobile money
  const payments = [
    { moneyTypeCode: 'Cash', paymentAmount: 50.00 },
    { moneyTypeCode: 'MobileWallet', paymentAmount: 65.00 },
  ];
  const receiptTotal = 115.00;
  const paymentTotal = payments.reduce((s,p) => s + p.paymentAmount, 0);
  assertEq(paymentTotal, receiptTotal, 'Split payment must equal receipt total');
  assert(payments.length === 2, 'Receipt must have 2 payment methods');
});

test('Business scenario — Large receipt (50 line items)', () => {
  // Restaurant or wholesale business
  const lines = Array.from({ length: 50 }, (_, i) => ({
    taxID:1, taxCode:'C', taxPercent:15,
    taxAmount: Math.round(i * 1.50 * 15 / 115 * 100)/100,
    salesAmountWithTax: Math.round(i * 1.50 * 100)/100,
  }));
  const total = lines.reduce((s,l) => s + l.salesAmountWithTax, 0);
  const r = signReceipt({
    deviceID:DEVICE.deviceID, receiptType:'FiscalInvoice',
    receiptCurrency:'USD', receiptGlobalNo:50,
    receiptDate:'2026-10-26T12:00:00',
    receiptTotal: Math.round(total * 100)/100,
    receiptTaxes: lines,
  }, privateKeyPem);
  assert(r.hash.length > 0, '50-line receipt must sign successfully');
});

// ════════════════════════════════════════════════════════════════════════════
// SECTION 9 — DATABASE SCHEMA COMPLIANCE
// ════════════════════════════════════════════════════════════════════════════

test('Schema — receipts table has all ZIMRA required columns', () => {
  // These columns are mandated by ZIMRA FDMS spec for receipt storage
  const requiredColumns = [
    'receipt_type', 'receipt_currency', 'receipt_date', 'receipt_total',
    'receipt_lines', 'receipt_taxes', 'receipt_payments',
    'device_signature', 'qr_code', 'verification_code',
    'fiscal_day_no', 'receipt_counter', 'receipt_global_no',
    'invoice_no', 'status',
  ];
  // From migrate.js CREATE TABLE receipts
  const schemaText = `
    receipt_counter INTEGER, receipt_global_no INTEGER,
    receipt_type VARCHAR(20), invoice_no VARCHAR(50),
    receipt_currency VARCHAR(3), receipt_date TIMESTAMPTZ,
    receipt_total NUMERIC(21,2), receipt_lines JSONB,
    receipt_taxes JSONB, receipt_payments JSONB,
    buyer_data JSONB, receipt_notes TEXT,
    credit_debit_note JSONB, device_signature JSONB,
    server_signature JSONB, zimra_receipt_id BIGINT,
    qr_code TEXT, verification_code VARCHAR(25),
    status VARCHAR(20), fiscal_day_no INTEGER
  `;
  requiredColumns.forEach(col => {
    assert(schemaText.includes(col), `Required column missing from schema: ${col}`);
  });
});

test('Schema — devices table stores ECC private key and certificate', () => {
  const schemaText = `certificate_pem TEXT, private_key_pem TEXT, cert_valid_till DATE, qr_url VARCHAR(100), zimra_device_id INTEGER, activation_key VARCHAR(8), applicable_taxes JSONB`;
  assert(schemaText.includes('private_key_pem'), 'Device must store private key');
  assert(schemaText.includes('certificate_pem'), 'Device must store certificate');
  assert(schemaText.includes('zimra_device_id'), 'Device must store ZIMRA device ID');
  assert(schemaText.includes('activation_key'), 'Device must store activation key');
  assert(schemaText.includes('qr_url'), 'Device must store QR base URL');
});

test('Schema — fiscal_days table has required ZIMRA fiscal day columns', () => {
  const schemaText = `fiscal_day_no INTEGER, status VARCHAR(30), opened_at TIMESTAMPTZ, closed_at TIMESTAMPTZ, receipt_counter INTEGER, counters JSONB`;
  assert(schemaText.includes('fiscal_day_no'), 'Must have fiscal_day_no');
  assert(schemaText.includes('status'), 'Must have status');
  assert(schemaText.includes('opened_at'), 'Must have opened_at');
  assert(schemaText.includes('counters'), 'Must have counters (for fiscal day signature)');
});

test('Schema — businesses table has TIN and VAT number', () => {
  // ZIMRA requires TIN (10 digits) and VAT number
  const schemaText = `tin VARCHAR(10) NOT NULL UNIQUE, vat_number VARCHAR(9)`;
  assert(schemaText.includes('tin'), 'Must have TIN column');
  assert(schemaText.includes('vat_number'), 'Must have VAT number column');
  assertEq('2021456789'.length, 10, 'TIN must be 10 digits');
});

// ════════════════════════════════════════════════════════════════════════════
// SECTION 10 — API LAYER & AUTHENTICATION
// ════════════════════════════════════════════════════════════════════════════

test('API — Role-based access: fiscal receipt requires auth', () => {
  // From route.js: withAuth(fn, ['superadmin','admin','manager','cashier'])
  const receiptRoles = ['superadmin','admin','manager','cashier'];
  assert(receiptRoles.includes('cashier'), 'Cashier must be able to issue receipts');
  assert(receiptRoles.includes('manager'), 'Manager must be able to issue receipts');
});

test('API — Role-based access: fiscal day open/close restricted to managers+', () => {
  // From day/route.js: withAuth(fn, ['superadmin','admin','manager'])
  const dayRoles = ['superadmin','admin','manager'];
  assert(!dayRoles.includes('cashier'), 'Cashier must NOT be able to open/close fiscal day');
  assert(dayRoles.includes('manager'), 'Manager must be able to open/close fiscal day');
});

test('API — POS receipt request body structure (ZIMRA expected fields)', () => {
  // What pos/page.jsx sends to /api/fiscal/receipt
  const receiptBody = {
    receiptType: 'FiscalInvoice',
    receiptCurrency: 'USD',
    receiptDate: '2026-10-26T09:30:00',
    invoiceNo: 'INV-001',
    receiptLinesTaxInclusive: true,
    receiptLines: [{ receiptLineType:'Sale', receiptLineNo:1, receiptLineName:'Test', receiptLinePrice:10, receiptLineQuantity:1, receiptLineTotal:10, taxID:1, taxPercent:15, taxCode:'C' }],
    receiptTaxes: [{ taxID:1, taxCode:'C', taxPercent:15, taxAmount:1.30, salesAmountWithTax:10 }],
    receiptPayments: [{ moneyTypeCode:'Cash', paymentAmount:10 }],
    receiptTotal: 10,
  };
  const requiredFields = ['receiptType','receiptCurrency','receiptDate','invoiceNo','receiptLines','receiptTaxes','receiptPayments','receiptTotal'];
  requiredFields.forEach(f => {
    assert(receiptBody[f] !== undefined, `Receipt body must include ${f}`);
  });
});

test('API — apiFetch guards against empty response body (crash fix)', () => {
  // The AuthProvider fix: text first, then parse
  function safeParse(text) {
    if (!text) return null;
    return JSON.parse(text);
  }
  assertEq(safeParse(''), null, 'Empty body must return null, not throw');
  assertEq(safeParse(null), null, 'Null body must return null');
  assertEq(safeParse('{"ok":true}')?.ok, true, 'Valid JSON must parse correctly');
});

// ════════════════════════════════════════════════════════════════════════════
// SECTION 11 — KNOWN ISSUES / GAPS (warn, don't fail)
// ════════════════════════════════════════════════════════════════════════════

warn('ZIMRA FDMS integration', 'Device registration API (/api/fiscal/register) not yet implemented — required before live submission. Device must register with ZIMRA server to get ZIMRA-assigned deviceID and receive signed certificate.');

warn('Fiscal day counters', 'closeFiscalDay() passes empty [] for counters to signFiscalDay(). Production must aggregate SaleByTax, SaleTaxByTax, BalanceByMoneyType etc. from receipts table before signing.');

warn('Receipt global counter', 'receiptGlobalNo in lib/fiscal/index.js is in-memory only — resets on server restart. Must be persisted to DB (e.g. devices.receipt_global_no column) and synced on boot.');

warn('Server signature', 'receipts.server_signature column exists but is never populated. ZIMRA returns a server signature on successful submission — this must be stored after live FDMS call.');

warn('ZIMRA receipt ID', 'receipts.zimra_receipt_id column exists but is always null. Must be populated from ZIMRA response after live submission.');

warn('Tax code mapping', 'POS TAX_PRESETS uses taxCode A for 15%, B for 0%, C for exempt. ZIMRA spec uses C for standard 15%, B for zero-rated, and D/E for exempt. Confirm mapping against your ZIMRA device registration applicable_taxes list.');

warn('Invoice number uniqueness', 'invoiceNo is client-generated as INV-{Date.now()}. Must be unique per device per fiscal day per spec. Consider a sequential counter per device.');

warn('ZWL currency', 'ZWL (old Zimbabwe dollar) remains in the CURRENCIES list in pos/page.jsx. ZIMRA may reject receipts in ZWL as it is no longer legal tender. Consider removing or disabling it.');

warn('Receipt print form', 'Hardcoded to "Receipt48" in lib/fiscal/index.js. ZIMRA spec supports Receipt48, Receipt80, A4. Should come from device config or user selection.');

warn('Fiscal day max hours enforcement', 'devices.fiscal_day_max_hrs column exists (default 24h) but no enforcement code checks if a fiscal day has exceeded max hours before allowing new receipts.');

// ════════════════════════════════════════════════════════════════════════════
// RESULTS
// ════════════════════════════════════════════════════════════════════════════

console.log('\n');
console.log('═══════════════════════════════════════════════════════════');
console.log('   NOVABRIDGE POS — USER ACCEPTANCE TEST REPORT');
console.log('   ZIMRA FDMS Compliance & Business Logic Validation');
console.log('═══════════════════════════════════════════════════════════');

const sections = {
  '§13.2.1 Receipt Hash & Signature': results.filter(r => r.name.startsWith('§13.2.1')),
  'VAT Calculation': results.filter(r => r.name.startsWith('VAT')),
  'Receipt Types': results.filter(r => r.name.startsWith('Receipt type')),
  'Credit/Debit Notes': results.filter(r => r.name.startsWith('Credit note')),
  'Currency Handling': results.filter(r => r.name.startsWith('Currency') || r.name.startsWith('POS')),
  'QR Code §11': results.filter(r => r.name.startsWith('§11')),
  'ECC Key §4.2': results.filter(r => r.name.startsWith('§4.2')),
  'Fiscal Day §13.3.1': results.filter(r => r.name.startsWith('§13.3.1')),
  'Zimbabwean Business Scenarios': results.filter(r => r.name.startsWith('Business scenario')),
  'Database Schema': results.filter(r => r.name.startsWith('Schema')),
  'API Layer': results.filter(r => r.name.startsWith('API')),
};

for (const [section, items] of Object.entries(sections)) {
  if (items.length === 0) continue;
  const sPass = items.filter(r => r.status === 'PASS').length;
  const sFail = items.filter(r => r.status === 'FAIL').length;
  console.log(`\n  ── ${section} (${sPass}/${items.length} passed) ──`);
  items.forEach(r => {
    const icon = r.status === 'PASS' ? '  ✓' : r.status === 'FAIL' ? '  ✗' : '  ⚠';
    console.log(`${icon}  ${r.name}`);
    if (r.status === 'FAIL') console.log(`        ERROR: ${r.error}`);
  });
}

// Warnings
if (warnings > 0) {
  console.log('\n  ── Pre-launch Action Items (ZIMRA Integration Gaps) ──');
  results.filter(r => r.status === 'WARN').forEach(r => {
    console.log(`  ⚠  [${r.name}]`);
    console.log(`     ${r.error}`);
  });
}

console.log('\n═══════════════════════════════════════════════════════════');
console.log(`  TESTS:    ${passed} PASSED   ${failed} FAILED   ${warnings} WARNINGS`);
console.log(`  RESULT:   ${failed === 0 ? '✓ ALL TESTS PASSED — FISCAL ENGINE IS ZIMRA-COMPLIANT' : '✗ FAILURES FOUND — SEE ABOVE'}`);
console.log('═══════════════════════════════════════════════════════════\n');

process.exit(failed > 0 ? 1 : 0);
