import { initializeApp } from "firebase/app";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyBLuFrcwFA16oQGjaFfQ8ClL_YRcFDmIl4",
  authDomain: "chess-6630a.firebaseapp.com",
  projectId: "chess-6630a",
  storageBucket: "chess-6630a.firebasestorage.app",
  messagingSenderId: "609704769583",
  appId: "1:609704769583:web:0bd115be800239f14eaeda",
};

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app);
