export function periodLabel(kind, year, quarter) {
  return kind === 'annual' ? `Annual ${year}` : `Q${quarter} ${year}`
}

const STATUS_LABELS = {
  draft: 'With the employee',
  with_manager: 'With you',
  awaiting_employee: 'Awaiting sign-off',
  locked: 'Signed off',
}

export function statusLabel(status) {
  return STATUS_LABELS[status] || status
}

// Same statuses, from the employee's own point of view (My reviews) rather
// than their manager's (My team).
const EMPLOYEE_STATUS_LABELS = {
  draft: 'Your draft',
  with_manager: 'With your manager',
  awaiting_employee: 'Your sign-off',
  locked: 'Signed off',
}

export function employeeStatusLabel(status) {
  return EMPLOYEE_STATUS_LABELS[status] || status
}
