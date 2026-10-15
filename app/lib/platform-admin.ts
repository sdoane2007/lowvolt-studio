// People who run LowVolt Studio itself (not a customer workspace). Full database backups contain every
// company's data, so only these sign-ins can see or download them. Add or change emails here.
export const PLATFORM_ADMIN_EMAILS = ["sdoane2007@yahoo.com"];

export function isPlatformAdmin(email: string) {
  return PLATFORM_ADMIN_EMAILS.some((admin) => admin.toLowerCase() === email.toLowerCase());
}
