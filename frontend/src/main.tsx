import React from 'react'; import {createRoot} from 'react-dom/client'; import App from './App'; import { AudioProvider } from './audio/AudioContext'; import './style.css'; import './design.css';
createRoot(document.getElementById('root')!).render(<React.StrictMode><AudioProvider><App/></AudioProvider></React.StrictMode>);
