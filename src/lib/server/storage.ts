import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

/**
 * Portable Storage Abstraction for MarkWise Submissions & Assets.
 *
 * Works identically on local disk (STORAGE_PROVIDER=local) or Cloud Object Storage
 * (STORAGE_PROVIDER=s3 / R2 / Supabase Storage via S3-compatible presigned/REST endpoint
 * or STORAGE_PUBLIC_BASE_URL).
 *
 * Recommended Cloud Bucket Layout:
 *   data/
 *     curriculum/   -> static syllabus JSONs (bundled or read-only CDN)
 *     papers/       -> extracted past-paper schemas & question JSONs (read-only)
 *     extracted/    -> question crop images for visual matching (read-only)
 *     prompts/      -> grading prompt templates (read-only)
 *     raw_pdfs/     -> original past paper & mark scheme PDFs (read-only)
 *     submissions/  -> student uploads: <cohort>/<assignment>/<file> (read/write)
 */

export type StorageProvider = "local" | "cloud-http";

export function getStorageProvider(): StorageProvider {
  const raw = (process.env.STORAGE_PROVIDER || "local").trim().toLowerCase();
  if (raw === "b2" || raw === "cloud-http" || raw === "s3" || raw === "r2") return "cloud-http";
  return "local";
}

export function getRuntimeDataRoot(): string {
  const configured =
    process.env.RUNTIME_DATA_DIR?.trim() ||
    path.join("..", "AutoIGCSECorrector", "runtime_data");
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured);
}

function getLocalSubmissionsRoot(): string {
  const configured =
    process.env.SUBMISSIONS_STORAGE_DIR?.trim() ||
    path.join("..", "AutoIGCSECorrector", "runtime_data", "submissions");
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured);
}

export function sanitizeSegment(seg: string): string {
  return (
    seg
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, "_")
      .replace(/^_+|_+$/g, "") || "general"
  );
}

export type AssignmentCategory = "exams_quizzes" | "classified_pastpapers";

export function getAssignmentCategory(type?: string | null): AssignmentCategory {
  const t = (type || "").trim().toLowerCase();
  return t === "exam" || t === "quiz" ? "exams_quizzes" : "classified_pastpapers";
}

export function buildCohortFolderName(
  cohortName: string,
  teacherName?: string | null,
  teacherId?: string | null
): string {
  const c = sanitizeSegment(cohortName || "cohort");
  const t = sanitizeSegment(teacherName || "teacher");
  const shortId = sanitizeSegment((teacherId || "0000").replace(/^usr_/, "").slice(0, 6));
  return `${c}__${t}_${shortId}`;
}

export function buildEntityFolderName(id: string, title?: string | null): string {
  const cleanId = sanitizeSegment(id);
  const cleanTitle = title ? sanitizeSegment(title).slice(0, 60) : "";
  return cleanTitle ? `${cleanId}__${cleanTitle}` : cleanId;
}

export async function ensureCohortFolders(cohortSlug: string): Promise<void> {
  if (getStorageProvider() === "cloud-http") return;
  const base = path.join(getRuntimeDataRoot(), "cohorts", sanitizeSegment(cohortSlug));
  await Promise.all([
    fs.mkdir(path.join(base, "exams_quizzes"), { recursive: true }),
    fs.mkdir(path.join(base, "classified_pastpapers"), { recursive: true }),
    fs.mkdir(path.join(base, "syllabus_units"), { recursive: true }),
    fs.mkdir(path.join(base, "submissions", "exams_quizzes"), { recursive: true }),
    fs.mkdir(path.join(base, "submissions", "classified_pastpapers"), { recursive: true }),
    fs.mkdir(path.join(base, "reports", "exams_quizzes"), { recursive: true }),
    fs.mkdir(path.join(base, "reports", "classified_pastpapers"), { recursive: true }),
  ]);
}

export async function ensureAssignmentFolders(params: {
  cohortSlug: string;
  type?: string | null;
  assignmentId: string;
  title?: string | null;
}): Promise<{ category: AssignmentCategory; assignmentSlug: string }> {
  const category = getAssignmentCategory(params.type);
  const assignmentSlug = buildEntityFolderName(params.assignmentId, params.title);
  if (getStorageProvider() !== "cloud-http") {
    const base = path.join(getRuntimeDataRoot(), "cohorts", sanitizeSegment(params.cohortSlug));
    await Promise.all([
      fs.mkdir(path.join(base, category, assignmentSlug), { recursive: true }),
      fs.mkdir(path.join(base, "submissions", category, assignmentSlug), { recursive: true }),
      fs.mkdir(path.join(base, "reports", category, assignmentSlug), { recursive: true }),
    ]);
  }
  return { category, assignmentSlug };
}

export async function ensureSyllabusChapterFolder(params: {
  cohortSlug: string;
  subjectCode: string;
  chapterId: string;
  chapterTitle?: string | null;
}): Promise<string> {
  const chapterSlug = buildEntityFolderName(params.chapterId, params.chapterTitle);
  const safeSubject = sanitizeSegment(params.subjectCode || "GENERAL").toUpperCase();
  if (getStorageProvider() !== "cloud-http") {
    const dir = path.join(
      getRuntimeDataRoot(),
      "cohorts",
      sanitizeSegment(params.cohortSlug),
      "syllabus_units",
      safeSubject,
      chapterSlug
    );
    await fs.mkdir(dir, { recursive: true });
  }
  return chapterSlug;
}

export type StorageTarget = "runtime" | "data";

function getBucketConfig(target: StorageTarget) {
  if (target === "data") {
    const endpoint = (process.env.B2_DATA_ENDPOINT || process.env.S3_ENDPOINT || "").replace(/\/+$/, "");
    const bucket = process.env.B2_DATA_BUCKET || process.env.S3_BUCKET || "";
    const accessKey = process.env.B2_DATA_KEY_ID || process.env.S3_ACCESS_KEY_ID || "";
    const secretKey = process.env.B2_DATA_APP_KEY || process.env.S3_SECRET_ACCESS_KEY || "";
    const region = process.env.B2_DATA_REGION || process.env.S3_REGION || "auto";
    return { endpoint, bucket, accessKey, secretKey, region };
  }
  const endpoint = (process.env.B2_RUNTIME_ENDPOINT || process.env.S3_ENDPOINT || "").replace(/\/+$/, "");
  const bucket = process.env.B2_RUNTIME_BUCKET || process.env.S3_BUCKET || "";
  const accessKey = process.env.B2_RUNTIME_KEY_ID || process.env.S3_ACCESS_KEY_ID || "";
  const secretKey = process.env.B2_RUNTIME_APP_KEY || process.env.S3_SECRET_ACCESS_KEY || "";
  const region = process.env.B2_RUNTIME_REGION || process.env.S3_REGION || "auto";
  return { endpoint, bucket, accessKey, secretKey, region };
}

function signS3Headers(
  method: string,
  key: string,
  contentType?: string,
  target: StorageTarget = "runtime",
  payloadBytes?: Buffer | Uint8Array
) {
  const { endpoint, bucket, accessKey, secretKey, region } = getBucketConfig(target);

  if (!endpoint || !bucket || !accessKey || !secretKey) {
    throw new Error(
      `Cloud storage (${target}) is enabled but endpoint, bucket, keyID, or applicationKey is missing.`
    );
  }

  const rfc3986 = (s: string) =>
    encodeURIComponent(s).replace(
      /[!'()*]/g,
      (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
    );
  const encodedKey = key
    .split("/")
    .map((seg) => rfc3986(seg))
    .join("/");
  const canonicalUri = `/${bucket}/${encodedKey}`;
  const url = new URL(`${endpoint}${canonicalUri}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);

  const payloadHash = payloadBytes
    ? crypto.createHash("sha256").update(payloadBytes).digest("hex")
    : crypto.createHash("sha256").update("").digest("hex");
  const headers: Record<string, string> = {
    host: url.host,
    "x-amz-date": amzDate,
    "x-amz-content-sha256": payloadHash,
  };
  if (contentType) headers["content-type"] = contentType;

  const sortedKeys = Object.keys(headers).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headers[k]}\n`).join("");
  const signedHeaders = sortedKeys.join(";");
  const canonicalRequest = [
    method,
    canonicalUri,
    "",
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    crypto.createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");

  const hmac = (k: crypto.BinaryLike, data: string) =>
    crypto.createHmac("sha256", k).update(data).digest();
  const kDate = hmac(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, "s3");
  const kSigning = hmac(kService, "aws4_request");
  const signature = crypto.createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  headers["Authorization"] =
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return { url: url.toString(), headers };
}

export async function saveDataFile(
  relativeKey: string,
  bytes: Buffer,
  contentType: string
): Promise<string> {
  const clean = relativeKey.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (getStorageProvider() === "cloud-http") {
    const { url, headers } = signS3Headers("PUT", clean, contentType, "data", bytes);
    const res = await fetch(url, {
      method: "PUT",
      headers,
      body: new Uint8Array(bytes),
    });
    if (!res.ok) {
      throw new Error(`B2 data upload failed (${res.status}).`);
    }
    return clean;
  }
  const dataRoot = path.resolve(process.cwd(), "..", "AutoIGCSECorrector", "data");
  const fullPath = path.resolve(dataRoot, clean);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, bytes);
  return clean;
}

export async function readDataFile(relativeKey: string): Promise<Buffer> {
  const clean = relativeKey.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (getStorageProvider() === "cloud-http") {
    const { url, headers } = signS3Headers("GET", clean, undefined, "data");
    const res = await fetch(url, { method: "GET", headers });
    if (res.ok) {
      return Buffer.from(await res.arrayBuffer());
    }
  }
  const dataRoot = path.resolve(process.cwd(), "..", "AutoIGCSECorrector", "data");
  return await fs.readFile(path.resolve(dataRoot, clean));
}

export async function listDataKeys(prefix = ""): Promise<string[]> {
  if (getStorageProvider() !== "cloud-http") return [];
  const { endpoint, bucket, accessKey, secretKey, region } = getBucketConfig("data");
  if (!endpoint || !bucket || !accessKey || !secretKey) return [];

  const qParams = new URLSearchParams({ "list-type": "2", "max-keys": "1000" });
  if (prefix) qParams.set("prefix", prefix);
  const qPairs = Array.from(qParams.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");

  const url = new URL(`${endpoint}/${bucket}?${qPairs}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = crypto.createHash("sha256").update("").digest("hex");
  const headers: Record<string, string> = {
    host: url.host,
    "x-amz-date": amzDate,
    "x-amz-content-sha256": payloadHash,
  };
  const sorted = Object.keys(headers).sort();
  const canonHdrs = sorted.map((k) => `${k}:${headers[k]}\n`).join("");
  const signedHdrs = sorted.join(";");
  const canonReq = ["GET", url.pathname, qPairs, canonHdrs, signedHdrs, payloadHash].join("\n");
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const strToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    crypto.createHash("sha256").update(canonReq).digest("hex"),
  ].join("\n");
  const hmac = (k: crypto.BinaryLike, d: string) =>
    crypto.createHmac("sha256", k).update(d).digest();
  const kSigning = hmac(hmac(hmac(hmac(`AWS4${secretKey}`, dateStamp), region), "s3"), "aws4_request");
  headers["Authorization"] = `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHdrs}, Signature=${crypto.createHmac("sha256", kSigning).update(strToSign).digest("hex")}`;

  const res = await fetch(url.toString(), { method: "GET", headers, cache: "no-store" });
  if (!res.ok) return [];
  const xml = await res.text();
  const keys: string[] = [];
  const rx = /<Key>([\s\S]*?)<\/Key>/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(xml)) !== null) {
    if (m[1]) keys.push(m[1]);
  }
  return keys;
}

export async function saveCohortReportJson(params: {
  cohortSlug: string;
  type?: string | null;
  assignmentId: string;
  assignmentTitle?: string | null;
  submissionId: string;
  report: Record<string, unknown>;
}): Promise<string> {
  const { category, assignmentSlug } = await ensureAssignmentFolders({
    cohortSlug: params.cohortSlug,
    type: params.type,
    assignmentId: params.assignmentId,
    title: params.assignmentTitle,
  });
  const safeCohort = sanitizeSegment(params.cohortSlug);
  const safeSub = sanitizeSegment(params.submissionId);
  const relativeKey = `cohorts/${safeCohort}/reports/${category}/${assignmentSlug}/${safeSub}.json`;
  const payload = Buffer.from(JSON.stringify(params.report, null, 2), "utf-8");

  if (getStorageProvider() === "cloud-http") {
    const { url, headers } = signS3Headers("PUT", relativeKey, "application/json", "runtime", payload);
    const res = await fetch(url, {
      method: "PUT",
      headers,
      body: new Uint8Array(payload),
    });
    if (!res.ok) {
      throw new Error(`Cloud report upload failed (${res.status}).`);
    }
    return relativeKey;
  }

  const fullPath = path.join(getRuntimeDataRoot(), ...relativeKey.split("/"));
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, payload);
  return relativeKey;
}

export async function saveCohortSubmissionFile(params: {
  cohortSlug: string;
  type?: string | null;
  assignmentId: string;
  assignmentTitle?: string | null;
  filename: string;
  bytes: Buffer;
  contentType: string;
}): Promise<string> {
  const { category, assignmentSlug } = await ensureAssignmentFolders({
    cohortSlug: params.cohortSlug,
    type: params.type,
    assignmentId: params.assignmentId,
    title: params.assignmentTitle,
  });
  const safeCohort = sanitizeSegment(params.cohortSlug);
  const safeFile = sanitizeSegment(params.filename);
  const relativeKey = `cohorts/${safeCohort}/submissions/${category}/${assignmentSlug}/${safeFile}`;

  if (getStorageProvider() === "cloud-http") {
    const { url, headers } = signS3Headers("PUT", relativeKey, params.contentType, "runtime", params.bytes);
    const res = await fetch(url, {
      method: "PUT",
      headers,
      body: new Uint8Array(params.bytes),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(`Cloud storage upload failed (${res.status}): ${errBody}`);
    }
    return relativeKey;
  }

  const fullPath = path.join(getRuntimeDataRoot(), ...relativeKey.split("/"));
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, params.bytes);
  return relativeKey;
}

export async function saveSubmissionFile(params: {
  cohortFolder: string;
  assignmentFolder: string;
  filename: string;
  bytes: Buffer;
  contentType: string;
}): Promise<string> {
  const safeCohort = sanitizeSegment(params.cohortFolder);
  const safeAssignment = sanitizeSegment(params.assignmentFolder);
  const safeFile = sanitizeSegment(params.filename);
  const relativeKey = `${safeCohort}/${safeAssignment}/${safeFile}`;

  if (getStorageProvider() === "cloud-http") {
    const objectKey = `submissions/${relativeKey}`;
    const { url, headers } = signS3Headers("PUT", objectKey, params.contentType);
    const res = await fetch(url, {
      method: "PUT",
      headers,
      body: new Uint8Array(params.bytes),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(`Cloud storage upload failed (${res.status}): ${errBody}`);
    }
    return relativeKey;
  }

  const root = getLocalSubmissionsRoot();
  const targetDir = path.join(root, safeCohort, safeAssignment);
  await fs.mkdir(targetDir, { recursive: true });
  await fs.writeFile(path.join(targetDir, safeFile), params.bytes);
  return relativeKey;
}

export async function readSubmissionFile(rawFilePath: string): Promise<Buffer> {
  const clean = rawFilePath.trim().replace(/\\/g, "/");

  if (getStorageProvider() === "cloud-http") {
    const objectKey =
      clean.startsWith("cohorts/") || clean.startsWith("submissions/")
        ? clean
        : `submissions/${clean}`;
    const { url, headers } = signS3Headers("GET", objectKey, undefined, "runtime");
    const res = await fetch(url, { method: "GET", headers });
    if (!res.ok) throw new Error(`Cloud file not found (${res.status}).`);
    return Buffer.from(await res.arrayBuffer());
  }

  const candidates: string[] = [];
  if (path.isAbsolute(clean)) {
    candidates.push(clean);
  } else {
    candidates.push(path.resolve(getRuntimeDataRoot(), clean));
    candidates.push(path.resolve(getLocalSubmissionsRoot(), clean));
    candidates.push(path.resolve(process.cwd(), "AutoIGCSECorrector", "data", "submissions", clean));
    candidates.push(path.resolve(process.cwd(), clean));
  }

  for (const candidate of candidates) {
    try {
      return await fs.readFile(candidate);
    } catch {
      // try next candidate
    }
  }

  throw new Error(`Original paper file not found on disk (${rawFilePath}).`);
}

export async function deleteSubmissionFile(rawFilePath: string | null | undefined): Promise<void> {
  if (!rawFilePath || !rawFilePath.trim()) return;
  const clean = rawFilePath.trim().replace(/\\/g, "/");

  if (getStorageProvider() === "cloud-http") {
    const objectKey =
      clean.startsWith("cohorts/") || clean.startsWith("submissions/")
        ? clean
        : `submissions/${clean}`;
    const { url, headers } = signS3Headers("DELETE", objectKey, undefined, "runtime");
    const res = await fetch(url, { method: "DELETE", headers });
    if (!res.ok && res.status !== 404) {
      console.warn(`Cloud storage delete failed (${res.status}) for ${objectKey}`);
    }
    return;
  }

  const candidates: string[] = [];
  if (path.isAbsolute(clean)) {
    candidates.push(clean);
  } else {
    candidates.push(path.resolve(getRuntimeDataRoot(), clean));
    candidates.push(path.resolve(getLocalSubmissionsRoot(), clean));
    candidates.push(path.resolve(process.cwd(), "AutoIGCSECorrector", "data", "submissions", clean));
    candidates.push(path.resolve(process.cwd(), clean));
  }

  for (const candidate of candidates) {
    try {
      await fs.unlink(candidate);
      return;
    } catch {
      // try next candidate
    }
  }
}

function getLocalResourcesRoot(): string {
  const configured =
    process.env.RESOURCES_STORAGE_DIR?.trim() ||
    path.join("..", "AutoIGCSECorrector", "runtime_data", "resources");
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(process.cwd(), configured);
}

export async function saveCohortResourceFile(params: {
  cohortSlug: string;
  category: "exams_quizzes" | "classified_pastpapers" | "syllabus_units";
  ownerSlug: string;
  subjectCode?: string | null;
  filename: string;
  bytes: Buffer;
  contentType: string;
}): Promise<string> {
  const safeCohort = sanitizeSegment(params.cohortSlug);
  const safeOwner = sanitizeSegment(params.ownerSlug);
  const safeFile = `${Date.now()}_${sanitizeSegment(params.filename)}`;
  const relativeKey =
    params.category === "syllabus_units"
      ? `cohorts/${safeCohort}/syllabus_units/${sanitizeSegment(params.subjectCode || "GENERAL").toUpperCase()}/${safeOwner}/${safeFile}`
      : `cohorts/${safeCohort}/${params.category}/${safeOwner}/${safeFile}`;

  if (getStorageProvider() === "cloud-http") {
    const { url, headers } = signS3Headers("PUT", relativeKey, params.contentType, "runtime", params.bytes);
    const res = await fetch(url, {
      method: "PUT",
      headers,
      body: new Uint8Array(params.bytes),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(`Cloud storage upload failed (${res.status}): ${errBody}`);
    }
    return relativeKey;
  }

  const fullPath = path.join(getRuntimeDataRoot(), ...relativeKey.split("/"));
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, params.bytes);
  return relativeKey;
}

export async function saveResourceFile(params: {
  scope: "assignments" | "syllabus";
  ownerId: string;
  filename: string;
  bytes: Buffer;
  contentType: string;
}): Promise<string> {
  const safeScope = params.scope === "syllabus" ? "syllabus" : "assignments";
  const safeOwner = sanitizeSegment(params.ownerId || "general");
  const safeFile = `${Date.now()}_${sanitizeSegment(params.filename)}`;
  const relativeKey = `${safeScope}/${safeOwner}/${safeFile}`;

  if (getStorageProvider() === "cloud-http") {
    const objectKey = `resources/${relativeKey}`;
    const { url, headers } = signS3Headers("PUT", objectKey, params.contentType);
    const res = await fetch(url, {
      method: "PUT",
      headers,
      body: new Uint8Array(params.bytes),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(`Cloud storage upload failed (${res.status}): ${errBody}`);
    }
    return relativeKey;
  }

  const root = getLocalResourcesRoot();
  const targetDir = path.join(root, safeScope, safeOwner);
  await fs.mkdir(targetDir, { recursive: true });
  await fs.writeFile(path.join(targetDir, safeFile), params.bytes);
  return relativeKey;
}

export async function readResourceFile(rawFilePath: string): Promise<Buffer> {
  const clean = rawFilePath.trim().replace(/\\/g, "/").replace(/^\/+/, "");

  if (getStorageProvider() === "cloud-http") {
    const objectKey =
      clean.startsWith("cohorts/") || clean.startsWith("resources/")
        ? clean
        : `resources/${clean}`;
    const { url, headers } = signS3Headers("GET", objectKey, undefined, "runtime");
    const res = await fetch(url, { method: "GET", headers });
    if (!res.ok) throw new Error(`Cloud file not found (${res.status}).`);
    return Buffer.from(await res.arrayBuffer());
  }

  const runtimeRoot = path.resolve(getRuntimeDataRoot());
  const runtimeCandidate = path.resolve(runtimeRoot, clean);
  if (runtimeCandidate.startsWith(runtimeRoot + path.sep)) {
    try {
      return await fs.readFile(runtimeCandidate);
    } catch {
      // fallback to legacy resources root
    }
  }

  const root = path.resolve(getLocalResourcesRoot());
  const resolved = path.resolve(root, clean);
  if (!resolved.startsWith(root + path.sep) && resolved !== root) {
    throw new Error("Invalid resource path.");
  }
  return await fs.readFile(resolved);
}

export function getMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === ".pdf") return "application/pdf";
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  return "image/jpeg";
}

export async function getRuntimeCacheObject(cacheKey: string): Promise<Buffer | null> {
  const clean = cacheKey.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (getStorageProvider() === "cloud-http") {
    const { url, headers } = signS3Headers("GET", clean, undefined, "runtime");
    const res = await fetch(url, { method: "GET", headers });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  }
  try {
    const fullPath = path.resolve(getRuntimeDataRoot(), clean);
    if (!fullPath.startsWith(path.resolve(getRuntimeDataRoot()) + path.sep)) return null;
    return await fs.readFile(fullPath);
  } catch {
    return null;
  }
}

export async function putRuntimeCacheObject(
  cacheKey: string,
  bytes: Buffer,
  contentType = "application/pdf"
): Promise<void> {
  const clean = cacheKey.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (getStorageProvider() === "cloud-http") {
    const { url, headers } = signS3Headers("PUT", clean, contentType, "runtime", bytes);
    const res = await fetch(url, { method: "PUT", headers, body: new Uint8Array(bytes) });
    if (!res.ok) {
      throw new Error(`Cache upload failed (${res.status})`);
    }
    return;
  }
  const fullPath = path.resolve(getRuntimeDataRoot(), clean);
  if (!fullPath.startsWith(path.resolve(getRuntimeDataRoot()) + path.sep)) return;
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, bytes);
}

export async function saveVoiceNoteFile(params: {
  submissionId: string;
  questionIndex: number;
  filename: string;
  bytes: Buffer;
  contentType: string;
}): Promise<string> {
  const safeSub = sanitizeSegment(params.submissionId);
  const safeFile = `${Date.now()}_q${params.questionIndex}_${sanitizeSegment(params.filename)}`;
  const relativeKey = `voice_notes/${safeSub}/${safeFile}`;

  if (getStorageProvider() === "cloud-http") {
    const { url, headers } = signS3Headers("PUT", relativeKey, params.contentType, "runtime", params.bytes);
    const res = await fetch(url, {
      method: "PUT",
      headers,
      body: new Uint8Array(params.bytes),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      throw new Error(`Voice note upload failed (${res.status}): ${errBody}`);
    }
    return relativeKey;
  }

  const fullPath = path.join(getRuntimeDataRoot(), ...relativeKey.split("/"));
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, params.bytes);
  return relativeKey;
}

export async function readVoiceNoteFile(rawKey: string): Promise<Buffer> {
  const clean = rawKey.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (getStorageProvider() === "cloud-http") {
    const { url, headers } = signS3Headers("GET", clean, undefined, "runtime");
    const res = await fetch(url, { method: "GET", headers });
    if (!res.ok) throw new Error(`Voice note not found (${res.status}).`);
    return Buffer.from(await res.arrayBuffer());
  }
  const root = path.resolve(getRuntimeDataRoot());
  const fullPath = path.resolve(root, clean);
  if (!fullPath.startsWith(root + path.sep)) {
    throw new Error("Invalid voice note path.");
  }
  return await fs.readFile(fullPath);
}

export async function deleteVoiceNoteFile(rawKey: string | null | undefined): Promise<void> {
  if (!rawKey) return;
  const clean = rawKey.trim().replace(/\\/g, "/").replace(/^\/+/, "");
  if (!clean) return;
  try {
    if (getStorageProvider() === "cloud-http") {
      const { url, headers } = signS3Headers("DELETE", clean, undefined, "runtime");
      await fetch(url, { method: "DELETE", headers });
      return;
    }
    const root = path.resolve(getRuntimeDataRoot());
    const fullPath = path.resolve(root, clean);
    if (fullPath.startsWith(root + path.sep)) {
      await fs.unlink(fullPath).catch(() => {});
    }
  } catch {
    // Non-fatal cleanup
  }
}
