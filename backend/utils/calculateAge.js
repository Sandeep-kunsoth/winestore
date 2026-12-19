const indiaCalendar = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

function calculateAge(dateOfBirth, asOf = new Date()) {
  if (!(dateOfBirth instanceof Date) || Number.isNaN(dateOfBirth.getTime()) ||
      !(asOf instanceof Date) || Number.isNaN(asOf.getTime())) {
    return null;
  }

  const today = Object.fromEntries(
    indiaCalendar.formatToParts(asOf).map(({ type, value }) => [type, Number(value)]),
  );
  const birthMonth = dateOfBirth.getUTCMonth() + 1;
  const birthDay = dateOfBirth.getUTCDate();
  const birthdayPending = today.month < birthMonth ||
    (today.month === birthMonth && today.day < birthDay);
  const age = today.year - dateOfBirth.getUTCFullYear() - Number(birthdayPending);
  return age < 0 ? null : age;
}

module.exports = calculateAge;
