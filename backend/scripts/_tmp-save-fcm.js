import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const updates = {
  firebase_enabled: '1',
  firebase_project_id: 'trade-aee8d',
  firebase_auth_domain: 'trade-aee8d.firebaseapp.com',
  firebase_client_email: 'firebase-adminsdk-fbsvc@trade-aee8d.iam.gserviceaccount.com',
  firebase_private_key: `-----BEGIN PRIVATE KEY-----
MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQD05D3RP86mLWLq
z3NCIFe19JLv3uXfca+DjMFvftNKEQCAUlpxbZq75Li8nm6FlZbcU6YJqtivrdYM
98hFsL199sXmFulBlh/E2ShDKlKCSqq1b6Z9h5HyMXl/6xizCxLlW32CiEANJTxJ
3egccV0AYUFKjVyo3v7o/i97iD3M+Aju8Aw7/PXGsOjJeMy55ciKxV5QQr88UpV7
wERweF7tmUr8BDl2ejQBM2xomQxwa3Mp9t31H/nnFu63G1XILGqdGqIaYBjZWNfd
LUJzUB7GipS26VebKIinYQPjJcgpA+AOy+DDIxdrG3PR6bEpbvG5nb3oWy394A7F
tOJiqN0pAgMBAAECggEAQTSMqSyeL20iS3dVLyRBdndasHffKTGyFArkbnWMeMoy
IfjLkCwo6SKrdb2RnAwKkTvMmAJfk9driSRotPWsXt/YLb2n+gipCNbxe4DHW13a
OlkyMXZpi91UhpTojLPEIkHMF3eD5nwlo11ssjYVF0bOBbXCGEzX/t2/ctsB6ZMU
IYy2slGTUIkSSkdByYXbVR5QevotsZTDcTPRy3CoH5JQb0ScTjKEmE914ndKUsbp
VSt9QZ6oMvKWYkI+oXgpk70pjIvWt12PbLwRdz+Q9FKSkCub4wnRXm5zThOxtwJO
jYqMQEmxJ6nVNCIChTWJ/AW/2X3iup5RR4pspTg0yQKBgQD/FROIlEleuzDh3jZE
CmqxZePAdjDpYflkLSXP/m+itB3hn3HhDsGGXk63YTOQT1Db20THUVbJg4cuaBKa
Gt1uSszAnL+5SgD4PKpt0ToZCTpTXLKsXMLicKcVnd7hj35vVxmsC6vif7pu6KM7
WETBJYGN8UQP/i/7hhU/UzrcRwKBgQD1xceesTu8zhz1tJMw+U7U6D0bjxgENxap
Xu2BKTQFBCI+h6iBB9KxLKYAq8bTn4QZffszLBr3CHnBWkMyVgluoqiGiblS7Pdc
B0VFMfWCeDjyD+twFTTobsUsFZVNi/6nf9gWkjuYEnJY07Ea5py4K2zoAL9TZFdh
ARKuIIXjDwKBgDevfzMqxBWlIde9LfWOnJoblyu14ZmhZNNEs+ODNRW84mUV7MNn
+EGAJwkLdDlFx24noQ0uKZcWWpV77Mutn7drJuXJkmU9zZZjkAUnTtqWVCBMtUjB
e135n9AtRbHSJJTj29veNGje33FE4hWbgG715CF7kRM4t3reW5cWcVwTAoGBAI7e
bwFIA/LoWhtW4i2Y74OCkWtAznQ81daVUTlBC3VTBtkUoRaIxqipzMIdGRKR6weq
nWkM3Yv3CFgmsWNEcm027wJucyXKjKyZqWHk/dPfMTM9n95i5YOsSMAst8MBe4JB
JgtQ7IWlS4VpYc3wWHmxXYcLkGPabNJ+I3ZvAoGAJdFvf7EJlTpm0jzBSjZl
N6wZhgUh1O+Ih5UaqRqRoIIqDlFcdWjRtSPqdx9nTn9rK50N1xK2i6s+hF8u1HAy
gqoS4nM0yqiElfvFoKRdjFeKZ98/qds+FlAHHCZyGOvTwr4//O61W0kGd2uEWP5e
gW08IETzNx6/eawzm1TBuas=
-----END PRIVATE KEY-----`,
};

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
  });
  try {
    for (const [key, value] of Object.entries(updates)) {
      await conn.query(
        'INSERT INTO app_settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)',
        [key, value]
      );
    }
    console.log('Firebase service account saved. Keys updated:', Object.keys(updates).join(', '));
  } finally {
    await conn.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
