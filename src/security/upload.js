// SEC-05: safe handling of assignment uploads.
//
// - At most one file of at most 5 MB per request.
// - Only .pdf, .docx, .txt and .zip are accepted, and the file's CONTENT must match its
//   extension (checked from the signature bytes at the start of the file). The browser's
//   Content-Type header is ignored because the user controls it.
// - The file is held in memory until it has passed every check, so a rejected upload never
//   touches the disk (SEC-06.3).
// - Accepted files are saved under a random name in the uploads folder, which is outside the
//   public web folder. The user's original file name is only kept (cleaned) for display.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads');
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

class UploadRejected extends Error {
  constructor(reason, message) {
    super(message);
    this.reason = reason;
  }
}

// Allowed types: extension -> function that checks the file's first bytes
const SIGNATURES = {
  '.pdf': (buf) => buf.subarray(0, 5).toString('latin1') === '%PDF-',
  // DOCX files are ZIP archives, so both start with the ZIP signature "PK\x03\x04"
  '.docx': (buf) => buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04,
  '.zip': (buf) =>
    buf.length >= 4 &&
    buf[0] === 0x50 &&
    buf[1] === 0x4b &&
    ((buf[2] === 0x03 && buf[3] === 0x04) || (buf[2] === 0x05 && buf[3] === 0x06)),
  // Plain text: valid UTF-8 with no NUL or other binary control characters
  '.txt': (buf) => {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
      return !/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(text);
    } catch {
      return false;
    }
  },
};

const ALLOWED_EXTENSIONS = Object.keys(SIGNATURES);

const multerUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
    fields: 5,
    fieldSize: 10 * 1024,
    parts: 6,
  },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      return cb(new UploadRejected('file_type_not_allowed', 'Only PDF, DOCX, TXT and ZIP files can be uploaded.'));
    }
    cb(null, true);
  },
}).single('file');

// Runs multer and turns its errors into UploadRejected errors with a user-friendly message
function receiveUpload(req, res) {
  return new Promise((resolve, reject) => {
    multerUpload(req, res, (err) => {
      if (!err) return resolve();
      if (err instanceof UploadRejected) return reject(err);
      if (err instanceof multer.MulterError) {
        const messages = {
          LIMIT_FILE_SIZE: 'The file is too large. The maximum size is 5 MB.',
          LIMIT_FILE_COUNT: 'Only one file can be uploaded at a time.',
          LIMIT_UNEXPECTED_FILE: 'Only one file can be uploaded at a time.',
        };
        return reject(
          new UploadRejected(err.code.toLowerCase(), messages[err.code] || 'The upload was not accepted.')
        );
      }
      return reject(err); // anything else is a real error for the central error handler
    });
  });
}

// Checks the received file's content and returns safe names for it
function checkFile(file) {
  if (!file || file.size === 0) {
    throw new UploadRejected('no_file', 'Please choose a file to upload.');
  }
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!SIGNATURES[ext] || !SIGNATURES[ext](file.buffer)) {
    throw new UploadRejected(
      'content_does_not_match_type',
      'The file content does not match its type. Only real PDF, DOCX, TXT and ZIP files are accepted.'
    );
  }
  return { ext, storedName: crypto.randomUUID() + ext, displayName: cleanFileName(file.originalname, ext) };
}

// Keeps only the last part of the name, removes control characters and limits the length
function cleanFileName(name, ext) {
  let base = path.basename(String(name || '')).replace(/[\x00-\x1F\x7F<>:"/\\|?*]/g, '').trim();
  if (base.length > 150) base = base.slice(0, 150 - ext.length) + ext;
  return base || 'submission' + ext;
}

async function saveFile(storedName, buffer) {
  // 'wx' fails instead of overwriting if the name already exists
  await fs.promises.writeFile(path.join(UPLOAD_DIR, storedName), buffer, { flag: 'wx' });
}

// Resolves a stored file name to a path that is guaranteed to be inside the uploads folder
function storedFilePath(storedName) {
  const fullPath = path.resolve(UPLOAD_DIR, path.basename(String(storedName || '')));
  if (!fullPath.startsWith(path.resolve(UPLOAD_DIR) + path.sep)) return null;
  return fullPath;
}

async function removeFile(storedName) {
  const fullPath = storedFilePath(storedName);
  if (!fullPath) return;
  await fs.promises.unlink(fullPath).catch(() => {});
}

module.exports = {
  UPLOAD_DIR,
  MAX_FILE_SIZE,
  UploadRejected,
  receiveUpload,
  checkFile,
  saveFile,
  storedFilePath,
  removeFile,
};
