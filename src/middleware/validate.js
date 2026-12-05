import fs from "fs";
import { ApiError } from "../utils/ApiError.js";

// Usage: validate({ body: schema, params: schema, query: schema })
export const validate = (schemas) => async (req, res, next) => {
  try {
    if (schemas.body) req.body = schemas.body.parse(req.body);
    if (schemas.params) req.params = schemas.params.parse(req.params);
    if (schemas.query) req.validatedQuery = schemas.query.parse(req.query);
    next();
  } catch (e) {
    const uploaded = req.files ? Object.values(req.files).flat() : [];
    await Promise.allSettled(uploaded.map((file) => file?.path ? fs.promises.unlink(file.path) : Promise.resolve()));
    const details = e.errors?.map((er) => ({ path: er.path.join("."), message: er.message }));
    next(ApiError.badRequest("Validation failed", details));
  }
};
