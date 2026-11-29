/**
 * External CRM REST API — Zoho, HubSpot, Zapier, custom integrations.
 * Auth: Authorization: Bearer tbk_live_…  OR  X-API-Key: tbk_live_…
 */
import { Router } from 'express';
import { requireCrmApiKey } from '../lib/crmApiKeyAuth.js';
import {
  fetchCrmUsers,
  fetchCrmUserById,
  fetchCrmDeposits,
  fetchCrmWithdrawals,
  fetchCrmKyc,
  fetchCrmTrades,
  resolveCrmUserRef,
  fetchCrmUserByEmail,
  fetchCrmUserByPhone,
  fetchCrmUserByReferCode,
  fetchCrmReferrals,
  fetchCrmReferralSummary,
} from '../lib/crmData.js';
import { query } from '../db/index.js';

const router = Router();

router.get('/health', requireCrmApiKey(), (req, res) => {
  res.json({
    ok: true,
    service: 'Aura Trade CRM API',
    version: '1',
    keyName: req.crmApiKey?.name || null,
    scopes: req.crmApiKey?.scopes || [],
  });
});

router.get('/users', requireCrmApiKey('users:read'), async (req, res) => {
  try {
    const { page, limit, status, search, updated_since: updatedSince } = req.query;
    const result = await fetchCrmUsers(query, {
      page,
      limit,
      status,
      search,
      updatedSince,
    });
    res.json(result);
  } catch (err) {
    console.error('[crm] GET /users', err);
    res.status(500).json({ error: 'Failed to fetch users' });
  }
});

router.get('/users/lookup', requireCrmApiKey('users:read'), async (req, res) => {
  try {
    const { email, phone, referCode, ref } = req.query;
    let user = null;
    if (email) user = await fetchCrmUserByEmail(query, email);
    else if (phone) user = await fetchCrmUserByPhone(query, phone);
    else if (referCode) user = await fetchCrmUserByReferCode(query, referCode);
    else if (ref) {
      const resolved = await resolveCrmUserRef(query, ref);
      user = resolved?.user || null;
    }
    if (!user) return res.status(404).json({ error: 'User not found' });
    const referral = await fetchCrmReferralSummary(query, user.id);
    res.json({ user, referral });
  } catch (err) {
    console.error('[crm] GET /users/lookup', err);
    res.status(500).json({ error: 'Failed to lookup user' });
  }
});

router.get('/users/:ref', requireCrmApiKey('users:read'), async (req, res) => {
  try {
    const resolved = await resolveCrmUserRef(query, req.params.ref);
    if (!resolved) return res.status(404).json({ error: 'User not found' });
    const referral = await fetchCrmReferralSummary(query, resolved.userId);
    res.json({ user: resolved.user, referral });
  } catch (err) {
    console.error('[crm] GET /users/:ref', err);
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

router.get('/users/:ref/referrals', requireCrmApiKey('users:read'), async (req, res) => {
  try {
    const resolved = await resolveCrmUserRef(query, req.params.ref);
    if (!resolved) return res.status(404).json({ error: 'User not found' });
    const result = await fetchCrmReferrals(query, resolved.userId, req.query);
    res.json({
      userId: resolved.userId,
      clientId: resolved.user.clientId,
      ownReferCode: resolved.user.ownReferCode,
      ...result,
    });
  } catch (err) {
    console.error('[crm] GET /users/:ref/referrals', err);
    res.status(500).json({ error: 'Failed to fetch referrals' });
  }
});

router.get('/users/:ref/deposits', requireCrmApiKey('deposits:read'), async (req, res) => {
  try {
    const resolved = await resolveCrmUserRef(query, req.params.ref);
    if (!resolved) return res.status(404).json({ error: 'User not found' });
    const result = await fetchCrmDeposits(query, resolved.userId, req.query);
    res.json({ userId: resolved.userId, clientId: resolved.user.clientId, ...result });
  } catch (err) {
    console.error('[crm] GET /users/:ref/deposits', err);
    res.status(500).json({ error: 'Failed to fetch deposits' });
  }
});

router.get('/users/:ref/withdrawals', requireCrmApiKey('withdrawals:read'), async (req, res) => {
  try {
    const resolved = await resolveCrmUserRef(query, req.params.ref);
    if (!resolved) return res.status(404).json({ error: 'User not found' });
    const result = await fetchCrmWithdrawals(query, resolved.userId, req.query);
    res.json({ userId: resolved.userId, clientId: resolved.user.clientId, ...result });
  } catch (err) {
    console.error('[crm] GET /users/:ref/withdrawals', err);
    res.status(500).json({ error: 'Failed to fetch withdrawals' });
  }
});

router.get('/users/:ref/kyc', requireCrmApiKey('kyc:read'), async (req, res) => {
  try {
    const resolved = await resolveCrmUserRef(query, req.params.ref);
    if (!resolved) return res.status(404).json({ error: 'User not found' });
    const kyc = await fetchCrmKyc(query, resolved.userId);
    res.json({ userId: resolved.userId, clientId: resolved.user.clientId, kyc });
  } catch (err) {
    console.error('[crm] GET /users/:ref/kyc', err);
    res.status(500).json({ error: 'Failed to fetch KYC' });
  }
});

router.get('/users/:ref/trades', requireCrmApiKey('trades:read'), async (req, res) => {
  try {
    const resolved = await resolveCrmUserRef(query, req.params.ref);
    if (!resolved) return res.status(404).json({ error: 'User not found' });
    const result = await fetchCrmTrades(query, resolved.userId, req.query);
    res.json({ userId: resolved.userId, clientId: resolved.user.clientId, ...result });
  } catch (err) {
    console.error('[crm] GET /users/:ref/trades', err);
    res.status(500).json({ error: 'Failed to fetch trades' });
  }
});

export default router;
