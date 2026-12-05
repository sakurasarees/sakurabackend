const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export class ApiFeatures {
  constructor(query, queryString) {
    this.query = query;
    this.queryString = queryString;
    this.pagination = { page: 1, limit: 20 };
  }

  filter(allowed = ["category", "isFeatured"]) {
    const filter = {};
    for (const key of allowed) {
      const value = this.queryString[key];
      if (typeof value === "string" && value.length <= 100) filter[key] = value;
    }
    const min = Number(this.queryString.minPrice);
    const max = Number(this.queryString.maxPrice);
    if (Number.isFinite(min) || Number.isFinite(max)) {
      filter.price = {};
      if (Number.isFinite(min)) filter.price.$gte = Math.max(0, min);
      if (Number.isFinite(max)) filter.price.$lte = Math.max(0, max);
    }
    this.query = this.query.find(filter);
    return this;
  }

  search(fields = []) {
    const raw = typeof this.queryString.search === "string" ? this.queryString.search.trim().slice(0, 80) : "";
    if (raw && fields.length) {
      const regex = new RegExp(escapeRegex(raw), "i");
      this.query = this.query.find({ $or: fields.map((field) => ({ [field]: regex })) });
    }
    return this;
  }

  sort(allowed = ["createdAt", "price", "title", "ratingsAverage"]) {
    const requested = typeof this.queryString.sort === "string" ? this.queryString.sort.split(",") : [];
    const safe = requested.map((field) => {
      const descending = field.startsWith("-");
      const key = descending ? field.slice(1) : field;
      return allowed.includes(key) ? `${descending ? "-" : ""}${key}` : null;
    }).filter(Boolean);
    this.query = this.query.sort(safe.length ? safe.join(" ") : "-createdAt");
    return this;
  }

  limitFields(allowed = ["title", "slug", "description", "category", "fabric", "color", "price", "discountPrice", "stock", "sku", "images", "videos", "ratingsAverage", "ratingsCount", "isFeatured", "createdAt"]) {
    const requested = typeof this.queryString.fields === "string" ? this.queryString.fields.split(",") : [];
    const safe = requested.filter((field) => allowed.includes(field));
    this.query = this.query.select(safe.length ? safe.join(" ") : "-__v");
    return this;
  }

  paginate() {
    const page = Math.max(1, Math.min(parseInt(this.queryString.page, 10) || 1, 100000));
    const limit = Math.max(1, Math.min(parseInt(this.queryString.limit, 10) || 20, 100));
    this.query = this.query.skip((page - 1) * limit).limit(limit);
    this.pagination = { page, limit };
    return this;
  }
}
