import { ok, err, withAuth } from '@/lib/api';
import { query }             from '@/lib/db';

// GET — list devices for business
export const GET = withAuth(async (request, ctx, user) => {
  try {
    const res = await query(`
      SELECT d.*, b.name AS branch_name,
        fd.status AS fiscal_day_status, fd.fiscal_day_no,
        fd.opened_at AS day_opened_at, fd.receipt_counter
      FROM devices d
      LEFT JOIN branches b  ON d.branch_id = b.id
      LEFT JOIN fiscal_days fd ON fd.device_id = d.id
        AND fd.id = (SELECT id FROM fiscal_days WHERE device_id = d.id ORDER BY fiscal_day_no DESC LIMIT 1)
      WHERE d.business_id = $1
      ORDER BY d.created_at DESC
    `, [user.businessId]);
    return ok(res.rows);
  } catch (e) {
    return err(e.message, 500);
  }
}, ['superadmin','admin','manager']);

// POST — register a new device
export const POST = withAuth(async (request, ctx, user) => {
  try {
    const { zimraDeviceId, activationKey, serialNo, modelName, modelVersion, branchId } =
      await request.json();

    if (!zimraDeviceId || !activationKey || !serialNo || !modelName || !modelVersion)
      return err('All device fields required');

    // Generate key pair for device (in production use HSM)
    const crypto = require('crypto');
    const { privateKey } = crypto.generateKeyPairSync('ec', {
      namedCurve: 'prime256v1',
      privateKeyEncoding: { type: 'sec1', format: 'pem' },
    });

    const cn  = `ZIMRA-${serialNo}-${String(zimraDeviceId).padStart(10, '0')}`;
    const res = await query(`
      INSERT INTO devices
        (business_id, branch_id, zimra_device_id, activation_key, serial_no,
         model_name, model_version, private_key_pem)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
      RETURNING id, zimra_device_id, serial_no, model_name, created_at
    `, [user.businessId, branchId||null, zimraDeviceId, activationKey,
        serialNo, modelName, modelVersion, privateKey]);

    return ok({
      device:   res.rows[0],
      csrNote:  `Generate CSR with CN=${cn} and call /api/devices/register`,
    }, 201);
  } catch (e) {
    if (e.code === '23505') return err('Device already registered');
    return err(e.message, 500);
  }
}, ['superadmin','admin']);
