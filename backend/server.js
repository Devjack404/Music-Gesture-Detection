const fastify = require('fastify')({ logger: true });
const path = require('path');
const fs = require('fs');

// Biarkan frontend mengakses backend ini
fastify.register(require('@fastify/cors'));

// Menangani upload file
fastify.register(require('@fastify/multipart'));

// Folder tempat lagu disimpan
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);

// Agar lagu di folder 'uploads' bisa diakses browser via URL
fastify.register(require('@fastify/static'), {
  root: uploadDir,
  prefix: '/songs/',
});

// Endpoint untuk cek status
fastify.get('/', async () => {
  return { status: 'Backend Gesture Music Ready!' };
});

// Jalankan Server
const start = async () => {
  try {
    await fastify.listen({ port: 3000 });
    console.log('Server meluncur di http://localhost:3000');
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
};
start();