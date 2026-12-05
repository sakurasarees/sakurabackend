import { verifyAccessToken } from "../utils/tokens.js";
import { ApiError } from "../utils/ApiError.js";
import { catchAsync } from "../utils/catchAsync.js";
import { User } from "../modules/auth/user.model.js";

// Verifies the short-lived Bearer access token and checks the user's session version.
export const protect = catchAsync(async (req, res, next) => {
  const header = req.headers.authorization || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw ApiError.unauthorized("Not authenticated. Please log in.");
  const token = match[1].trim();
  if (!token) throw ApiError.unauthorized("Not authenticated. Please log in.");

  const decoded = verifyAccessToken(token);
  if (decoded.typ !== "access" || !decoded.sub) throw ApiError.unauthorized("Invalid access token");

  const user = await User.findById(decoded.sub).select("-password +tokenVersion");
  if (!user) throw ApiError.unauthorized("User no longer exists");
  if (user.isBanned) throw ApiError.forbidden("Account has been suspended");
  if ((decoded.tv ?? 0) !== (user.tokenVersion ?? 0)) throw ApiError.unauthorized("Session expired. Please log in again.");

  req.user = user;
  req.token = token;
  next();
});

// Role-based access control, e.g. restrictTo("admin")
export const restrictTo =
  (...roles) =>
  (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden("You do not have permission to perform this action"));
    }
    next();
  };
