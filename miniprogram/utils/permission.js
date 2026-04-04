function getRole(session) {
  return (session && session.currentMembership && session.currentMembership.role) || 'TECHNICIAN';
}

function canManageTenant(session) {
  return ['OWNER', 'MANAGER'].includes(getRole(session));
}

function canApprove(session) {
  return ['OWNER', 'MANAGER'].includes(getRole(session));
}

function roleLabel(role) {
  const map = {
    OWNER: '老板',
    MANAGER: '场长',
    TECHNICIAN: '技术员',
  };
  return map[role] || '技术员';
}

module.exports = {
  getRole,
  canManageTenant,
  canApprove,
  roleLabel,
};
