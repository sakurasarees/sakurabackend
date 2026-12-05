import crypto from "crypto";
import jwt from "jsonwebtoken";
import { env, isProd } from "../config/env.js";

const common = { issuer: env.JWT_ISSUER, audience: env.JWT_AUDIENCE, algorithm: "HS256" };
export const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");

export const signAccessToken = (userId, role, tokenVersion = 0) =>
  jwt.sign({ sub: userId, role, tv: tokenVersion, typ: "access" }, env.JWT_SECRET, {
    ...common,
    expiresIn: env.JWT_EXPIRES_IN,
  });

export const signRefreshToken = (userId, tokenVersion = 0) => {
  const jti = crypto.randomUUID();
  const token = jwt.sign({ sub: userId, tv: tokenVersion, typ: "refresh", jti }, env.JWT_REFRESH_SECRET, {
    ...common,
    expiresIn: env.JWT_REFRESH_EXPIRES_IN,
  });
  return { token, jti };
};

export const verifyAccessToken = (token) => jwt.verify(token, env.JWT_SECRET, {
  ...common,
  algorithms: ["HS256"],
  clockTolerance: 5,
});
export const verifyRefreshToken = (token) => jwt.verify(token, env.JWT_REFRESH_SECRET, {
  ...common,
  algorithms: ["HS256"],
  clockTolerance: 5,
});

export const refreshCookieOptions = () => ({
  httpOnly: true,
  secure: isProd,
  sameSite: env.COOKIE_SAME_SITE,
  maxAge: 30 * 24 * 60 * 60 * 1000,
  path: "/api/v1/auth",
});
