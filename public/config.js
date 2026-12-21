// Configuración de PA+. Estos datos NO son secretos: Firebase los muestra en
// Configuración del proyecto > Tus apps > App web. La seguridad está en las reglas.
window.PA_CONFIG = {
  firebase: {
    apiKey: 'AIzaSyCVVGj-Ds8GkBXiF8_tFIKSZ_F0jIaWcks',
    authDomain: 'pa-mas.firebaseapp.com',
    projectId: 'pa-mas',
    storageBucket: 'pa-mas.firebasestorage.app',
    messagingSenderId: '788670880087',
    appId: '1:788670880087:web:41dc9491755ab0f9054612'
  },
  // Clave pública VAPID para notificaciones (Cloud Messaging > Certificados push web).
  vapidKey: 'BEaNW4_BDI_Ad7mqPGrlZ2aZrAOzUHjK4Aj-FaKOs02AKxyPOwSVUvJGPdtaFmecgByofKHjFZT7CTLSqrRV14U',
  // Correos de los Jefes (entran con Google). Debe coincidir con firestore.rules y storage.rules.
  jefes: ['jgermain1995@gmail.com', 'sebastiandiaz.arq@gmail.com']
};
