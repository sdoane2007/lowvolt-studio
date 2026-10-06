import { cookies } from "next/headers";

const SESSION_COOKIE = "lowvolt_session";
const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

export type ProductUser = {
  id: string;
  displayName: string;
  email: string;
  emailVerified: boolean;
};

type FirebaseTokenResponse = {
  idToken: string;
  refreshToken: string;
  expiresIn: string;
  localId: string;
  email: string;
  displayName?: string;
};

type FirebaseLookupResponse = {
  users?: Array<{
    localId: string;
    email: string;
    displayName?: string;
    emailVerified?: boolean;
    disabled?: boolean;
  }>;
};

type FirebaseRefreshResponse = {
  id_token: string;
  refresh_token: string;
  user_id: string;
};

export class AccountServiceError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status = 400,
  ) {
    super(message);
  }
}

export function isAccountServiceConfigured() {
  return Boolean(process.env.FIREBASE_API_KEY?.trim());
}

export async function createFirebaseAccount(input: {
  email: string;
  password: string;
  displayName: string;
}) {
  let created: FirebaseTokenResponse;
  try {
    created = await firebaseJson<FirebaseTokenResponse>("accounts:signUp", {
      email: input.email,
      password: input.password,
      returnSecureToken: true,
    });
  } catch (error) {
    if (!(error instanceof AccountServiceError) || error.code !== "EMAIL_EXISTS") {
      throw error;
    }

    const existing = await firebaseJson<FirebaseTokenResponse>(
      "accounts:signInWithPassword",
      {
        email: input.email,
        password: input.password,
        returnSecureToken: true,
      },
    );
    const user = await lookupFirebaseUser(existing.idToken);
    if (user.emailVerified) throw error;
    created = existing;
  }

  let updated = created;
  try {
    updated = await firebaseJson<FirebaseTokenResponse>("accounts:update", {
      idToken: created.idToken,
      displayName: input.displayName,
      returnSecureToken: true,
    });
  } catch (error) {
    logNoncriticalAccountError("accounts:update", error);
  }

  let verificationSent = false;
  try {
    await firebaseJson("accounts:sendOobCode", {
      requestType: "VERIFY_EMAIL",
      idToken: updated.idToken || created.idToken,
    });
    verificationSent = true;
  } catch (error) {
    logNoncriticalAccountError("accounts:sendOobCode", error);
  }

  return { email: updated.email || created.email || input.email, verificationSent };
}

export async function signInFirebaseAccount(email: string, password: string) {
  const session = await firebaseJson<FirebaseTokenResponse>(
    "accounts:signInWithPassword",
    { email, password, returnSecureToken: true },
  );
  const user = await lookupFirebaseUser(session.idToken);

  if (!user.emailVerified) {
    await firebaseJson("accounts:sendOobCode", {
      requestType: "VERIFY_EMAIL",
      idToken: session.idToken,
    });
    throw new AccountServiceError(
      "EMAIL_NOT_VERIFIED",
      "Verify your email before signing in. We sent you a new verification link.",
      403,
    );
  }

  return { refreshToken: session.refreshToken, user };
}

export async function sendPasswordReset(email: string) {
  try {
    await firebaseJson("accounts:sendOobCode", {
      requestType: "PASSWORD_RESET",
      email,
    });
  } catch (error) {
    if (error instanceof AccountServiceError && error.code === "EMAIL_NOT_FOUND") {
      return;
    }
    throw error;
  }
}

export async function getFirebaseSessionUser(): Promise<ProductUser | null> {
  if (!isAccountServiceConfigured()) return null;
  const store = await cookies();
  const refreshToken = store.get(SESSION_COOKIE)?.value;
  if (!refreshToken) return null;

  try {
    const refreshed = await refreshFirebaseToken(refreshToken);
    // The ID token comes straight from Google's token endpoint over HTTPS, so its claims
    // can be read directly. Disabled or deleted accounts already fail at the refresh step.
    // This saves a second Firebase call on every request.
    return userFromIdToken(refreshed.id_token) ?? await lookupFirebaseUser(refreshed.id_token);
  } catch (error) {
    if (error instanceof AccountServiceError && isExpiredSessionCode(error.code)) {
      return null;
    }
    throw error;
  }
}

export function writeSessionCookie(response: Response, refreshToken: string) {
  response.headers.append(
    "set-cookie",
    serializeCookie(SESSION_COOKIE, refreshToken, SESSION_MAX_AGE),
  );
}

export function clearSessionCookie(response: Response) {
  response.headers.append("set-cookie", serializeCookie(SESSION_COOKIE, "", 0));
}

function userFromIdToken(idToken: string): ProductUser | null {
  try {
    const payload = idToken.split(".")[1];
    if (!payload) return null;
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(payload.length / 4) * 4, "=");
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    const id = typeof claims.user_id === "string" ? claims.user_id : typeof claims.sub === "string" ? claims.sub : "";
    const email = typeof claims.email === "string" ? claims.email.toLowerCase() : "";
    if (!id || !email) return null;
    const name = typeof claims.name === "string" ? claims.name.trim() : "";
    return { id, email, displayName: name || email, emailVerified: claims.email_verified === true };
  } catch {
    return null;
  }
}

async function lookupFirebaseUser(idToken: string): Promise<ProductUser> {
  const payload = await firebaseJson<FirebaseLookupResponse>("accounts:lookup", {
    idToken,
  });
  const user = payload.users?.[0];
  if (!user || user.disabled) {
    throw new AccountServiceError(
      "USER_DISABLED",
      "This account is unavailable. Contact your company administrator.",
      403,
    );
  }
  return {
    id: user.localId,
    email: user.email.toLowerCase(),
    displayName: user.displayName?.trim() || user.email.toLowerCase(),
    emailVerified: user.emailVerified === true,
  };
}

async function refreshFirebaseToken(refreshToken: string) {
  const key = firebaseApiKey();
  const response = await fetch(
    `https://securetoken.googleapis.com/v1/token?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
      cache: "no-store",
    },
  );
  const payload = (await response.json()) as FirebaseRefreshResponse & {
    error?: { message?: string };
  };
  if (!response.ok) {
    const error = firebaseError(payload.error?.message, response.status);
    console.error("Firebase authentication request failed.", {
      action: "securetoken:refresh",
      code: error.code,
      status: response.status,
    });
    throw error;
  }
  return payload;
}

async function firebaseJson<T = Record<string, unknown>>(
  action: string,
  body: Record<string, unknown>,
): Promise<T> {
  const key = firebaseApiKey();
  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/${action}?key=${encodeURIComponent(key)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    },
  );
  const payload = (await response.json()) as T & {
    error?: { message?: string };
  };
  if (!response.ok) {
    const error = firebaseError(payload.error?.message, response.status);
    console.error("Firebase authentication request failed.", {
      action,
      code: error.code,
      status: response.status,
    });
    throw error;
  }
  return payload;
}

function logNoncriticalAccountError(action: string, error: unknown) {
  console.error("Firebase account was created but follow-up setup failed.", {
    action,
    code: error instanceof AccountServiceError ? error.code : "UNEXPECTED_ERROR",
  });
}

function firebaseApiKey() {
  const value = process.env.FIREBASE_API_KEY?.trim();
  if (!value) {
    throw new AccountServiceError(
      "ACCOUNT_SERVICE_NOT_CONFIGURED",
      "LowVolt Studio account setup is not complete yet.",
      503,
    );
  }
  return value;
}

function firebaseError(rawCode: string | undefined, status: number) {
  const code = (rawCode || "ACCOUNT_SERVICE_ERROR").split(" : ")[0];
  const messages: Record<string, string> = {
    EMAIL_EXISTS: "An account already exists for this email address.",
    EMAIL_NOT_FOUND: "The email or password is incorrect.",
    INVALID_LOGIN_CREDENTIALS: "The email or password is incorrect.",
    INVALID_PASSWORD: "The email or password is incorrect.",
    USER_DISABLED: "This account has been disabled.",
    WEAK_PASSWORD: "Use a stronger password with at least 10 characters.",
    TOO_MANY_ATTEMPTS_TRY_LATER:
      "Too many attempts. Wait a few minutes and try again.",
    ADMIN_ONLY_OPERATION:
      "New account creation is currently restricted in Firebase.",
    OPERATION_NOT_ALLOWED:
      "Email and password accounts have not been enabled yet.",
    INVALID_EMAIL: "Enter a valid email address.",
    INVALID_ID_TOKEN:
      "Account activation expired. Return to Activate account and try again.",
    API_KEY_INVALID: "LowVolt Studio account setup needs attention.",
    API_KEY_SERVICE_BLOCKED:
      "The Firebase API key must allow Identity Toolkit requests.",
    API_KEY_HTTP_REFERRER_BLOCKED:
      "The Firebase API key restrictions are blocking LowVolt Studio.",
    CONFIGURATION_NOT_FOUND:
      "Firebase Authentication setup is incomplete for this project.",
    INVALID_CONTINUE_URI:
      "The LowVolt Studio domain is not authorized for Firebase email links.",
    UNAUTHORIZED_DOMAIN:
      "The LowVolt Studio domain is not authorized in Firebase.",
  };
  return new AccountServiceError(
    code,
    messages[code] || "The account service could not complete this request.",
    status >= 500 ? 503 : status,
  );
}

function isExpiredSessionCode(code: string) {
  return [
    "TOKEN_EXPIRED",
    "INVALID_REFRESH_TOKEN",
    "USER_NOT_FOUND",
    "USER_DISABLED",
  ].includes(code);
}

function serializeCookie(name: string, value: string, maxAge: number) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}
