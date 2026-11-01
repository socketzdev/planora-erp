export function validatePassword(value) { return value.length >= 8 && value.trim().length > 0; }
export function validateName(value) { return value.trim().length > 0; }
export function validateInvitePassword(value) { return validatePassword(value) && /[a-zA-Z]/.test(value) && /[0-9]/.test(value); }
