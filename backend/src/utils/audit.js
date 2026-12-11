async function logAdminAction(client, { adminUser, action, targetType, targetId = null, details = {}, ipAddress = null }) {
  await client.query(
    `INSERT INTO admin_audit_logs (admin_user_id, admin_email, action, target_type, target_id, details, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
    [
      adminUser?.id || null,
      adminUser?.email || null,
      action,
      targetType,
      targetId ? String(targetId) : null,
      JSON.stringify(details),
      ipAddress,
    ]
  );
}

module.exports = { logAdminAction };
