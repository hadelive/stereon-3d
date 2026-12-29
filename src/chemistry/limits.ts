/** Shared upload size guard (2 MB) isolated from parsers.ts so default entry avoids eager SDF parsing. */
export const MAX_STRUCTURE_FILE_BYTES = 2 * 1024 * 1024;
