import { initializeApp } from "firebase/app";

const firebaseConfig = {
  apiKey: "AIzaSyAa0xxFgY05B8lpg-6Vot3yr2fz9Za4l7g",
  authDomain: "html-tournament.firebaseapp.com",
  databaseURL: "https://html-tournament-default-rtdb.firebaseio.com",
  projectId: "html-tournament",
  storageBucket: "html-tournament.firebasestorage.app",
  messagingSenderId: "792002145319",
  appId: "1:792002145319:web:6f6327521417d61921f202"
};

export const app = initializeApp(firebaseConfig);
