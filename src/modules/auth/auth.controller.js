import { User } from "./user.model.js";
import { ApiError } from "../../utils/ApiError.js";
import { catchAsync } from "../../utils/catchAsync.js";
import {
  signAccessToken,
  signRefreshToken,
  hashToken,
  verifyRefreshToken,
  refreshCookieOptions,
} from "../../utils/tokens.js";
import crypto from "crypto";

const sanitizeUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  phone: user.phone,
  role: user.role,
  addresses: user.addresses,
  createdAt: user.createdAt,
});

export const issueTokens = async (res, user) => {
  const version = user.tokenVersion ?? 0;
  const accessToken = signAccessToken(user._id.toString(), user.role, version);
  const refresh = signRefreshToken(user._id.toString(), version);
  user.refreshTokenHash = hashToken(refresh.token);
  user.previousRefreshTokenHash = undefined;
  user.previousRefreshTokenValidUntil = undefined;
  await user.save({ validateBeforeSave: false });
  res.cookie("refreshToken", refresh.token, refreshCookieOptions());
  return accessToken;
};

export const register = catchAsync(async (req, res) => {
  const { name, password, phone } = req.body;
  const email = req.body.email.trim().toLowerCase();

  const existing = await User.findOne({ email });
  if (existing) throw ApiError.conflict("An account with this email already exists");

  const user = await User.create({ name, email, password, phone });
  const accessToken = await issueTokens(res, user);

  res.status(201).json({ user: sanitizeUser(user), accessToken });
});

export const login = catchAsync(async (req, res) => {
  const { password } = req.body;
  const email = req.body.email.trim().toLowerCase();

  const user = await User.findOne({ email }).select("+password +tokenVersion +refreshTokenHash");
  if (!user || !(await user.comparePassword(password))) {
    throw ApiError.unauthorized("Invalid email or password");
  }
  if (user.isBanned) throw ApiError.forbidden("Account has been suspended");

  const accessToken = await issueTokens(res, user);
  res.json({ user: sanitizeUser(user), accessToken });
});

export const refresh = catchAsync(async (req, res) => {
  const token = req.cookies?.refreshToken;
  if (!token) throw ApiError.unauthorized("No refresh token provided");

  let decoded;
  try { decoded = verifyRefreshToken(token); }
  catch {
    res.clearCookie("refreshToken", { ...refreshCookieOptions(), maxAge: 0 });
    throw ApiError.unauthorized("Invalid or expired refresh token");
  }
  if (decoded.typ !== "refresh" || !decoded.sub || !decoded.jti) {
    res.clearCookie("refreshToken", { ...refreshCookieOptions(), maxAge: 0 });
    throw ApiError.unauthorized("Invalid refresh token");
  }

  const user = await User.findById(decoded.sub).select("+refreshTokenHash +previousRefreshTokenHash +previousRefreshTokenValidUntil +tokenVersion");
  if (!user || user.isBanned || (decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) {
    res.clearCookie("refreshToken", { ...refreshCookieOptions(), maxAge: 0 });
    throw ApiError.unauthorized("Session is no longer valid");
  }

  const presentedHash = hashToken(token);
  const safeMatch = (stored) => typeof stored === "string" && stored.length === presentedHash.length && crypto.timingSafeEqual(Buffer.from(stored), Buffer.from(presentedHash));
  const version = user.tokenVersion ?? 0;

  // A short grace window handles simultaneous refreshes from multiple tabs.
  // The browser shares the cookie jar, so the winning response sets the new cookie;
  // concurrent requests using the previous cookie may receive an access token only.
  if (safeMatch(user.previousRefreshTokenHash) && user.previousRefreshTokenValidUntil > new Date()) {
    const accessToken = signAccessToken(user._id.toString(), user.role, version);
    return res.json({ accessToken, user: sanitizeUser(user) });
  }

  if (safeMatch(user.refreshTokenHash)) {
    const nextRefresh = signRefreshToken(user._id.toString(), version);
    const nextHash = hashToken(nextRefresh.token);
    const now = new Date();
    const rotated = await User.updateOne(
      { _id: user._id, refreshTokenHash: user.refreshTokenHash, tokenVersion: version },
      { $set: {
        previousRefreshTokenHash: user.refreshTokenHash,
        previousRefreshTokenValidUntil: new Date(now.getTime() + 10000),
        refreshTokenHash: nextHash,
      } }
    );
    if (rotated.modifiedCount === 1) {
      const accessToken = signAccessToken(user._id.toString(), user.role, version);
      res.cookie("refreshToken", nextRefresh.token, refreshCookieOptions());
      return res.json({ accessToken, user: sanitizeUser(user) });
    }

    // Another request rotated first. Reload and accept only the just-rotated token
    // during the grace window; never revoke a valid session for a normal tab race.
    const latest = await User.findById(user._id).select("+previousRefreshTokenHash +previousRefreshTokenValidUntil +tokenVersion");
    if (latest && latest.tokenVersion === version && safeMatch(latest.previousRefreshTokenHash) && latest.previousRefreshTokenValidUntil > new Date()) {
      const accessToken = signAccessToken(latest._id.toString(), latest.role, version);
      return res.json({ accessToken, user: sanitizeUser(latest) });
    }
  }

  // A token outside the rotation grace window is treated as reuse/theft.
  await User.updateOne({ _id: user._id, tokenVersion: version }, {
    $inc: { tokenVersion: 1 },
    $unset: { refreshTokenHash: 1, previousRefreshTokenHash: 1, previousRefreshTokenValidUntil: 1 },
  });
  res.clearCookie("refreshToken", { ...refreshCookieOptions(), maxAge: 0 });
  throw ApiError.unauthorized("Refresh token reuse detected. Please log in again.");
});

export const logout = catchAsync(async (req, res) => {
  const token = req.cookies?.refreshToken;
  if (token) {
    try {
      const decoded = verifyRefreshToken(token);
      if (decoded.typ === "refresh" && decoded.sub) {
        await User.updateOne({ _id: decoded.sub }, {
          $inc: { tokenVersion: 1 },
          $unset: { refreshTokenHash: 1, previousRefreshTokenHash: 1, previousRefreshTokenValidUntil: 1 },
        });
      }
    } catch {
      // Always clear the browser cookie, even when the server-side token is expired.
    }
  }
  res.clearCookie("refreshToken", { ...refreshCookieOptions(), maxAge: 0 });
  res.json({ message: "Logged out successfully" });
});

export const getMe = catchAsync(async (req, res) => {
  res.json({ user: sanitizeUser(req.user) });
});

export const updateMe = catchAsync(async (req, res) => {
  const user = await User.findByIdAndUpdate(req.user._id, req.body, {
    new: true,
    runValidators: true,
  });
  res.json({ user: sanitizeUser(user) });
});

export const changePassword = catchAsync(async (req, res) => {
  const user = await User.findById(req.user._id).select("+password +tokenVersion +refreshTokenHash");
  const ok = await user.comparePassword(req.body.currentPassword);
  if (!ok) throw ApiError.unauthorized("Current password is incorrect");

  user.password = req.body.newPassword;
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  user.refreshTokenHash = undefined;
  user.previousRefreshTokenHash = undefined;
  user.previousRefreshTokenValidUntil = undefined;
  await user.save();
  const accessToken = await issueTokens(res, user);
  res.json({ message: "Password updated successfully", accessToken });
});

export const addAddress = catchAsync(async (req, res) => {
  const user = await User.findById(req.user._id);
  const isFirstAddress = user.addresses.length === 0;
  if (req.body.isDefault || isFirstAddress) user.addresses.forEach((address) => (address.isDefault = false));
  user.addresses.push({ ...req.body, isDefault: Boolean(req.body.isDefault || isFirstAddress) });
  await user.save();
  res.status(201).json({ addresses: user.addresses });
});

export const removeAddress = catchAsync(async (req, res) => {
  const user = await User.findById(req.user._id);
  const removedDefault = user.addresses.some((address) => address._id.toString() === req.params.addressId && address.isDefault);
  user.addresses = user.addresses.filter((address) => address._id.toString() !== req.params.addressId);
  if (removedDefault && user.addresses.length) user.addresses[0].isDefault = true;
  await user.save();
  res.json({ addresses: user.addresses });
});
