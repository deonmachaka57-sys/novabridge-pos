'use strict';
const jwt     = require('jsonwebtoken');
const bcrypt  = require('bcryptjs');
const { query } = require('../db');

const SECRET  = process.env.JWT_SECRET || 'dev-secret-change-in-production';
const EXPIRES = process.env.JWT_EXPIRES_IN || '8h';

function signToken(payload) {
  return jwt.sign(payload, SECRET, { expiresIn: EXPIRES });
}

function verifyToken(token) {
  return jwt.verify(token, SECRET);
}

async function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

async function comparePassword(password, hash) {
  return bcrypt.compare(password, hash);
}

/**
 * Extract and verify JWT from request headers.
 * Returns decoded payload or throws.
 */
function getAuth(request) {
  const header = request.headers.get('authorization') || '';
  const token  = header.replace('Bearer ', '').trim();
  if (!token) throw new Error('No token provided');
  return verifyToken(token);
}

/**
 * Middleware-style guard. Use in API routes:
 *   const user = await requireAuth(request, ['admin','manager']);
 */
async function requireAuth(request, roles = []) {
  const payload = getAuth(request);
  if (roles.length && !roles.includes(payload.role)) {
    throw new Error('Insufficient permissions');
  }
  return payload;
}

module.exports = { signToken, verifyToken, hashPassword, comparePassword, getAuth, requireAuth };
