import { app, BrowserWindow, WebContentsView, dialog, Menu, session, ipcMain, screen, shell, powerSaveBlocker } from "electron";
import log from "electron-log/main";
import contextMenu from "electron-context-menu";
import updaterPackage from "electron-updater";
import { printReceipt } from "./receipt-print.mjs";
import { fileURLToPath } from "node:url";
import { mkdtempSync, readFileSync, writeFileSync, realpathSync, statSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, basename } from "node:path";
import { getStartUrl, isTrustedUrl } from "./policy.mjs";
import { LocalBackup, backupDue } from "./local-backup.mjs";
import { connectionErrorCode } from "./connection-error.mjs";
import { loadSettings, saveSettings, fitBounds, stepZoom } from "./desktop-settings.mjs";

const startUrl = getStartUrl(app.isPackaged, process.argv);
// Diagnostics use an isolated real desktop shell without scheduled backups.
const benchmark = !app.isPackaged && process.argv.includes("--benchmark");
const printSmoke = !app.isPackaged && process.argv.includes("--print-smoke");
const connectionSmoke = !app.isPackaged && process.argv.includes("--connection-smoke");
const smoke = !app.isPackaged && (process.argv.includes("--smoke") || printSmoke || connectionSmoke);
if (smoke || benchmark) {
  const reuse = benchmark && process.argv.find(value => value.startsWith('--benchmark-profile='))?.slice('--benchmark-profile='.length);
  let profile;
  if (reuse) {
    profile = realpathSync(reuse);
    if (dirname(profile).toLowerCase() !== realpathSync(tmpdir()).toLowerCase() || !basename(profile).startsWith('oushadhi-desktop-check-') || !statSync(profile).isDirectory()) throw new Error('Only an isolated temporary benchmark profile can be reused');
  }
  app.setPath('userData', profile || mkdtempSync(join(tmpdir(), 'oushadhi-desktop-check-')));
}
// Support log: %APPDATA%/Oushadhi POS/logs/main.log (Help > Open Log Folder).
// Events and error codes only: never receipt contents, customers or credentials.
// No renderer preload: the hosted page gets no logging bridge.
log.initialize({ preload: false });
log.transports.file.level = smoke || benchmark ? false : "info";
log.transports.file.maxSize = 2 * 1024 * 1024;
log.transports.console.level = app.isPackaged ? false : "warn";
log.errorHandler.startCatching({ showDialog: false });

let smokePrintCount = 0;
const offlinePath = fileURLToPath(new URL("./offline.html", import.meta.url));
let mainWindow;
let appView;
let loading = false;
let localBackup;

// ----- Per-computer preferences: window size/position, zoom, keep awake -----
let settings;
let saveTimer = null;
let awakeBlocker = null;
// Windows can report a frameless window a few pixels larger than requested
// (display scaling); measured once per window so saved sizes don't creep.
let sizeDrift = { width: 0, height: 0 };
const settingsPath = () => join(app.getPath("userData"), "desktop-settings.json");
function persistSettings() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try { saveSettings(settingsPath(), settings); } catch (error) { log.warn("Could not save desktop settings:", error.message); }
}
function persistSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistSettings, 600);
}
function rememberWindow() {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.isMinimized() || mainWindow.isFullScreen()) return;
  const bounds = mainWindow.getNormalBounds();
  settings.window = { ...bounds, width: bounds.width - sizeDrift.width, height: bounds.height - sizeDrift.height,
    maximized: mainWindow.isMaximized() };
  persistSoon();
}
function applyZoom() {
  if (appView && !appView.webContents.isDestroyed()) appView.webContents.setZoomFactor(settings.zoomFactor);
}
function zoom(direction) {
  settings.zoomFactor = stepZoom(settings.zoomFactor, direction);
  applyZoom();
  persistSoon();
}
function applyKeepAwake() {
  if (settings.keepAwake && awakeBlocker === null) awakeBlocker = powerSaveBlocker.start("prevent-display-sleep");
  if (!settings.keepAwake && awakeBlocker !== null) {
    powerSaveBlocker.stop(awakeBlocker);
    awakeBlocker = null;
  }
}
// Registering a login item from a dev run would point Windows at electron.exe.
const canStartWithWindows = app.isPackaged && process.platform === "win32";
const startsWithWindows = () => canStartWithWindows && app.getLoginItemSettings().openAtLogin;

// ----- Updates: dormant until the installer is built with a "publish" feed -----
const updatesConfigured = () => app.isPackaged && !smoke && !benchmark &&
  existsSync(join(process.resourcesPath, "app-update.yml"));
function setupUpdater() {
  if (!updatesConfigured()) {
    log.info("Automatic updates: not configured for this build.");
    return;
  }
  const { autoUpdater } = updaterPackage;
  autoUpdater.logger = log;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("error", (error) => log.warn("Update check failed:", error.message));
  autoUpdater.on("update-downloaded", async (info) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: "info", title: "Update ready", message: `Oushadhi POS ${info.version} is ready to install.`,
      detail: "Finish the current sale first. Restart now, or the update installs the next time Oushadhi POS closes.",
      buttons: ["Restart now", "Later"], defaultId: 1, cancelId: 1,
    });
    if (response === 0) autoUpdater.quitAndInstall();
  });
  const check = () => { autoUpdater.checkForUpdates().catch((error) => log.warn("Update check failed:", error.message)); };
  setTimeout(check, 30000).unref();
  setInterval(check, 6 * 60 * 60 * 1000).unref();
}
async function checkForUpdatesManually() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (!updatesConfigured()) {
    await dialog.showMessageBox(mainWindow, { type: "info", title: "Updates",
      message: "Automatic updates are not set up for this installer.",
      detail: `You have version ${app.getVersion()}. To update, close Oushadhi POS and run the newer setup file.` });
    return;
  }
  try {
    const result = await updaterPackage.autoUpdater.checkForUpdates();
    const latest = result?.updateInfo?.version;
    await dialog.showMessageBox(mainWindow, { type: "info", title: "Updates",
      message: latest && latest !== app.getVersion()
        ? `Downloading version ${latest}. You will be asked to restart when it is ready.`
        : `You have the latest version (${app.getVersion()}).` });
  } catch (error) {
    await dialog.showMessageBox(mainWindow, { type: "error", title: "Updates", message: "Could not check for updates.", detail: error.message });
  }
}
function showAbout() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  void dialog.showMessageBox(mainWindow, {
    type: "info", title: "About Oushadhi POS", message: `Oushadhi POS ${app.getVersion()}`,
    detail: `Desktop client for ${new URL(startUrl).host}\nElectron ${process.versions.electron}, Chromium ${process.versions.chrome}, Node ${process.versions.node}`,
  });
}

async function backupAction(action) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try { await action(); } catch (error) {
    log.warn("Desktop backup failed:", error.message);
    await dialog.showMessageBox(mainWindow, { type: "error", title: "Desktop backup", message: error.message });
  }
}
async function selectBackupFolder() {
  const result = await dialog.showOpenDialog(mainWindow, { title: "Select Backup Folder", properties: ["openDirectory", "createDirectory"],
    defaultPath: localBackup.state.directory || app.getPath("documents") });
  if (result.canceled) return;
  await localBackup.configure({ directory: result.filePaths[0], lastSuccess: 0, lastAttempt: 0 });
  await dialog.showMessageBox(mainWindow, { title: "Backup folder saved", message: "Desktop backups will be saved here.", detail: result.filePaths[0] });
}
async function configureAutomaticBackup() {
  const state = localBackup.state;
  const { response } = await dialog.showMessageBox(mainWindow, { title: "Automatic Desktop Backup",
    message: "Choose how often to save a local backup.",
    detail: `Current: ${state.enabled ? state.frequency : "Off"}\nRuns while this app is open, online, and signed in as an owner. The first backup runs when enabled.`,
    buttons: ["Daily", "Weekly", "Off", "Cancel"], defaultId: 3, cancelId: 3 });
  if (response === 3) return;
  if (response !== 2 && !state.directory) await selectBackupFolder();
  if (response !== 2 && !localBackup.state.directory) return;
  await localBackup.configure({ enabled: response !== 2, frequency: response === 1 ? "WEEKLY" : "DAILY" });
  void checkBackup();
}
async function checkBackup() {
  if (!localBackup.busy && backupDue(localBackup.state)) await localBackup.run().catch(() => {});
}
async function showBackupStatus() {
  const state = localBackup.state;
  await dialog.showMessageBox(mainWindow, { title: "Desktop Backup Status", message: localBackup.busy ? "Backup in progress" : "Desktop backup status",
    detail: `Folder: ${state.directory || "Not selected"}\nAutomatic: ${state.enabled ? state.frequency : "Off"}\nLast saved: ${state.lastSuccess ? new Date(state.lastSuccess).toLocaleString() : "Never"}\nFile: ${state.lastFile || "None"}\nLast error: ${state.lastError || "None"}\nFailed scheduled backups retry after 15 minutes. Existing files are never automatically deleted.` });
}
const printerSettingsPath = () => join(app.getPath("userData"), "receipt-printer.json");
function getSavedPrinter() {
  try {
    const value = JSON.parse(readFileSync(printerSettingsPath(), "utf8")).name;
    return typeof value === "string" ? value : "";
  } catch { return ""; }
}

async function selectReceiptPrinter() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  try {
    const printers = await appView.webContents.getPrintersAsync();
    if (!printers.length) {
      await dialog.showMessageBox(mainWindow, { type: "warning", title: "Receipt printer",
        message: "No printers found.", detail: "Connect the printer and install its Windows driver, then try again." });
      return;
    }
    const saved = getSavedPrinter();
    const cancel = printers.length;
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: "question", title: "Select Receipt Printer",
      message: "Choose the receipt printer for this computer.",
      detail: `Current: ${saved || "Windows default"}\nThis choice is saved only on this computer. Set the correct paper size in the printer's Windows preferences.`,
      buttons: [...printers.map((printer) => printer.name.replaceAll("&", "&&")), "Cancel"],
      defaultId: Math.max(0, printers.findIndex((printer) => printer.name === saved)), cancelId: cancel, noLink: true,
    });
    if (response === cancel) return;
    writeFileSync(printerSettingsPath(), JSON.stringify({ name: printers[response].name }), "utf8");
    await dialog.showMessageBox(mainWindow, { type: "info", title: "Receipt printer saved",
      message: `Receipts will print to ${printers[response].name}.`,
      detail: "For the sale already saved, use Reprint Invoice. Do not complete payment again." });
  } catch (error) {
    if (mainWindow && !mainWindow.isDestroyed()) await dialog.showMessageBox(mainWindow, {
      type: "error", title: "Printer selection failed", message: error.message,
    });
  }
}

async function loadPos() {
  if (loading || !mainWindow || mainWindow.isDestroyed()) return;
  loading = true;
  try {
    await appView.webContents.loadURL(startUrl);
    if (printSmoke) {
      await appView.webContents.executeJavaScript(`new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Receipt adapter timed out; bridge=' + Boolean(window.oushadhiDesktop) + '; print=' + frame.contentWindow.print.toString())), 10000);
        const frame = document.createElement('iframe');
        frame.title = 'Thermal receipt print';
        document.body.appendChild(frame);
        frame.contentDocument.open();
        frame.contentDocument.write('<html><body><div class="thermal-receipt">Desktop print verification</div></body></html>');
        frame.contentDocument.close();
        setTimeout(() => {
          frame.contentWindow.onafterprint = () => { clearTimeout(timeout); frame.remove(); resolve(); };
          frame.contentWindow.print();
          frame.contentWindow.print();
        }, 100);
      })`);
      if (smokePrintCount !== 1) throw new Error("Receipt adapter did not submit exactly one job.");
      console.log("Receipt adapter passed: one IPC request, afterprint cleanup, no physical printing.");
    }
    if (connectionSmoke) throw new Error("Connection smoke did not block the server request.");
    if (smoke) {
      const chromeColor = await mainWindow.webContents.executeJavaScript("getComputedStyle(document.body).backgroundColor");
      if (chromeColor !== "rgb(24, 61, 43)" || appView.getBounds().y !== 40) throw new Error("Desktop title bar layout failed.");
      console.log("Green title bar and reserved content area verified.");
      console.log(`Desktop smoke passed: ${new URL(appView.webContents.getURL()).origin}`);
      app.exit(0);
    }
  } catch (error) {
    if (smoke && !connectionSmoke) {
      console.error("Desktop smoke failed:", error.message);
      app.exit(1);
      return;
    }
    if (!mainWindow || mainWindow.isDestroyed() || !appView || appView.webContents.isDestroyed()) return;
    const code = connectionErrorCode(error);
    log.warn("POS page failed to load:", code);
    await appView.webContents.loadFile(offlinePath, {
      query: { error: code, version: app.getVersion() },
    });
    if (connectionSmoke) {
      try {
        const details = await appView.webContents.executeJavaScript(`({
          code: document.getElementById('connection-error').textContent,
          version: document.getElementById('app-version').textContent,
          advice: document.getElementById('connection-advice').textContent
        })`);
        if (details.code !== "ERR_BLOCKED_BY_CLIENT" || details.version !== app.getVersion() || !details.advice) {
          throw new Error("Connection error page did not display the expected diagnostics.");
        }
        console.log("Connection smoke passed: blocked request displayed error code, app version and advice.");
        app.exit(0);
      } catch (failure) {
        console.error("Connection smoke failed:", failure.message);
        app.exit(1);
      }
    }
  } finally {
    loading = false;
  }
}

function createWindow() {
  const saved = fitBounds(settings.window, screen.getAllDisplays().map((display) => display.workArea));
  mainWindow = new BrowserWindow({
    title: "Oushadhi POS",
    icon: fileURLToPath(new URL("./assets/icon.png", import.meta.url)),
    ...(saved || { width: 1440, height: 960 }),
    minWidth: 900,
    minHeight: 640,
    show: false,
    backgroundColor: "#183d2b",
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#183d2b", symbolColor: "#ffffff", height: 40 },
    autoHideMenuBar: true,
    webPreferences: {
      preload: fileURLToPath(new URL("./chrome-preload.cjs", import.meta.url)),
      sandbox: true, contextIsolation: true, nodeIntegration: false,
    },
  });
  mainWindow.setMenuBarVisibility(false);
  const created = mainWindow.getBounds();
  const requested = saved || { width: 1440, height: 960 };
  sizeDrift = { width: Math.max(0, Math.min(16, created.width - requested.width)), height: Math.max(0, Math.min(16, created.height - requested.height)) };
  appView = new WebContentsView({
    webPreferences: {
      preload: fileURLToPath(new URL("./preload.cjs", import.meta.url)),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      devTools: !app.isPackaged,
    },
  });
  mainWindow.contentView.addChildView(appView);
  // Right-click: cut/copy/paste, spelling suggestions, copy image. Inspect only in dev.
  contextMenu({
    window: appView,
    showInspectElement: !app.isPackaged,
    showSearchWithGoogle: false,
    showLookUpSelection: false,
    showSaveImage: false,
    showSaveImageAs: false,
    showCopyImageAddress: false,
    showCopyLink: false,
    showSaveLinkAs: false,
    showServices: false,
    showSelectAll: true,
    showCopyImage: true,
  });
  const resizeContent = () => {
    const [width, height] = mainWindow.getContentSize();
    appView.setBounds({ x: 0, y: 40, width, height: Math.max(1, height - 40) });
  };
  resizeContent();
  mainWindow.on("resize", resizeContent);
  for (const event of ["resize", "move", "maximize", "unmaximize"]) mainWindow.on(event, rememberWindow);
  mainWindow.on("close", () => { rememberWindow(); persistSettings(); });
  let revealed = false;
  const reveal = () => {
    if (revealed || !mainWindow || mainWindow.isDestroyed()) return;
    revealed = true;
    if (saved && settings.window?.maximized) mainWindow.maximize();
    mainWindow.show();
  };
  void mainWindow.loadFile(fileURLToPath(new URL("./chrome.html", import.meta.url)));
  if (benchmark) mainWindow.webContents.once('did-finish-load', () => {
    void mainWindow.webContents.executeJavaScript("document.title='Oushadhi POS - SPEED TEST';document.querySelector('header strong').textContent='Oushadhi POS - SPEED TEST';");
    if (process.argv.includes('--benchmark-visible')) { reveal(); mainWindow.focus(); }
  });
  mainWindow.once("ready-to-show", () => {
    if (smoke || (benchmark && !process.argv.includes('--benchmark-visible'))) return;
    reveal();
  });
  const contents = appView.webContents;
  for (const event of ["will-navigate", "will-redirect"]) {
    contents.on(event, (e, url) => {
      if (!isTrustedUrl(url, startUrl)) e.preventDefault();
    });
  }
  contents.setWindowOpenHandler(() => ({ action: "deny" }));
  contents.on("will-attach-webview", (event) => event.preventDefault());
  contents.on("did-finish-load", applyZoom);
  // Ctrl + mouse wheel
  contents.on("zoom-changed", (_event, direction) => zoom(direction === "in" ? 1 : -1));
  contents.on("render-process-gone", (_event, details) => {
    log.error("POS page process ended:", details.reason, details.exitCode);
    void loadPos();
  });
  let unresponsivePrompt = false;
  contents.on("unresponsive", async () => {
    log.warn("POS page stopped responding.");
    if (unresponsivePrompt || !mainWindow || mainWindow.isDestroyed()) return;
    unresponsivePrompt = true;
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: "warning", title: "Oushadhi POS is not responding",
      message: "The POS page has stopped responding.",
      detail: "Wait a moment, or reload the page. Completed sales are already saved.",
      buttons: ["Wait", "Reload page"], defaultId: 0, cancelId: 0,
    });
    unresponsivePrompt = false;
    if (response === 1 && !contents.isDestroyed() && contents.isCrashed?.() !== true) contents.forcefullyCrashRenderer();
  });
  mainWindow.on("closed", () => {
    if (appView && !appView.webContents.isDestroyed()) appView.webContents.close();
    appView = null;
    mainWindow = null;
  });
  void loadPos();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
  app.whenReady().then(async () => {
    if (connectionSmoke) {
      session.defaultSession.webRequest.onBeforeRequest(
        { urls: [`${new URL(startUrl).origin}/*`] },
        (_details, callback) => callback({ cancel: true }),
      );
    }
    ipcMain.on("chrome:menu", (event, label) => {
      if (event.sender !== mainWindow?.webContents || !["POS", "Edit", "View", "Help"].includes(label)) return;
      appView.webContents.focus();
      Menu.getApplicationMenu()?.items.find((item) => item.label === label)?.submenu?.popup({ window: mainWindow, y: 40 });
    });
    settings = loadSettings(settingsPath());
    applyKeepAwake();
    log.info(`Oushadhi POS ${app.getVersion()} starting (${app.isPackaged ? "installed" : "development"}).`);
    localBackup = new LocalBackup({
      configPath: join(app.getPath("userData"), `desktop-backup-${new URL(startUrl).host.replaceAll(":", "_")}.json`),
      request: (path, options) => session.defaultSession.fetch(new URL(path, startUrl).href, {
        ...options, credentials: "include", redirect: "error", headers: { Origin: new URL(startUrl).origin },
      }),
    });
    await localBackup.load();
    let printQueue = Promise.resolve();
    ipcMain.handle("receipt:print", (event, html) => {
      if (event.sender !== appView?.webContents || event.senderFrame !== event.sender.mainFrame ||
          !isTrustedUrl(event.senderFrame.url, startUrl)) throw new Error("Untrusted print request.");
      if (printSmoke) {
        if (!html.includes("Desktop print verification")) throw new Error("Unexpected test receipt.");
        smokePrintCount += 1;
        return { success: true };
      }
      const task = printQueue.then(() => printReceipt(html, new URL(startUrl).origin, getSavedPrinter()));
      printQueue = task.catch(() => {});
      return task.catch(async (error) => {
        log.error("Receipt print failed:", error.message);
        if (mainWindow && !mainWindow.isDestroyed()) await dialog.showMessageBox(mainWindow, {
          type: "error", title: "Receipt could not print",
          message: "Your sale is saved. Do not complete payment again.",
          detail: `${error.message}\nCheck the printer, then use Reprint Invoice in Sales History.`,
        });
        return { success: false };
      });
    });
    app.setAppUserModelId("com.oushadhi.pos");
    session.defaultSession.setPermissionCheckHandler((contents, permission, origin, details) =>
      contents === appView?.webContents && permission === "media" &&
      details.mediaType === "video" && isTrustedUrl(origin, startUrl));
    session.defaultSession.setPermissionRequestHandler(async (contents, permission, callback, details) => {
      const cameraOnly = permission === "media" && details.mediaTypes?.length > 0 &&
        details.mediaTypes.every((type) => type === "video");
      if (contents !== appView?.webContents || !cameraOnly ||
          !isTrustedUrl(details.requestingUrl, startUrl)) {
        callback(false);
        return;
      }
      const result = await dialog.showMessageBox(mainWindow, {
        type: "question", title: "Barcode camera", message: "Allow Oushadhi POS to use your camera for barcode scanning?",
        buttons: ["Allow camera", "Cancel"], defaultId: 1, cancelId: 1,
      });
      callback(result.response === 0);
    });
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: "POS", submenu: [
        { label: "Home / Reconnect", accelerator: "CmdOrCtrl+R", click: () => { void loadPos(); } },
        { label: "Select Backup Folder...", click: () => { void backupAction(selectBackupFolder); } },
        { label: "Automatic Backup...", click: () => { void backupAction(configureAutomaticBackup); } },
        { label: "Back Up Now", click: () => { void backupAction(async () => {
          const path = await localBackup.run();
          await dialog.showMessageBox(mainWindow, { title: "Backup saved", message: "Encrypted backup saved on this computer.", detail: path });
        }); } },
        { label: "Backup Status", click: () => { void backupAction(showBackupStatus); } },
        { label: "Select Receipt Printer...", click: () => { void selectReceiptPrinter(); } },
        { type: "separator" },
        { label: "Start with Windows", type: "checkbox", checked: startsWithWindows(), enabled: canStartWithWindows,
          click: (item) => { app.setLoginItemSettings({ openAtLogin: item.checked }); log.info("Start with Windows:", item.checked); } },
        { label: "Keep Screen Awake", type: "checkbox", checked: settings.keepAwake,
          click: (item) => { settings.keepAwake = item.checked; applyKeepAwake(); persistSettings(); } },
        { type: "separator" }, { role: "quit" },
      ] },
      { label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" },
        { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
      { label: "View", submenu: [
        { label: "Reload Page", accelerator: "F5", click: () => { if (appView && !appView.webContents.isDestroyed()) appView.webContents.reload(); } },
        { type: "separator" },
        { label: "Actual Size", accelerator: "CmdOrCtrl+0", click: () => zoom(0) },
        { label: "Zoom In", accelerator: "CmdOrCtrl+=", click: () => zoom(1) },
        { label: "Zoom In", accelerator: "CmdOrCtrl+Plus", visible: false, click: () => zoom(1) },
        { label: "Zoom Out", accelerator: "CmdOrCtrl+-", click: () => zoom(-1) },
        { type: "separator" },
        { role: "togglefullscreen" }, ...(!app.isPackaged ? [{ role: "toggleDevTools" }] : [])] },
      { label: "Help", submenu: [
        { label: "Check for Updates...", click: () => { void checkForUpdatesManually(); } },
        { label: "Open Log Folder", click: () => { void shell.openPath(dirname(log.transports.file.getFile().path)); } },
        { type: "separator" },
        { label: "About Oushadhi POS", click: showAbout },
      ] },
    ]));
    createWindow();
    setupUpdater();
    app.on("before-quit", persistSettings);
    if (!smoke && !benchmark) {
      setTimeout(() => { void checkBackup(); }, 15000).unref();
      const backupTimer = setInterval(() => { void checkBackup(); }, 60000);
      backupTimer.unref();
      app.on("before-quit", () => clearInterval(backupTimer));
    }
    if (smoke) setTimeout(() => app.exit(1), 45000).unref();
    app.on("activate", () => { if (!mainWindow) createWindow(); });
  });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
}
