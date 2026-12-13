/*
  CONFIGURAÇÃO DO LOGIN (Firebase)
  Enquanto HUB_FIREBASE for null, o painel funciona sem login e todo mundo com o link vê todos os projetos.
  Depois de criar o projeto no Firebase, cole aqui o bloco firebaseConfig (esses dados não são secretos:
  quem protege os projetos são as regras do banco, que ficam no Firebase).
*/
window.HUB_FIREBASE = {
  apiKey: 'AIzaSyB4HjNU9f2i0zDIb3vos6J1PIF-PUYp7n8',
  authDomain: 'meu-hub-c5f0d.firebaseapp.com',
  projectId: 'meu-hub-c5f0d',
  storageBucket: 'meu-hub-c5f0d.firebasestorage.app',
  messagingSenderId: '354153617269',
  appId: '1:354153617269:web:8f59f47037fbbba826e53c'
};
