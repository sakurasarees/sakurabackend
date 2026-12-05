import crypto from "crypto";
import { EmailOtp } from "./emailOtp.model.js";
import { User } from "../auth/user.model.js";
import { issueTokens } from "../auth/auth.controller.js";
import { env } from "../../config/env.js";
import { ApiError } from "../../utils/ApiError.js";
import { catchAsync } from "../../utils/catchAsync.js";

const normalizeEmail = (email) => email.trim().toLowerCase();
const hashOtp = (email, purpose, code) => crypto.createHmac("sha256", env.JWT_SECRET).update(`${email}:${purpose}:${code}`).digest("hex");
const secureEqual = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

const sendEmail = async (email, code, purpose) => {
  if (!env.RESEND_API_KEY) throw ApiError.internal("Email OTP provider is not configured");
  const subject = purpose === "login" ? "Your Sakura sign-in code" : "Reset your Sakura password";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [email], subject, html: `<p>Your Sakura verification code is <strong>${code}</strong>.</p><p>It expires in 10 minutes. Do not share this code.</p>` }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw ApiError.internal("Unable to send verification email");
};

export const requestEmailOtp = (purpose = "login") => catchAsync(async (req, res) => {
  if (!env.RESEND_API_KEY) throw ApiError.serviceUnavailable("Email verification is not configured");
  const email = normalizeEmail(req.body.email);
  const user = await User.findOne({ email, isBanned: false }).select("_id");
  // Do not disclose whether an account exists.
  if (user) {
    const recentCount = await EmailOtp.countDocuments({ email, purpose, createdAt: { $gte: new Date(Date.now() - 60 * 60 * 1000) } });
    const lastRequest = await EmailOtp.findOne({ email, purpose }).sort("-createdAt").select("createdAt");
    if (recentCount >= 3 || (lastRequest && Date.now() - lastRequest.createdAt.getTime() < 60 * 1000)) {
      return res.status(202).json({ message: "If the account is eligible, a verification code has been sent." });
    }
    const code = crypto.randomInt(100000, 1000000).toString();
    await EmailOtp.deleteMany({ email, purpose, consumedAt: null });
    const record = await EmailOtp.create({ email, purpose, codeHash: hashOtp(email, purpose, code), expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
    try { await sendEmail(email, code, purpose); }
    catch (error) { await record.deleteOne(); throw error; }
  }
  res.status(202).json({ message: "If the account is eligible, a verification code has been sent." });
});

export const verifyEmailOtpLogin = catchAsync(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const record = await EmailOtp.findOne({ email, purpose: "login", consumedAt: null, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } }).sort("-createdAt");
  if (!record) throw ApiError.unauthorized("Invalid or expired verification code");
  const candidate = hashOtp(email, "login", req.body.code);
  if (!secureEqual(record.codeHash, candidate)) {
    await EmailOtp.updateOne({ _id: record._id, consumedAt: null, attempts: { $lt: 5 } }, { $inc: { attempts: 1 } });
    throw ApiError.unauthorized("Invalid or expired verification code");
  }
  // Consume atomically: concurrent verification requests must not both authenticate.
  const consumed = await EmailOtp.findOneAndUpdate(
    { _id: record._id, consumedAt: null, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } },
    { $set: { consumedAt: new Date() } },
    { new: true }
  );
  if (!consumed) throw ApiError.unauthorized("Invalid or expired verification code");
  const user = await User.findOne({ email, isBanned: false }).select("+tokenVersion +refreshTokenHash");
  if (!user) throw ApiError.unauthorized("Invalid or expired verification code");
  const accessToken = await issueTokens(res, user);
  res.json({ user: { id: user._id, name: user.name, email: user.email, phone: user.phone, role: user.role, addresses: user.addresses, createdAt: user.createdAt }, accessToken });
});

export const completePasswordReset = catchAsync(async (req, res) => {
  const email = normalizeEmail(req.body.email);
  const record = await EmailOtp.findOne({ email, purpose: "password_reset", consumedAt: null, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } }).sort("-createdAt");
  if (!record || !secureEqual(record.codeHash, hashOtp(email, "password_reset", req.body.code))) {
    if (record) await EmailOtp.updateOne({ _id: record._id, consumedAt: null, attempts: { $lt: 5 } }, { $inc: { attempts: 1 } });
    throw ApiError.unauthorized("Invalid or expired verification code");
  }
  // Atomically claim the one-time code before mutating the password.
  const consumed = await EmailOtp.findOneAndUpdate(
    { _id: record._id, consumedAt: null, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } },
    { $set: { consumedAt: new Date() } },
    { new: true }
  );
  if (!consumed) throw ApiError.unauthorized("Invalid or expired verification code");
  const user = await User.findOne({ email, isBanned: false }).select("+tokenVersion +refreshTokenHash");
  if (!user) throw ApiError.notFound("Account not found");
  user.password = req.body.newPassword;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  user.refreshTokenHash = undefined;
  user.previousRefreshTokenHash = undefined;
  user.previousRefreshTokenValidUntil = undefined;
  await user.save();
  res.json({ message: "Password reset successfully. Please sign in again." });
});
