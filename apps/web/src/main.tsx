import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ApiResponseNotice } from './components/ApiResponseNotice';
import { WebAppUpdate } from './components/WebAppUpdate';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ApiResponseNotice />
    <WebAppUpdate />
    <App />
  </React.StrictMode>
);
