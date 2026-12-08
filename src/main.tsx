// ============================================================
// [START: Точка входа renderer-процесса]
// Роутинга нет: экраны переключаются условным рендером в App.
// Если когда-нибудь понадобится React Router — в Electron с прод-
// загрузкой по file:// работает ТОЛЬКО HashRouter: BrowserRouter
// строит пути вида /board, которые при file:// резолвятся в
// файловую систему, а не в index.html приложения.
// ============================================================
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './styles/global.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Не найден корневой элемент #root');
}

ReactDOM.createRoot(container).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
// ============================================================
// [END: Точка входа renderer-процесса]
// ============================================================
