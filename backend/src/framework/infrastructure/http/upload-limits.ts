/**
 * The multer limits of every upload route, which reads no form field but the
 * file. multer's own are `Infinity`, and one small request with a bracketed
 * field name then blocks the process for seconds (GHSA-535w-7cp7-47q4,
 * GHSA-72gw-mp4g-v24j). `npm audit` reads only the version, so it can't tell.
 */
export const UPLOAD_LIMITS = {
  fileSize: 5 * 1024 * 1024,
  fieldArrayIndexLimit: 0,
  fieldNestingDepth: 0,
};
