const multer = require('multer');
const path = require('path');
const fs = require('fs');

// En escritorio la carpeta va en %APPDATA%\Punto Dulce\uploads (dentro del programa instalado no se puede escribir)
const UPLOAD_DIR = process.env.POS_UPLOADS_DIR || path.join(__dirname, '..', '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const nombre = `prod_${Date.now()}_${Math.round(Math.random() * 1e6)}${ext}`;
    cb(null, nombre);
  },
});

const EXTENSIONES_PERMITIDAS = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];

function fileFilter(req, file, cb) {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!EXTENSIONES_PERMITIDAS.includes(ext) || !String(file.mimetype || '').startsWith('image/')) {
    const err = new Error('Formato de imagen no permitido (usa jpg, png, webp o gif)');
    err.status = 400;
    return cb(err);
  }
  cb(null, true);
}

const upload = multer({ storage, fileFilter, limits: { fileSize: 5 * 1024 * 1024 } });

module.exports = { upload, UPLOAD_DIR };
