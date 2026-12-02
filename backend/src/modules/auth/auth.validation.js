function isValidGuardianPassword(password) {
  if (typeof password !== 'string') return false;

  const hasMinimumLength = password.length >= 15;
  const hasUppercase = /[A-Z]/.test(password);
  const hasLowercase = /[a-z]/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);

  return hasMinimumLength &&
    hasUppercase &&
    hasLowercase &&
    hasSymbol;
}

function isValidGuardianEmail(email) {
  if (typeof email !== 'string') return false;

  const normalizedEmail = email.trim();
  if (/\s/.test(normalizedEmail)) return false;

  const atIndex = normalizedEmail.indexOf('@');

  if (
    atIndex <= 0 ||
    atIndex !== normalizedEmail.lastIndexOf('@')
  ) {
    return false;
  }

  const domain = normalizedEmail.slice(atIndex + 1);
  const dotIndex = domain.lastIndexOf('.', domain.length - 2);

  return dotIndex > 0 && dotIndex < domain.length - 1;
}

module.exports = {
  isValidGuardianPassword,
  isValidGuardianEmail
};