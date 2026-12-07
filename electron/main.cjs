const { app, BrowserWindow, Menu, screen } = require('electron');
const path = require('node:path');

// 保证 WebGL 硬件加速与 WebAudio 即时播放
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('enable-webgl');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

// 单实例锁：重复点击桌面快捷方式时唤醒已有游戏窗口
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
  process.exit(0);
}

/** @type {BrowserWindow | null} */
let mainWindow = null;

function createWindow() {
  const { workAreaSize } = screen.getPrimaryDisplay();
  const initW = Math.min(1280, Math.max(960, workAreaSize.width - 60));
  const initH = Math.min(720, Math.max(540, Math.round((initW * 9) / 16)));
  const iconPath = path.join(__dirname, '..', 'build', 'icon.png');

  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: initW,
    height: initH,
    minWidth: 960,
    minHeight: 540,
    useContentSize: true,
    center: true,
    show: false,
    title: '吞噬试炼 · 大鱼吃小鱼',
    icon: iconPath,
    backgroundColor: '#04141d',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      devTools: !app.isPackaged,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  // 屏蔽外部弹窗
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  // F11 / Alt+Enter 切换全屏；正式包拦截误触刷新与 DevTools
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    const key = input.key.toLowerCase();
    if (key === 'f11' || (input.alt && key === 'enter')) {
      event.preventDefault();
      if (mainWindow) mainWindow.setFullScreen(!mainWindow.isFullScreen());
      return;
    }
    if (app.isPackaged) {
      if (
        key === 'f5' ||
        key === 'f12' ||
        ((input.control || input.meta) && (key === 'r' || (input.shift && key === 'i')))
      ) {
        event.preventDefault();
      }
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  const devUrl = process.env.DEV_URL;
  if (!app.isPackaged && devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
