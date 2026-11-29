/**
 * Admin-configured deposit methods: multiple UPI, bank accounts, and USDT.
 * Legacy single upi_id / bank_* keys are merged when JSON lists are empty.
 */

export function newDepositAccountId() {
  return `dp_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function parseJsonArray(raw) {
  if (!raw) return [];
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function parseJsonObject(raw) {
  if (!raw) return null;
  try {
    const v = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

function normalizeUpiRow(row, idx = 0) {
  const upiId = String(row?.upiId ?? row?.upi_id ?? '').trim();
  if (!upiId) return null;
  return {
    id: String(row?.id || `upi-${idx}`),
    label: String(row?.label || 'UPI').trim() || 'UPI',
    upiId,
    qrUrl: String(row?.qrUrl ?? row?.qr_url ?? '').trim(),
    enabled: row?.enabled !== false && row?.enabled !== '0',
  };
}

function normalizeBankRow(row, idx = 0) {
  const accountNumber = String(row?.accountNumber ?? row?.account_number ?? row?.bankAccountNumber ?? '').trim();
  const ifsc = String(row?.ifsc ?? row?.bankIfsc ?? row?.bank_ifsc ?? '').trim();
  if (!accountNumber && !ifsc) return null;
  return {
    id: String(row?.id || `bank-${idx}`),
    label: String(row?.label || 'Bank account').trim() || 'Bank account',
    accountName: String(row?.accountName ?? row?.account_name ?? row?.bankAccountName ?? '').trim(),
    accountNumber,
    ifsc,
    bankName: String(row?.bankName ?? row?.bank_name ?? '').trim(),
    branch: String(row?.branch ?? row?.bank_branch ?? '').trim(),
    enabled: row?.enabled !== false && row?.enabled !== '0',
  };
}

/** All UPI rows for admin editing (includes disabled). */
export function parseUpiAccountsAll(settings = {}) {
  const fromJson = parseJsonArray(settings.deposit_upi_accounts)
    .map((r, i) => normalizeUpiRow(r, i))
    .filter(Boolean);
  if (fromJson.length) return fromJson;
  const legacy = normalizeUpiRow({
    id: 'legacy-upi',
    label: 'UPI',
    upiId: settings.upi_id,
    qrUrl: settings.payment_qr_url,
    enabled: true,
  }, 0);
  return legacy ? [legacy] : [];
}

/** Enabled UPI accounts for user deposit UI. */
export function getEnabledUpiAccounts(settings = {}) {
  return parseUpiAccountsAll(settings).filter((a) => a.enabled);
}

/** All bank rows for admin editing. */
export function parseBankAccountsAll(settings = {}) {
  const fromJson = parseJsonArray(settings.deposit_bank_accounts)
    .map((r, i) => normalizeBankRow(r, i))
    .filter(Boolean);
  if (fromJson.length) return fromJson;
  const legacy = normalizeBankRow({
    id: 'legacy-bank',
    label: 'Bank account',
    accountName: settings.bank_account_name,
    accountNumber: settings.bank_account_number,
    ifsc: settings.bank_ifsc,
    bankName: settings.bank_name,
    branch: settings.bank_branch,
    enabled: true,
  }, 0);
  return legacy ? [legacy] : [];
}

export function getEnabledBankAccounts(settings = {}) {
  return parseBankAccountsAll(settings).filter((a) => a.enabled);
}

export function parseUsdtConfig(settings = {}) {
  const fromJson = parseJsonObject(settings.deposit_usdt_config);
  const rate = Number(fromJson?.exchangeRate ?? fromJson?.exchange_rate ?? 0);
  const cfg = {
    enabled: fromJson?.enabled === true || fromJson?.enabled === '1' || fromJson?.enabled === 1,
    walletAddress: String(fromJson?.walletAddress ?? fromJson?.wallet_address ?? '').trim(),
    network: String(fromJson?.network || 'TRC20').trim() || 'TRC20',
    exchangeRate: Number.isFinite(rate) && rate > 0 ? rate : 0,
    label: String(fromJson?.label || 'USDT').trim() || 'USDT',
  };
  if (!cfg.walletAddress) cfg.enabled = false;
  if (cfg.exchangeRate <= 0) cfg.enabled = false;
  return cfg;
}

export function isUsdtDepositEnabled(settings = {}) {
  const cfg = parseUsdtConfig(settings);
  return cfg.enabled && cfg.walletAddress && cfg.exchangeRate > 0;
}

export async function loadDepositPaymentSettings(queryFn) {
  const keys = [
    'upi_id', 'payment_qr_url',
    'bank_account_name', 'bank_account_number', 'bank_ifsc', 'bank_branch', 'bank_name',
    'deposit_upi_accounts', 'deposit_bank_accounts', 'deposit_usdt_config',
    'broker_qr_resolution_mode',
  ];
  const rows = await queryFn(
    `SELECT \`key\`, \`value\` FROM app_settings WHERE \`key\` IN (${keys.map(() => '?').join(',')})`,
    keys
  );
  const map = {};
  for (const row of rows || []) map[row.key] = row.value ?? '';
  return map;
}

export function getBrokerQrResolutionMode(settings = {}) {
  const mode = String(settings.broker_qr_resolution_mode || 'broker_preferred').trim().toLowerCase();
  return mode === 'admin_only' ? 'admin_only' : 'broker_preferred';
}

export function buildUserPaymentDetails(settings = {}) {
  const upiAccounts = getEnabledUpiAccounts(settings);
  const bankAccounts = getEnabledBankAccounts(settings);
  const usdt = parseUsdtConfig(settings);
  const firstUpi = upiAccounts[0];
  const firstBank = bankAccounts[0];
  return {
    upiAccounts,
    bankAccounts,
    usdt: isUsdtDepositEnabled(settings) ? usdt : { ...usdt, enabled: false },
    // Legacy flat fields (first account) for older clients
    upiId: firstUpi?.upiId || '',
    paymentQrUrl: firstUpi?.qrUrl || '',
    bankAccountName: firstBank?.accountName || '',
    bankAccountNumber: firstBank?.accountNumber || '',
    bankIfsc: firstBank?.ifsc || '',
    bankBranch: firstBank?.branch || '',
    bankName: firstBank?.bankName || '',
    paymentSource: 'admin',
    brokerQr: null,
    brokerQrResolutionMode: getBrokerQrResolutionMode(settings),
  };
}

function isAuthorizedBrokerQr(broker) {
  if (!broker) return false;
  if (String(broker.status || '') !== 'approved') return false;
  if (Number(broker.broker_qr_permission_enabled) !== 1) return false;
  // Admin per-broker override: always serve Admin default QR for this broker's users.
  if (Number(broker.broker_qr_force_admin) === 1) return false;
  if (Number(broker.broker_qr_enabled) !== 1) return false;
  const upiId = String(broker.broker_upi_id || '').trim();
  const qrUrl = String(broker.broker_qr_url || '').trim();
  return Boolean(upiId && qrUrl);
}

function brokerUpiAccountFromRow(broker) {
  const id = `broker-upi-${broker.id}`;
  const label = String(broker.broker_qr_label || '').trim() || `${broker.name || 'Broker'} UPI`;
  return {
    id,
    label,
    upiId: String(broker.broker_upi_id || '').trim(),
    qrUrl: String(broker.broker_qr_url || '').trim(),
    enabled: true,
    source: 'distributor',
    distributorId: Number(broker.id),
  };
}

/**
 * Resolve deposit payment methods for a user.
 * Authorized broker QR replaces admin UPI when linked + permitted; bank/USDT stay admin defaults.
 */
export async function resolveUserDepositPaymentDetails(userId, queryFn) {
  const settings = await loadDepositPaymentSettings(queryFn);
  const adminDetails = buildUserPaymentDetails(settings);
  const mode = getBrokerQrResolutionMode(settings);

  if (mode === 'admin_only' || !userId) {
    return { ...adminDetails, paymentSource: 'admin', brokerQr: null };
  }

  const users = await queryFn(
    `SELECT distributor_user_id AS distributorUserId, distributor_code AS distributorCode
     FROM users WHERE id = ? LIMIT 1`,
    [userId]
  ).catch(() => []);
  const link = users?.[0];
  if (!link) return adminDetails;

  let brokerRows = [];
  const distId = Number(link.distributorUserId);
  if (Number.isInteger(distId) && distId > 0) {
    brokerRows = await queryFn(
      `SELECT id, name, own_refer_code AS code, status,
              broker_qr_permission_enabled, broker_qr_force_admin, broker_qr_enabled,
              broker_upi_id, broker_qr_url, broker_qr_label
       FROM users
       WHERE id = ? AND role = 'distributor'
       LIMIT 1`,
      [distId]
    ).catch(() => []);
  } else if (link.distributorCode) {
    const code = String(link.distributorCode).trim().toUpperCase();
    if (code) {
      brokerRows = await queryFn(
        `SELECT id, name, own_refer_code AS code, status,
                broker_qr_permission_enabled, broker_qr_force_admin, broker_qr_enabled,
                broker_upi_id, broker_qr_url, broker_qr_label
         FROM users
         WHERE role = 'distributor' AND UPPER(own_refer_code) = ?
         LIMIT 1`,
        [code]
      ).catch(() => []);
    }
  }

  const broker = brokerRows?.[0];
  if (!isAuthorizedBrokerQr(broker)) {
    return adminDetails;
  }

  const brokerUpi = brokerUpiAccountFromRow(broker);
  return {
    ...adminDetails,
    upiAccounts: [brokerUpi],
    upiId: brokerUpi.upiId,
    paymentQrUrl: brokerUpi.qrUrl,
    paymentSource: 'distributor',
    brokerQr: {
      distributorId: Number(broker.id),
      name: broker.name || '',
      code: broker.code || '',
      label: brokerUpi.label,
    },
  };
}

export function resolveDepositPaymentTargetFromDetails(details, { paymentMethod, paymentAccountId } = {}) {
  const method = String(paymentMethod || 'upi').toLowerCase();
  if (method === 'usdt') {
    const usdt = details?.usdt;
    if (!usdt?.enabled || !usdt?.walletAddress || !(Number(usdt.exchangeRate) > 0)) {
      return { ok: false, error: 'USDT deposits are not available.' };
    }
    return {
      ok: true,
      paymentMethod: 'usdt',
      paymentAccountId: 'usdt',
      paymentAccountLabel: `${usdt.label} (${usdt.network})`,
      usdtConfig: usdt,
      paymentSource: details?.paymentSource || 'admin',
    };
  }
  if (method === 'bank') {
    const accounts = details?.bankAccounts || [];
    const acc = accounts.find((a) => a.id === paymentAccountId) || (accounts.length === 1 ? accounts[0] : null);
    if (!acc) {
      return { ok: false, error: 'Select a valid bank account.' };
    }
    return {
      ok: true,
      paymentMethod: 'bank',
      paymentAccountId: acc.id,
      paymentAccountLabel: acc.label,
      bankAccount: acc,
      paymentSource: details?.paymentSource || 'admin',
    };
  }
  const accounts = details?.upiAccounts || [];
  const acc = accounts.find((a) => a.id === paymentAccountId) || (accounts.length === 1 ? accounts[0] : null);
  if (!acc) {
    return { ok: false, error: 'Select a valid UPI account.' };
  }
  return {
    ok: true,
    paymentMethod: 'upi',
    paymentAccountId: acc.id,
    paymentAccountLabel: acc.label,
    upiAccount: acc,
    paymentSource: acc.source === 'distributor' ? 'distributor' : (details?.paymentSource || 'admin'),
  };
}

export function resolveDepositPaymentTarget(settings, { paymentMethod, paymentAccountId } = {}) {
  return resolveDepositPaymentTargetFromDetails(
    buildUserPaymentDetails(settings),
    { paymentMethod, paymentAccountId }
  );
}

/** Sync first enabled account to legacy keys for backward compatibility. */
export function legacyPaymentSettingsFromLists(upiAccounts, bankAccounts) {
  const upi = (upiAccounts || []).find((a) => a.enabled !== false && a.upiId) || upiAccounts?.[0];
  const bank = (bankAccounts || []).find((a) => a.enabled !== false && (a.accountNumber || a.ifsc)) || bankAccounts?.[0];
  return {
    upi_id: upi?.upiId || '',
    payment_qr_url: upi?.qrUrl || '',
    bank_account_name: bank?.accountName || '',
    bank_account_number: bank?.accountNumber || '',
    bank_ifsc: bank?.ifsc || '',
    bank_branch: bank?.branch || '',
    bank_name: bank?.bankName || '',
  };
}
