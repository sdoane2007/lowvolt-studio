import { redirect } from "next/navigation";
import { hasAccountInvitation } from "./account-access";
import {
  getFirebaseSessionUser,
  type ProductUser,
} from "./firebase-auth";

const developmentUser: ProductUser = {
  id: "development-user",
  displayName: "Demo Designer",
  email: "designer@lowvolt.local",
  emailVerified: true,
};

export async function getProductUser(): Promise<ProductUser | null> {
  const user = await getFirebaseSessionUser();
  if (user) return user;
  return process.env.NODE_ENV === "development" && !process.env.FIREBASE_API_KEY
    ? developmentUser
    : null;
}

export async function getAuthorizedProductUser(): Promise<ProductUser | null> {
  const user = await getProductUser();
  if (!user) return null;
  if (user.id === developmentUser.id) return user;
  return (await hasAccountInvitation(user.email)) ? user : null;
}

export async function requireProductUser(returnTo: string): Promise<ProductUser> {
  const user = await getAuthorizedProductUser();
  if (user) return user;
  redirect(`/login?return_to=${encodeURIComponent(safeReturnTo(returnTo))}`);
}

export function safeReturnTo(value: string) {
  // Browsers treat "//host" and "/\host" as links to another site.
  return value.startsWith("/") && !value.startsWith("//") && !value.startsWith("/\\") ? value : "/dashboard";
}
