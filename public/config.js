// Configuración de PA+. Estos datos NO son secretos: Firebase los muestra en
// Configuración del proyecto > Tus apps > App web. La seguridad está en las reglas.
window.PA_CONFIG = {
  firebase: {
    apiKey: 'PENDIENTE',
    authDomain: 'PENDIENTE.firebaseapp.com',
    projectId: 'PENDIENTE',
    storageBucket: 'PENDIENTE.firebasestorage.app',
    messagingSenderId: 'PENDIENTE',
    appId: 'PENDIENTE'
  },
  // Clave pública VAPID para notificaciones (Cloud Messaging > Certificados push web).
  vapidKey: 'PENDIENTE',
  // Correos de los Jefes (entran con Google). Debe coincidir con firestore.rules y storage.rules.
  jefes: ['PENDIENTE@gmail.com']
};
